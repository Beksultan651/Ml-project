import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ActionResult, ActivityEvent, Category, Conversation, Listing, Message, ModerationEvent, Notice, Report, ReviewSentiment, Snapshot, UserProfile, UserReview, UserTrustScore } from './types.ts';
import { checkPassword, hashToken, password, passwordHash } from './server/credentials.ts';
import { checkSignupSource, suspiciousSignups } from './server/signup-sources.ts';
import { migrateDatabase } from './server/schema.ts';
import { activityAccounts, recordActivity } from './server/activity.ts';
import { isActivitySection } from './activity-sections.ts';
import { isFeatureId, isFeedbackReason } from './feature-usage.ts';
import { featureUsageReport, recordFeatureFeedback } from './server/feature-usage.ts';
import { isReportDay, listingAnalyticsReport, listingComplaintPage, type ListingAnalyticsFilter, type ListingComplaintFilters } from './server/listing-analytics.ts';
import { reportReasons } from './report-reasons.ts';
import { emptyHandover, handoverLimit, type DeveloperHandover, type HandoverResult } from './developer-handover.ts';
import { spamReviewRevision } from './ml/spam.ts';
import { triageReport } from './server/report-agent.ts';
import { boolean, identifier, listingInput, LocalError, normalizePhone, profileInput, record, string } from './server/validation.ts';
import { assessAccountRisk } from './ml/account-risk-forest.ts';
import { classifyReviewSentiment, predictUserTrustScore } from './ml/user-trust-score.ts';

export { LocalError };

type Row = Record<string, string | number | null>;
const SESSION_MS = 30 * 24 * 3600_000;

function now(): string { return new Date().toISOString(); }

export class LocalStore {
  private db: DatabaseSync;

  constructor(filename: string) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    this.transaction(() => {
      migrateDatabase(this.db);
      const pending = this.db.prepare(`SELECT r.id FROM reports r LEFT JOIN report_triage a ON a.report_id=r.id
        WHERE r.status='open' AND a.report_id IS NULL ORDER BY r.created_at,r.rowid`).all();
      for (const report of pending) triageReport(this.db, String(report.id), this.notice.bind(this), '', true);
    });
  }

  close(): void { this.db.close(); }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  authSession(token?: string): { userId: string; authenticated: true; setupRequired: false } | null {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const session = this.db.prepare(`SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.authenticated=1 AND s.phone_verified=1 AND s.expires_at>?
      AND u.phone IS NOT NULL AND u.phone_verified_at IS NOT NULL AND u.blocked=0 AND u.deleted=0 AND u.is_demo=0`)
      .get(hashToken(token), now());
    return session ? { userId: String(session.user_id), authenticated: true, setupRequired: false } : null;
  }

  private createSession(userId: string, created: string): { userId: string; token: string } {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(created);
    this.db.prepare(`INSERT INTO sessions(token_hash,user_id,created_at,authenticated,phone_verified,expires_at)
      VALUES(?,?,?,1,1,?)`).run(hashToken(token), userId, created, new Date(Date.now() + SESSION_MS).toISOString());
    recordActivity(this.db, userId, 'action', 'login');
    return { userId, token };
  }

  private checkAuthRateLimit(bucket: string): void {
    const nowMs = Date.now();
    const windowMs = 15 * 60_000;
    const row = this.db.prepare('SELECT attempts, started_at FROM auth_attempts WHERE bucket=?').get(bucket) as { attempts: number; started_at: number } | undefined;
    if (row && nowMs - Number(row.started_at) < windowMs && Number(row.attempts) >= 10) {
      throw new LocalError('Қате әрекет тым көп. 15 минуттан кейін қайталаңыз.', 429);
    }
  }

  private recordAuthFailure(bucket: string): void {
    const nowMs = Date.now();
    const windowMs = 15 * 60_000;
    const row = this.db.prepare('SELECT attempts, started_at FROM auth_attempts WHERE bucket=?').get(bucket) as { attempts: number; started_at: number } | undefined;
    if (!row || nowMs - Number(row.started_at) >= windowMs) {
      this.db.prepare('INSERT OR REPLACE INTO auth_attempts(bucket, attempts, started_at) VALUES(?, 1, ?)').run(bucket, nowMs);
    } else {
      this.db.prepare('UPDATE auth_attempts SET attempts = attempts + 1 WHERE bucket=?').run(bucket);
    }
  }

  private clearAuthFailures(bucket: string): void {
    this.db.prepare('DELETE FROM auth_attempts WHERE bucket=?').run(bucket);
  }

  registerWithPassword(phone: string, rawPassword: unknown, clientAddress: string, rawName?: unknown): { userId: string; token: string } {
    const normalized = normalizePhone(phone);
    const validPassword = password(rawPassword);
    const nameInput = typeof rawName === 'string' && rawName.trim().length > 0 ? string(rawName, 'Аты-жөні', 2, 60) : '';
    const primaryAdmin = process.env.BIRGE_ADMIN_PHONE && normalizePhone(process.env.BIRGE_ADMIN_PHONE) === normalized;
    const session = this.transaction(() => {
      const created = now();
      const user = this.db.prepare('SELECT id,name,is_demo,blocked,deleted,role FROM users WHERE phone=?').get(normalized) as Row | undefined;
      if (user) {
        if (user.is_demo || user.blocked || user.deleted) throw new LocalError('Бұл аккаунт қолжетімсіз.', 403);
        const existingCred = this.db.prepare('SELECT password_hash FROM credentials WHERE user_id=?').get(String(user.id)) as { password_hash: string } | undefined;
        if (existingCred) throw new LocalError('Бұл нөмір бұрыннан тіркелген. «Кіру» арқылы кіріңіз.', 409);
        const userId = String(user.id);
        this.db.prepare('INSERT INTO credentials(user_id, password_hash, updated_at) VALUES(?,?,?)').run(userId, passwordHash(validPassword), created);
        this.db.prepare('UPDATE users SET phone_verified_at=COALESCE(phone_verified_at,?) WHERE id=?').run(created, userId);
        if (nameInput && user.name === 'Birge қолданушысы') {
          this.db.prepare('UPDATE users SET name=? WHERE id=?').run(nameInput, userId);
        }
        if (primaryAdmin && user.role !== 'admin') {
          this.db.prepare("UPDATE users SET role='admin' WHERE id=?").run(userId);
          this.audit(userId, 'provisionAdmin', userId, 'Негізгі әкімшінің аккаунты расталды.');
        }
        return this.createSession(userId, created);
      }
      const source = checkSignupSource(this.db, clientAddress, created);
      if (!source) return null;
      const userId = randomUUID();
      const suffix = userId.replaceAll('-', '').slice(0, 20);
      this.db.prepare(`INSERT INTO users(id,name,handle,city,bio,created_at,phone,phone_verified_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(userId, nameInput || 'Birge қолданушысы', '@birge_' + suffix, 'Астана', '', created, normalized, created);
      this.db.prepare('INSERT INTO credentials(user_id, password_hash, updated_at) VALUES(?,?,?)').run(userId, passwordHash(validPassword), created);
      this.db.prepare('INSERT INTO signup_accounts(user_id,ip_tag) VALUES(?,?)').run(userId, source);
      recordActivity(this.db, userId, 'action', 'register');
      if (primaryAdmin) {
        this.db.prepare("UPDATE users SET role='admin' WHERE id=?").run(userId);
        this.audit(userId, 'provisionAdmin', userId, 'Негізгі әкімшінің аккаунты ашылды.');
      }
      return this.createSession(userId, created);
    });
    if (!session) throw new LocalError('Бұл IP мекенжайынан 3 аккаунт ашылған. Бұрынғы нөміріңізбен кіре аласыз.', 429);
    return session;
  }

  loginWithPassword(phone: string, rawPassword: unknown, clientAddress: string): { userId: string; token: string } {
    const normalized = normalizePhone(phone);
    if (typeof rawPassword !== 'string' || !rawPassword.length || rawPassword.length > 128) {
      throw new LocalError('Құпиясөзді енгізіңіз.', 400);
    }
    const bucket = `login:${clientAddress}:${normalized}`;
    this.checkAuthRateLimit(bucket);
    const primaryAdmin = process.env.BIRGE_ADMIN_PHONE && normalizePhone(process.env.BIRGE_ADMIN_PHONE) === normalized;
    const outcome = this.transaction((): { ok: true; session: { userId: string; token: string } } | { ok: false; status: number; message: string } => {
      const created = now();
      const user = this.db.prepare('SELECT id,is_demo,blocked,deleted,role FROM users WHERE phone=?').get(normalized) as Row | undefined;
      if (!user) {
        this.recordAuthFailure(bucket);
        return { ok: false, status: 401, message: 'Бұл нөмір тіркелмеген. «Тіркелу» қойындысынан аккаунт ашыңыз.' };
      }
      if (user.is_demo || user.blocked || user.deleted) {
        return { ok: false, status: 403, message: 'Бұл аккаунт қолжетімсіз.' };
      }
      const userId = String(user.id);
      const cred = this.db.prepare('SELECT password_hash FROM credentials WHERE user_id=?').get(userId) as { password_hash: string } | undefined;
      if (!cred) {
        // Legacy account previously created via OTP has no password yet: set it on first password login.
        const valid = password(rawPassword);
        this.db.prepare('INSERT INTO credentials(user_id, password_hash, updated_at) VALUES(?,?,?)').run(userId, passwordHash(valid), created);
      } else if (!checkPassword(rawPassword, cred.password_hash)) {
        this.recordAuthFailure(bucket);
        return { ok: false, status: 401, message: 'Телефон нөмірі немесе құпиясөз қате.' };
      }
      this.clearAuthFailures(bucket);
      this.db.prepare('UPDATE users SET phone_verified_at=COALESCE(phone_verified_at,?) WHERE id=?').run(created, userId);
      if (primaryAdmin && user.role !== 'admin') {
        this.db.prepare("UPDATE users SET role='admin' WHERE id=?").run(userId);
        this.audit(userId, 'provisionAdmin', userId, 'Негізгі әкімшінің аккаунты расталды.');
      }
      return { ok: true, session: this.createSession(userId, created) };
    });
    if (!outcome.ok) throw new LocalError(outcome.message, outcome.status);
    return outcome.session;
  }

  changePassword(userId: string, currentPassword: unknown, nextPassword: unknown): void {
    const validNext = password(nextPassword);
    this.transaction(() => {
      const user = this.requireUser(userId);
      if (user.deleted || user.blocked) throw new LocalError('Бұл аккаунт қолжетімсіз.', 403);
      const cred = this.db.prepare('SELECT password_hash FROM credentials WHERE user_id=?').get(userId) as { password_hash: string } | undefined;
      if (cred && !checkPassword(currentPassword, cred.password_hash)) {
        throw new LocalError('Қазіргі құпиясөз қате.', 401);
      }
      this.db.prepare(`INSERT INTO credentials(user_id, password_hash, updated_at) VALUES(?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET password_hash=excluded.password_hash, updated_at=excluded.updated_at`)
        .run(userId, passwordHash(validNext), now());
      recordActivity(this.db, userId, 'action', 'changePassword');
    });
  }

  /** Called only after the messenger provider has proved ownership of this number. */
  loginVerifiedPhone(phone: string, clientAddress: string): { userId: string; token: string } {
    const normalized = normalizePhone(phone);
    const primaryAdmin = process.env.BIRGE_ADMIN_PHONE && normalizePhone(process.env.BIRGE_ADMIN_PHONE) === normalized;
    const session = this.transaction(() => {
      const created = now();
      const user = this.db.prepare('SELECT id,is_demo,blocked,deleted,role FROM users WHERE phone=?').get(normalized);
      const userId = user ? String(user.id) : randomUUID();
      if (user) {
        if (user.is_demo || user.blocked || user.deleted) throw new LocalError('Бұл аккаунт қолжетімсіз.', 403);
        this.db.prepare('UPDATE users SET phone_verified_at=COALESCE(phone_verified_at,?) WHERE id=?').run(created, userId);
      } else {
        const source = checkSignupSource(this.db, clientAddress, created);
        if (!source) return null; // Commit the denial before returning the limit error.
        const suffix = userId.replaceAll('-', '').slice(0, 20);
        this.db.prepare(`INSERT INTO users(id,name,handle,city,bio,created_at,phone,phone_verified_at)
          VALUES(?,?,?,?,?,?,?,?)`).run(userId, 'Birge қолданушысы', '@birge_' + suffix, 'Астана', '', created, normalized, created);
        this.db.prepare('INSERT INTO signup_accounts(user_id,ip_tag) VALUES(?,?)').run(userId, source);
        recordActivity(this.db, userId, 'action', 'register');
      }
      if (primaryAdmin && user?.role !== 'admin') {
        this.db.prepare("UPDATE users SET role='admin' WHERE id=?").run(userId);
        this.audit(userId, 'provisionAdmin', userId, 'Негізгі әкімшінің телефон нөмірі расталды.');
      }
      return this.createSession(userId, created);
    });
    if (!session) throw new LocalError('Бұл IP мекенжайынан 3 аккаунт ашылған. Бұрынғы нөміріңізбен кіре аласыз.', 429);
    return session;
  }

  logout(token?: string): void {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
    this.transaction(() => {
      const session = this.authSession(token);
      if (session) recordActivity(this.db, session.userId, 'action', 'logout');
      this.db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));
    });
  }

  private isOwner(profile: Row): boolean {
    const phone = process.env.BIRGE_ADMIN_PHONE;
    return Boolean(phone && profile.role === 'admin' && profile.phone_verified_at && !profile.blocked
      && !profile.deleted && !profile.is_demo && profile.phone === normalizePhone(phone));
  }

  analyticsOwner(token?: string): boolean {
    const session = this.authSession(token);
    return Boolean(session && this.isOwner(this.requireUser(session.userId)));
  }

  ownerActivity(token: string | undefined, role: 'admin' | 'user', page = 1) {
    if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
    return activityAccounts(this.db, role, page);
  }

  ownerUsage(token: string | undefined, days: 7 | 30) {
    return this.transaction(() => {
      if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
      if (days !== 7 && days !== 30) throw new LocalError('Есеп мерзімі жарамсыз.', 400);
      return featureUsageReport(this.db, days);
    });
  }

  ownerListingAnalytics(token: string | undefined, days: 7 | 30, filter: ListingAnalyticsFilter = 'all', page = 1) {
    return this.transaction(() => {
      if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
      if (days !== 7 && days !== 30) throw new LocalError('Есеп мерзімі жарамсыз.', 400);
      if (!['all', 'created', 'edited', 'reported'].includes(filter) || !Number.isSafeInteger(page) || page < 1) {
        throw new LocalError('Есеп параметрлері жарамсыз.', 400);
      }
      return listingAnalyticsReport(this.db, days, filter, page);
    });
  }

  ownerListingComplaints(token: string | undefined, days: 7 | 30, filters: ListingComplaintFilters = {}, page = 1) {
    return this.transaction(() => {
      if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
      if (days !== 7 && days !== 30) throw new LocalError('Есеп мерзімі жарамсыз.', 400);
      if (!Number.isSafeInteger(page) || page < 1 || !filters || typeof filters !== 'object'
        || (filters.day !== undefined && !isReportDay(filters.day))
        || (filters.reason !== undefined && !reportReasons.includes(filters.reason))
        || (filters.category !== undefined && !['swap','help','study','aid','task','unknown'].includes(filters.category))) {
        throw new LocalError('Есеп параметрлері жарамсыз.', 400);
      }
      const listingId = filters.listingId === undefined ? undefined : identifier(filters.listingId);
      return listingComplaintPage(this.db, days, { ...filters, listingId }, page);
    });
  }

  submitUsageFeedback(token: string | undefined, feature: unknown, reason: unknown): void {
    this.transaction(() => {
      const session = this.authSession(token);
      if (!session) throw new LocalError('Аккаунтқа кіріңіз.', 401);
      if (this.requireUser(session.userId).role !== 'user') throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
      if (!isFeatureId(feature) || !isFeedbackReason(reason)) throw new LocalError('Жауапты тізімнен таңдаңыз.', 400);
      recordFeatureFeedback(this.db, session.userId, feature, reason);
    });
  }

  developerHandovers(token?: string): Record<string, DeveloperHandover> {
    if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
    const rows = this.db.prepare('SELECT author_key, text, revision, updated_at FROM developer_handovers').all();
    return Object.fromEntries(rows.map(row => [String(row.author_key), {
      text: String(row.text), revision: Number(row.revision), updatedAt: String(row.updated_at),
    }]));
  }

  saveDeveloperHandover(token: string | undefined, key: string, revision: number, text: string): HandoverResult {
    return this.transaction(() => {
      if (!this.analyticsOwner(token)) throw new LocalError('Бұл бөлімге қолжетімділік жоқ', 403);
      if (typeof key !== 'string' || !/^[a-f\d]{64}$/.test(key) || !Number.isSafeInteger(revision) || revision < 0
        || typeof text !== 'string' || text.length > handoverLimit || text.includes('\0')) return { status: 'invalid' };
      const row = this.db.prepare('SELECT text, revision, updated_at FROM developer_handovers WHERE author_key=?').get(key);
      const current = row ? { text: String(row.text), revision: Number(row.revision), updatedAt: String(row.updated_at) } : emptyHandover;
      if (current.revision !== revision) return { status: 'conflict', note: current };
      const clean = text.trim();
      if (clean === current.text) return { status: 'saved', note: current };
      const note = { text: clean, revision: revision + 1, updatedAt: now() };
      this.db.prepare(`INSERT INTO developer_handovers(author_key,text,revision,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(author_key) DO UPDATE SET text=excluded.text,revision=excluded.revision,updated_at=excluded.updated_at`)
        .run(key, note.text, note.revision, note.updatedAt);
      return { status: 'saved', note };
    });
  }

  visitSection(token: string | undefined, section: unknown) {
    if (!isActivitySection(section)) return;
    const session = this.authSession(token);
    if (!session) return;
    if (section.startsWith('/admin') && this.requireUser(session.userId).role !== 'admin') return;
    this.transaction(() => recordActivity(this.db, session.userId, 'page', section));
  }

  /** Local operator only. */
  provisionAdmin(handle: string): string {
    const normalized = `@${string(handle, 'Пайдаланушы аты', 3, 31).replace(/^@/, '').toLowerCase()}`;
    return this.transaction(() => {
      const user = this.db.prepare('SELECT * FROM users WHERE handle = ? COLLATE NOCASE').get(normalized) as Row | undefined;
      if (!user) throw new LocalError('Профиль табылмады.', 404);
      if (!user.phone_verified_at) throw new LocalError('Алдымен телефон нөмірін растаңыз.', 403);
      if (user.is_demo || user.blocked || user.deleted) throw new LocalError('Үлгі, бұғатталған немесе жойылған профиль әкімші бола алмайды.', 403);
      const userId = String(user.id);
      if (user.role !== 'admin') {
        this.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(userId);
        this.audit(userId, 'provisionAdmin', userId, 'Жергілікті оператор әкімші құқығын берді.');
      }
      return userId;
    });
  }

  /** Operator-only migration of an unverified legacy account. Proof of ownership is still required at login. */
  bindPhone(handle: string, phone: string): string {
    const normalizedHandle = `@${string(handle, 'Пайдаланушы аты', 3, 31).replace(/^@/, '').toLowerCase()}`;
    const normalizedPhone = normalizePhone(phone);
    return this.transaction(() => {
      const user = this.db.prepare('SELECT * FROM users WHERE handle = ? COLLATE NOCASE').get(normalizedHandle) as Row | undefined;
      if (!user) throw new LocalError('Профиль табылмады.', 404);
      if (user.is_demo || user.deleted) throw new LocalError('Үлгі немесе жойылған профильге телефон нөмірін тіркеуге болмайды.', 403);
      const userId = String(user.id);
      if (this.db.prepare('SELECT 1 FROM users WHERE phone = ? AND id <> ?').get(normalizedPhone, userId)) throw new LocalError('Бұл телефон нөмірі басқа профильге тіркелген.', 409);
      if (user.phone !== normalizedPhone) {
        if (user.phone_verified_at) throw new LocalError('Расталған нөмір басқа аккаунтқа ауыстырылмайды.', 409);
        this.db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(normalizedPhone, userId);
        this.audit(userId, 'bindPhone', userId, 'Жергілікті оператор телефон нөмірін тіркеді.');
      }
      return userId;
    });
  }

  private requireUser(userId: string): Row {
    const user = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Row | undefined;
    if (!user) throw new LocalError('Профиль табылмады.', 404);
    return user;
  }

  private requireActiveUser(userId: string): Row {
    const user = this.requireUser(userId);
    if (user.deleted) throw new LocalError('Бұл аккаунт жойылған.', 403);
    if (user.blocked) throw new LocalError('Бұл пайдаланушы бұғатталған.', 403);
    return user;
  }

  private requireListing(id: string, ownerId?: string): Row {
    const listing = this.db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as Row | undefined;
    if (!listing) throw new LocalError('Хабарландыру табылмады.', 404);
    if (ownerId && listing.owner_id !== ownerId) throw new LocalError('Тек өз хабарландыруыңызды өзгерте аласыз.', 403);
    return listing;
  }

  private requireConversation(id: string, userId: string): void {
    if (!this.db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').get(id, userId)) throw new LocalError('Бұл чатқа кіруге рұқсат жоқ.', 403);
  }

  private notice(userId: string, text: string, href: string): void {
    this.db.prepare('INSERT INTO notifications (id,user_id,text,href,created_at) VALUES (?,?,?,?,?)').run(randomUUID(), userId, text, href, now());
  }

  private audit(actorId: string, action: string, targetId: string, reason: string): void {
    this.db.prepare('INSERT INTO moderation_events (id,actor_id,action,target_id,reason,created_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), actorId, action, targetId, reason, now());
    if (action !== 'bindPhone' && action !== 'provisionAdmin') recordActivity(this.db, actorId, 'action', action);
  }

  snapshot(userId: string): Snapshot {
    const viewer = this.requireUser(userId);
    if (viewer.deleted) throw new LocalError('Бұл аккаунт жойылған.', 403);
    const isAdmin = viewer.role === 'admin' && !viewer.blocked;
    const allReviewRows = this.db.prepare(`SELECT r.* FROM user_reviews r
      JOIN users author ON author.id = r.author_id
      JOIN users target ON target.id = r.target_user_id
      WHERE author.deleted = 0 AND target.deleted = 0
      ORDER BY r.updated_at DESC, r.rowid DESC`).all() as Row[];
    const reviews: UserReview[] = allReviewRows.map(row => ({
      id: String(row.id),
      targetUserId: String(row.target_user_id),
      authorId: String(row.author_id),
      kind: row.kind as ReviewSentiment,
      rating: Number(row.rating),
      body: String(row.body),
      mlSentiment: row.ml_sentiment as ReviewSentiment,
      mlScore: Number(row.ml_score ?? 0),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
    const reviewsByTarget = new Map<string, UserReview[]>();
    for (const review of reviews) {
      const list = reviewsByTarget.get(review.targetUserId) ?? [];
      list.push(review);
      reviewsByTarget.set(review.targetUserId, list);
    }
    // Pre-aggregate per-user metrics in O(1) SQL queries instead of N+1 queries per user.
    const listingStatsByUser = new Map<string, { total: number; completed: number; active: number }>();
    for (const row of this.db.prepare(`SELECT owner_id,
      COUNT(*) AS total,
      SUM(CASE WHEN status='completed' AND moderation='visible' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status='active' AND moderation='visible' THEN 1 ELSE 0 END) AS active
      FROM listings GROUP BY owner_id`).all() as Row[]) {
      listingStatsByUser.set(String(row.owner_id), {
        total: Number(row.total ?? 0), completed: Number(row.completed ?? 0), active: Number(row.active ?? 0),
      });
    }
    // Count only credible reports: moderator-resolved OR ML-verified non-duplicate/non-vague open reports.
    const reportStatsByUser = new Map<string, { credibleOpen: number; resolved: number }>();
    for (const row of this.db.prepare(`SELECT r.target_user_id,
      SUM(CASE WHEN r.status='open' AND a.model_topic IN ('threat','fraud','spam','abuse') AND a.action NOT IN ('duplicate','needs_details') THEN 1 ELSE 0 END) AS credible_open,
      SUM(CASE WHEN r.status='resolved' THEN 1 ELSE 0 END) AS resolved
      FROM reports r LEFT JOIN report_triage a ON a.report_id=r.id
      GROUP BY r.target_user_id`).all() as Row[]) {
      reportStatsByUser.set(String(row.target_user_id), {
        credibleOpen: Number(row.credible_open ?? 0), resolved: Number(row.resolved ?? 0),
      });
    }
    const priorActionsByUser = new Map<string, number>();
    for (const row of this.db.prepare(`SELECT COALESCE(l.owner_id, e.target_id) AS uid, COUNT(*) AS cnt
      FROM moderation_events e LEFT JOIN listings l ON l.id=e.target_id
      WHERE e.action IN ('agentBlockUser','agentHideListing')
      GROUP BY uid`).all() as Row[]) {
      priorActionsByUser.set(String(row.uid), Number(row.cnt ?? 0));
    }
    const sharedSignupByUser = new Map<string, number>();
    for (const row of this.db.prepare(`SELECT target.user_id AS uid, COUNT(*) AS cnt
      FROM signup_accounts target JOIN signup_accounts source ON source.ip_tag=target.ip_tag
      GROUP BY target.user_id`).all() as Row[]) {
      sharedSignupByUser.set(String(row.uid), Number(row.cnt ?? 0));
    }

    const emptyTrust: UserTrustScore = {
      percent: 0, level: 'low', reviewCount: 0, positiveReviews: 0,
      neutralReviews: 0, negativeReviews: 0, averageRating: 0, mlSentimentPercent: 50,
    };
    const nowMs = Date.now();
    const people = (this.db.prepare(`SELECT u.*,
      (SELECT COUNT(*) FROM follows f JOIN users member ON member.id=f.follower_id WHERE f.followed_id = u.id AND member.deleted=0) AS followers,
      (SELECT COUNT(*) FROM follows f JOIN users member ON member.id=f.followed_id WHERE f.follower_id = u.id AND member.deleted=0) AS following,
      EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = u.id) AS followed
      FROM users u ORDER BY u.is_demo DESC, u.created_at ASC, u.id ASC`).all(userId) as Row[]).map((row): UserProfile => {
      const id = String(row.id);
      const deleted = Boolean(row.deleted);
      const blocked = Boolean(row.blocked);
      const followersCount = Number(row.followers);
      const lStats = listingStatsByUser.get(id) ?? { total: 0, completed: 0, active: 0 };
      const rStats = reportStatsByUser.get(id) ?? { credibleOpen: 0, resolved: 0 };
      const credibleReports = rStats.credibleOpen + rStats.resolved;
      const priorActions = priorActionsByUser.get(id) ?? 0;
      const sharedSignup = sharedSignupByUser.get(id) ?? 0;
      const ageDays = Math.max(0, Math.floor((nowMs - Date.parse(String(row.created_at))) / 86_400_000));
      const riskScore = assessAccountRisk({
        accountAgeDays: ageDays, listingCount: lStats.total, reportCount: credibleReports,
        priorAgentActions: priorActions, sharedSignupCount: sharedSignup,
      }).score;
      const targetReviews = reviewsByTarget.get(id) ?? [];
      const trustScore = deleted ? emptyTrust : predictUserTrustScore({
        reviews: targetReviews.map(item => ({
          rating: item.rating, kind: item.kind, text: item.body,
          mlSentiment: item.mlSentiment, mlScore: item.mlScore,
        })),
        completedListings: lStats.completed,
        activeListings: lStats.active,
        followers: followersCount,
        openReports: rStats.credibleOpen,
        resolvedReports: rStats.resolved,
        accountRisk: riskScore,
        blocked,
      });
      const person: UserProfile = {
        id, name: String(row.name), handle: String(row.handle), city: String(row.city), bio: String(row.bio), avatar: String(row.avatar),
        isDemo: Boolean(row.is_demo), followers: followersCount, following: Number(row.following), followed: Boolean(row.followed),
        role: row.role as UserProfile['role'], blocked, deleted, blockReason: isAdmin || id === userId ? String(row.block_reason) : '',
        phone: id === userId ? String(row.phone ?? '') : '', createdAt: isAdmin || id === userId ? String(row.created_at) : '',
        trustScore,
        ...(isAdmin ? { accountRisk: riskScore } : {}),
      };
      if (deleted && !isAdmin) return { ...person, name: 'Жойылған аккаунт', handle: '', city: '', bio: '', avatar: '', phone: '', followers: 0, following: 0, followed: false };
      return person;
    });
    const profile = people.find(person => person.id === userId)!;
    const listingRows = this.db.prepare('SELECT * FROM listings ORDER BY created_at DESC, id DESC').all() as Row[];
    const allListings = listingRows.map((row): Listing => ({
      id: String(row.id), ownerId: String(row.owner_id), category: row.category as Category, title: String(row.title), description: String(row.description), city: String(row.city), district: String(row.district), price: Number(row.price), image: String(row.image), status: row.status as Listing['status'], createdAt: String(row.created_at), updatedAt: String(row.updated_at),
      moderation: row.moderation as Listing['moderation'], moderationReason: isAdmin || row.owner_id === userId ? String(row.moderation_reason) : '',
    }));
    const blockedUsers = new Set(people.filter(person => person.blocked || person.deleted).map(person => person.id));
    const listings = allListings.filter(listing => listing.moderation === 'visible' && !blockedUsers.has(listing.ownerId));
    const favorites = (this.db.prepare('SELECT listing_id FROM favorites WHERE user_id = ? ORDER BY listing_id').all(userId) as Row[]).map(row => String(row.listing_id));
    const conversations = (this.db.prepare(`SELECT c.*,
      (SELECT COUNT(*) FROM message_receipts r JOIN messages m ON m.id = r.message_id WHERE m.conversation_id = c.id AND r.user_id = ? AND r.read_at IS NULL) AS unread
      FROM conversations c JOIN conversation_members cm ON cm.conversation_id = c.id
      WHERE cm.user_id = ? ORDER BY c.updated_at DESC, c.id DESC`).all(userId, userId) as Row[]).map((row): Conversation => ({
      id: String(row.id), title: String(row.title), kind: row.kind as Conversation['kind'], unread: Number(row.unread), updatedAt: String(row.updated_at),
      members: (this.db.prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? ORDER BY user_id').all(String(row.id)) as Row[]).map(member => String(member.user_id)),
    }));
    const messages = (this.db.prepare(`SELECT m.*,
      CASE WHEN m.sender_id = ? THEN NOT EXISTS(SELECT 1 FROM message_receipts r WHERE r.message_id = m.id AND r.read_at IS NULL)
      ELSE EXISTS(SELECT 1 FROM message_receipts r WHERE r.message_id = m.id AND r.user_id = ? AND r.read_at IS NOT NULL) END AS is_read
      FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
      WHERE cm.user_id = ? ORDER BY m.created_at ASC, m.rowid ASC`).all(userId, userId, userId) as Row[]).map((row): Message => ({
      id: String(row.id), conversationId: String(row.conversation_id), senderId: String(row.sender_id), body: String(row.body), createdAt: String(row.created_at), read: Boolean(row.is_read),
    }));
    const notifications = (this.db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200').all(userId) as Row[]).map((row): Notice => ({ id: String(row.id), text: String(row.text), href: String(row.href), read: Boolean(row.is_read), createdAt: String(row.created_at) }));
    const reports = (this.db.prepare(`SELECT r.*,a.topic,a.priority,a.action AS agent_action,a.related_id,a.clarification,a.model_topic,a.agent_decision,a.context_score,a.context_summary
      FROM reports r LEFT JOIN report_triage a ON a.report_id=r.id ${isAdmin ? '' : 'WHERE reporter_id = ?'}
      ORDER BY r.created_at DESC,r.rowid DESC`).all(...(isAdmin ? [] : [userId])) as Row[]).map((row): Report => ({
      id: String(row.id), targetType: row.target_type as Report['targetType'], targetId: String(row.target_id), targetLabel: String(row.target_label), targetUserId: String(row.target_user_id),
      reporterId: String(row.reporter_id), reason: String(row.reason), details: String(row.details), status: row.status as Report['status'], resolution: String(row.resolution),
      createdAt: String(row.created_at), resolvedAt: String(row.resolved_at), reviewedBy: String(row.reviewed_by),
      clarification: String(row.clarification ?? ''),
      needsDetails: row.agent_action === 'needs_details' && row.status === 'open',
      ...(isAdmin && row.agent_action ? { triage: { topic: row.topic as NonNullable<Report['triage']>['topic'],
        ...(row.model_topic ? { modelTopic: row.model_topic as NonNullable<Report['triage']>['topic'] } : {}),
        ...(row.agent_decision && row.agent_decision !== 'none' ? { agentDecision: row.agent_decision as NonNullable<Report['triage']>['agentDecision'] } : {}),
        contextScore: Number(row.context_score ?? 0), contextSummary: String(row.context_summary ?? ''),
        priority: row.priority as 'urgent' | 'normal', action: row.agent_action as NonNullable<Report['triage']>['action'],
        ...(row.related_id ? { relatedId: String(row.related_id) } : {}) } } : {}),
    }));
    const moderation = isAdmin ? {
      users: people, listings: allListings, suspicious: suspiciousSignups(this.db),
      spamReviews: Object.fromEntries(listingRows.flatMap(row => {
        if (row.moderation !== 'visible' || row.status !== 'active' || blockedUsers.has(String(row.owner_id))) return [];
        const revision = spamReviewRevision(String(row.title), String(row.description));
        return revision && row.spam_reviewed_revision !== revision ? [[String(row.id), revision]] : [];
      })),
      log: (this.db.prepare('SELECT * FROM moderation_events ORDER BY created_at DESC, rowid DESC').all() as Row[]).map((row): ModerationEvent => ({
        id: String(row.id), actorId: String(row.actor_id), action: String(row.action), targetId: String(row.target_id), reason: String(row.reason), createdAt: String(row.created_at),
      })),
    } : undefined;
    const accountActivity = (this.db.prepare('SELECT kind,code,at FROM account_activity WHERE user_id=? ORDER BY at DESC,seq DESC LIMIT 20')
      .all(userId) as Row[]).map((row): ActivityEvent => ({
      kind: row.kind as ActivityEvent['kind'], code: String(row.code), at: String(row.at),
    }));
    const activeSessions = Number((this.db.prepare('SELECT count(*) AS count FROM sessions WHERE user_id=? AND authenticated=1 AND phone_verified=1 AND expires_at>?')
      .get(userId, now()) as { count: number }).count);
    return { profile, people, listings, favorites, conversations, messages, notifications, reports, reviews, accountActivity, activeSessions,
      ...(this.isOwner(viewer) ? { analyticsOwner: true } : {}), ...(moderation ? { moderation } : {}) };
  }

  act(userId: string, input: unknown): ActionResult {
    const request = record(input);
    const action = string(request.action, 'Әрекет', 1, 40);
    const data = record(request.data);
    const id = this.transaction((): string | undefined => {
      const actor = this.requireUser(userId);
      if (actor.deleted) throw new LocalError('Бұл аккаунт жойылған.', 403);
      if (actor.blocked && action !== 'readNotifications' && action !== 'readConversation') throw new LocalError('Профиліңіз бұғатталған. Тек хабарламалар мен хабарландыруларды оқи аласыз.', 403);
      if (['resolveReport', 'moderateListing', 'dismissListingFlag', 'blockUser', 'adminRole', 'adminProfile', 'deleteUser', 'restoreUser'].includes(action) && actor.role !== 'admin') throw new LocalError('Бұл әрекет тек әкімшіге қолжетімді.', 403);
      switch (action) {
        case 'profile':
        case 'adminProfile': {
          const targetId = action === 'adminProfile' ? identifier(data.id) : userId;
          const target = this.requireUser(targetId);
          if (target.deleted) throw new LocalError('Алдымен аккаунтты қалпына келтіріңіз.', 403);
          const reason = action === 'adminProfile' ? string(data.reason, 'Өңдеу себебі', 3, 1000) : '';
          const value = profileInput(data);
          if (this.db.prepare('SELECT 1 FROM users WHERE handle = ? COLLATE NOCASE AND id <> ?').get(value.handle, targetId)) throw new LocalError('Бұл пайдаланушы аты бос емес.', 409);
          this.db.prepare('UPDATE users SET name = ?,handle = ?,city = ?,bio = ?,avatar = ? WHERE id = ?').run(value.name, value.handle, value.city, value.bio, value.avatar, targetId);
          if (action === 'adminProfile') {
            this.audit(userId, 'adminProfile', targetId, reason);
            this.notice(targetId, `Әкімші профиліңіздің мәліметтерін өзгертті. Себебі: ${reason}`, '/profile');
          } else recordActivity(this.db, userId, 'action', 'profile');
          break;
        }
        case 'createListing': {
          const value = listingInput(data);
          const listingId = randomUUID();
          const timestamp = now();
          this.db.prepare('INSERT INTO listings (id,owner_id,category,title,description,city,district,price,image,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(listingId, userId, value.category, value.title, value.description, value.city, value.district, value.price, value.image, timestamp, timestamp);
          recordActivity(this.db, userId, 'action', 'createListing');
          return listingId;
        }
        case 'updateListing': {
          const listingId = identifier(data.id);
          const listing = this.requireListing(listingId, actor.role === 'admin' ? undefined : userId);
          if (actor.role !== 'admin' && listing.moderation === 'removed') throw new LocalError('Әкімші жасырған хабарландыруды өзгерте алмайсыз.', 403);
          const value = listingInput(data);
          if (Object.entries(value).every(([field, next]) => listing[field] === next)) break;
          const changedAt = now();
          this.db.prepare('UPDATE listings SET category = ?,title = ?,description = ?,city = ?,district = ?,price = ?,image = ?,updated_at = ? WHERE id = ?').run(value.category, value.title, value.description, value.city, value.district, value.price, value.image, changedAt, listingId);
          if (!actor.is_demo) this.db.prepare('INSERT INTO listing_content_edits(listing_id,editor,at) VALUES(?,?,?)')
            .run(listingId, listing.owner_id === userId ? 'owner' : 'admin', changedAt);
          if (actor.role === 'admin') {
            this.audit(userId, 'updateListing', listingId, `«${listing.title}» хабарландыруы өңделді.`);
            if (listing.owner_id !== userId) this.notice(String(listing.owner_id), `Әкімші «${listing.title}» хабарландыруыңызды өңдеді.`, '/profile');
          } else recordActivity(this.db, userId, 'action', 'updateListing');
          break;
        }
        case 'listingStatus': {
          const listingId = identifier(data.id);
          const listing = this.requireListing(listingId, actor.role === 'admin' ? undefined : userId);
          if (actor.role !== 'admin' && listing.moderation === 'removed') throw new LocalError('Әкімші жасырған хабарландырудың күйін өзгерте алмайсыз.', 403);
          if (data.status !== 'active' && data.status !== 'completed') throw new LocalError('Хабарландыру күйі дұрыс емес.');
          this.db.prepare('UPDATE listings SET status = ?,updated_at = ? WHERE id = ?').run(data.status, now(), listingId);
          if (actor.role === 'admin' && listing.status !== data.status) {
            const reason = `«${listing.title}» хабарландыруы ${data.status === 'active' ? 'белсенді' : 'аяқталған'} деп белгіленді.`;
            this.audit(userId, 'listingStatus', listingId, reason);
            if (listing.owner_id !== userId) this.notice(String(listing.owner_id), `Әкімші: ${reason}`, '/profile');
          } else if (listing.status !== data.status) recordActivity(this.db, userId, 'action', 'listingStatus');
          break;
        }
        case 'deleteListing': {
          const listingId = identifier(data.id);
          const listing = this.requireListing(listingId, actor.role === 'admin' ? undefined : userId);
          this.db.prepare('DELETE FROM listings WHERE id = ?').run(listingId);
          if (actor.role === 'admin') {
            this.audit(userId, 'deleteListing', listingId, `«${listing.title}» хабарландыруы біржола жойылды.`);
            if (listing.owner_id !== userId) this.notice(String(listing.owner_id), `Әкімші «${listing.title}» хабарландыруыңызды біржола жойды.`, '/profile');
          } else recordActivity(this.db, userId, 'action', 'deleteListing');
          break;
        }
        case 'favorite': {
          const listingId = identifier(data.id);
          const listing = this.requireListing(listingId);
          if (boolean(data.enabled)) {
            if (listing.moderation === 'removed') throw new LocalError('Бұл хабарландыру жасырылған.', 403);
            this.requireActiveUser(String(listing.owner_id));
            if (this.db.prepare('INSERT OR IGNORE INTO favorites (user_id,listing_id) VALUES (?,?)').run(userId, listingId).changes)
              recordActivity(this.db, userId, 'action', 'saveFavorite');
          }
          else if (this.db.prepare('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?').run(userId, listingId).changes)
            recordActivity(this.db, userId, 'action', 'removeFavorite');
          break;
        }
        case 'follow': {
          const followedId = identifier(data.id);
          this.requireUser(followedId);
          if (followedId === userId) throw new LocalError('Өзіңізге жазыла алмайсыз.');
          if (boolean(data.enabled)) {
            this.requireActiveUser(followedId);
            const result = this.db.prepare('INSERT OR IGNORE INTO follows (follower_id,followed_id) VALUES (?,?)').run(userId, followedId);
            if (result.changes) {
              this.notice(followedId, `${actor.name} сізге жазылды.`, `/profile?user=${encodeURIComponent(userId)}`);
              recordActivity(this.db, userId, 'action', 'follow');
            }
          } else if (this.db.prepare('DELETE FROM follows WHERE follower_id = ? AND followed_id = ?').run(userId, followedId).changes)
            recordActivity(this.db, userId, 'action', 'unfollow');
          break;
        }
        case 'conversation': {
          if (!Array.isArray(data.members) || data.members.length < 1 || data.members.length > 19) throw new LocalError('Чатқа 1–19 адам таңдаңыз.');
          const members = [...new Set([userId, ...data.members.map(identifier)])].sort();
          if (members.length < 2 || members.length > 20) throw new LocalError('Чатқа басқа қатысушы таңдаңыз.');
          members.forEach(member => this.requireActiveUser(member));
          const title = data.title === undefined ? '' : string(data.title, 'Чат атауы', 0, 100);
          const kind = members.length === 2 && !title ? 'direct' : 'group';
          const directKey = kind === 'direct' ? members.join(':') : null;
          if (directKey) {
            const existing = this.db.prepare('SELECT id FROM conversations WHERE direct_key = ?').get(directKey) as Row | undefined;
            if (existing) return String(existing.id);
          }
          const conversationId = randomUUID();
          this.db.prepare('INSERT INTO conversations (id,title,kind,direct_key,updated_at) VALUES (?,?,?,?,?)').run(conversationId, kind === 'group' ? title || 'Топтық чат' : '', kind, directKey, now());
          const insertMember = this.db.prepare('INSERT INTO conversation_members (conversation_id,user_id) VALUES (?,?)');
          for (const member of members) insertMember.run(conversationId, member);
          recordActivity(this.db, userId, 'action', 'conversation');
          return conversationId;
        }
        case 'message': {
          const conversationId = identifier(data.conversationId);
          this.requireConversation(conversationId, userId);
          if (this.db.prepare(`SELECT 1 FROM conversations c
            JOIN conversation_members cm ON cm.conversation_id = c.id JOIN users u ON u.id = cm.user_id
            WHERE c.id = ? AND c.kind = 'direct' AND (u.blocked = 1 OR u.deleted = 1)`).get(conversationId)) throw new LocalError('Бұғатталған немесе жойылған аккаунтқа хабарлама жібере алмайсыз.', 403);
          const body = string(data.body, 'Хабарлама', 1, 4000);
          const messageId = randomUUID();
          const timestamp = now();
          this.db.prepare('INSERT INTO messages (id,conversation_id,sender_id,body,created_at) VALUES (?,?,?,?,?)').run(messageId, conversationId, userId, body, timestamp);
          this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(timestamp, conversationId);
          const members = this.db.prepare('SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id = ? AND cm.user_id <> ? AND u.deleted=0').all(conversationId, userId) as Row[];
          for (const member of members) {
            const recipient = String(member.user_id);
            this.db.prepare('INSERT INTO message_receipts (message_id,user_id) VALUES (?,?)').run(messageId, recipient);
            this.notice(recipient, `${actor.name}: ${body.slice(0, 100)}${body.length > 100 ? '…' : ''}`, `/chats?conversation=${encodeURIComponent(conversationId)}`);
          }
          recordActivity(this.db, userId, 'action', 'message');
          return messageId;
        }
        case 'report': {
          if (data.targetType !== 'listing' && data.targetType !== 'user') throw new LocalError('Шағым нысаны дұрыс емес.');
          const targetType = data.targetType;
          const targetId = identifier(data.targetId);
          const reason = string(data.reason, 'Шағым себебі', 3, 120);
          const details = string(data.details, 'Қосымша мәлімет', 0, 2000);
          const target = targetType === 'listing' ? this.requireListing(targetId) : this.requireUser(targetId);
          const targetUserId = targetType === 'listing' ? String(target.owner_id) : targetId;
          if (this.requireUser(targetUserId).deleted) throw new LocalError('Бұл аккаунт жойылған.', 404);
          if (targetUserId === userId) throw new LocalError('Өзіңізге немесе өз хабарландыруыңызға шағым жібере алмайсыз.');
          const duplicate = this.db.prepare("SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open'").get(userId, targetType, targetId) as Row | undefined;
          if (duplicate) return String(duplicate.id);
          const recent = this.db.prepare('SELECT COUNT(*) AS count FROM reports WHERE reporter_id = ? AND created_at >= ?').get(userId, new Date(Date.now() - 10 * 60_000).toISOString()) as Row;
          if (Number(recent.count) >= 5) throw new LocalError('10 минут ішінде 5 шағымға дейін жіберуге болады. Кейінірек қайталаңыз.', 429);
          const reportId = randomUUID();
          const label = targetType === 'listing' ? String(target.title) : `${target.name} (${target.handle})`;
          this.db.prepare('INSERT INTO reports (id,target_type,target_id,target_label,target_user_id,reporter_id,reason,details,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(reportId, targetType, targetId, label, targetUserId, userId, reason, details, now());
          triageReport(this.db, reportId, this.notice.bind(this));
          recordActivity(this.db, userId, 'action', 'report');
          return reportId;
        }
        case 'clarifyReport': {
          const id = identifier(data.id);
          const details = string(data.details, 'Қосымша мәлімет', 5, 2000);
          const report = this.db.prepare(`SELECT r.status,a.action,a.clarification FROM reports r
            JOIN report_triage a ON a.report_id=r.id WHERE r.id=? AND r.reporter_id=?`).get(id,userId);
          if (!report) throw new LocalError('Шағым табылмады.', 404);
          if (details === report.clarification) return id;
          if (report.status !== 'open' || report.action !== 'needs_details') throw new LocalError('Бұл шағымға мәлімет қосу аяқталды.', 409);
          triageReport(this.db, id, this.notice.bind(this), details);
          recordActivity(this.db, userId, 'action', 'clarifyReport');
          return id;
        }
        case 'resolveReport': {
          const reportId = identifier(data.id);
          if (data.status !== 'resolved' && data.status !== 'dismissed') throw new LocalError('Шағым күйі дұрыс емес.');
          const resolution = string(data.resolution, 'Шешім', 3, 1000);
          const report = this.db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as Row | undefined;
          if (!report) throw new LocalError('Шағым табылмады.', 404);
          if (report.status !== 'open') return reportId;
          const changed = this.db.prepare("UPDATE reports SET status = ?,resolution = ?,resolved_at = ?,reviewed_by = ? WHERE id = ? AND status = 'open'").run(data.status, resolution, now(), userId, reportId);
          if (changed.changes) {
            this.notice(String(report.reporter_id), `«${report.target_label}» туралы шағымыңыз ${data.status === 'resolved' ? 'қаралды' : 'қабылданбады'}. ${resolution}`, '/profile?reports=1');
            this.audit(userId, data.status === 'resolved' ? 'resolveReport' : 'dismissReport', reportId, resolution);
          }
          return reportId;
        }
        case 'dismissListingFlag': {
          const listingId = identifier(data.id);
          const listing = this.requireListing(listingId);
          const revision = spamReviewRevision(String(listing.title), String(listing.description));
          if (!revision || data.revision !== revision) throw new LocalError('Мәтін өзгерді. Жарияланымды қайта ашыңыз.', 409);
          if (listing.spam_reviewed_revision === revision) return listingId;
          const reason = string(data.reason, 'Шешім себебі', 3, 1000);
          this.db.prepare('UPDATE listings SET spam_reviewed_revision=? WHERE id=?').run(revision, listingId);
          this.audit(userId, 'dismissListingFlag', listingId, reason);
          return listingId;
        }
        case 'moderateListing': {
          const listingId = identifier(data.id);
          const removed = boolean(data.removed);
          const reason = string(data.reason, 'Шешім себебі', 3, 1000);
          const listing = this.requireListing(listingId);
          const moderation = removed ? 'removed' : 'visible';
          if (listing.moderation === moderation) return listingId;
          this.db.prepare('UPDATE listings SET moderation = ?,moderation_reason = ?,updated_at = ? WHERE id = ?').run(moderation, reason, now(), listingId);
          this.notice(String(listing.owner_id), `«${listing.title}» хабарландыруы ${removed ? 'жасырылды' : 'қалпына келтірілді'}. Себебі: ${reason}`, removed ? '/profile' : `/board?listing=${encodeURIComponent(listingId)}`);
          this.audit(userId, removed ? 'removeListing' : 'restoreListing', listingId, reason);
          return listingId;
        }
        case 'blockUser': {
          const targetId = identifier(data.id);
          const blocked = boolean(data.blocked);
          const reason = string(data.reason, 'Шешім себебі', 3, 1000);
          if (targetId === userId) throw new LocalError('Өзіңізді бұғаттай алмайсыз.', 403);
          const target = this.requireUser(targetId);
          if (target.deleted) throw new LocalError('Алдымен аккаунтты қалпына келтіріңіз.', 403);
          if (blocked && target.role === 'admin') throw new LocalError('Әкімшіні бұғаттау алдында оның әкімші құқығын алыңыз.', 403);
          if (Boolean(target.blocked) === blocked) return targetId;
          this.db.prepare('UPDATE users SET blocked = ?,block_reason = ? WHERE id = ?').run(Number(blocked), blocked ? reason : '', targetId);
          this.notice(targetId, `Профиліңіз ${blocked ? 'бұғатталды' : 'бұғаттан шығарылды'}. Себебі: ${reason}`, '/profile');
          this.audit(userId, blocked ? 'blockUser' : 'unblockUser', targetId, reason);
          return targetId;
        }
        case 'deleteUser':
        case 'restoreUser': {
          const targetId = identifier(data.id);
          const reason = string(data.reason, 'Шешім себебі', 3, 1000);
          if (targetId === userId) throw new LocalError('Өз аккаунтыңызды жоя алмайсыз.', 403);
          const target = this.requireUser(targetId);
          if (target.role === 'admin') throw new LocalError('Алдымен пайдаланушының әкімші құқығын алыңыз.', 403);
          const deleted = action === 'deleteUser';
          if (Boolean(target.deleted) === deleted) return targetId;
          this.db.prepare('UPDATE users SET deleted=? WHERE id=?').run(Number(deleted), targetId);
          this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(targetId);
          this.db.prepare('DELETE FROM password_setup WHERE user_id=?').run(targetId);
          this.notice(targetId, `Аккаунтыңыз ${deleted ? 'жойылды' : 'қалпына келтірілді'}. Себебі: ${reason}`, '/profile');
          this.audit(userId, action, targetId, reason);
          return targetId;
        }
        case 'adminRole': {
          const targetId = identifier(data.id);
          if (data.role !== 'user' && data.role !== 'admin') throw new LocalError('Пайдаланушы рөлі дұрыс емес.');
          if (targetId === userId) throw new LocalError('Өз әкімші құқығыңызды өзгерте алмайсыз.', 403);
          const target = this.requireUser(targetId);
          if (target.deleted) throw new LocalError('Алдымен аккаунтты қалпына келтіріңіз.', 403);
          if (data.role === 'admin' && (target.is_demo || target.blocked)) throw new LocalError('Үлгі немесе бұғатталған профиль әкімші бола алмайды.', 403);
          if (data.role === 'admin' && !target.phone_verified_at) throw new LocalError('Пайдаланушы алдымен телефон нөмірін растауы керек.', 403);
          if (data.role === 'user' && target.phone && process.env.BIRGE_ADMIN_PHONE && target.phone === normalizePhone(process.env.BIRGE_ADMIN_PHONE)) throw new LocalError('Негізгі әкімшінің құқығын алу мүмкін емес.', 403);
          if (target.role === data.role) return targetId;
          const reason = data.role === 'admin' ? 'Әкімші құқығы берілді.' : 'Әкімші құқығы алынды.';
          this.db.prepare('UPDATE users SET role = ? WHERE id = ?').run(data.role, targetId);
          this.notice(targetId, reason, '/profile');
          this.audit(userId, data.role === 'admin' ? 'grantAdmin' : 'revokeAdmin', targetId, reason);
          return targetId;
        }
        case 'submitReview': {
          const targetUserId = identifier(data.targetUserId);
          if (targetUserId === userId) throw new LocalError('Өз профиліңізге пікір жаза алмайсыз.');
          const target = this.requireUser(targetUserId);
          if (target.deleted) throw new LocalError('Бұл аккаунт жойылған.', 404);
          if (data.kind !== 'positive' && data.kind !== 'neutral' && data.kind !== 'negative') {
            throw new LocalError('Отклик түрін таңдаңыз.');
          }
          if (typeof data.rating !== 'number' || !Number.isSafeInteger(data.rating) || data.rating < 1 || data.rating > 5) {
            throw new LocalError('Баға 1-ден 5-ке дейінгі бүтін сан болуы керек.');
          }
          const body = string(data.body, 'Пікір мәтіні', 3, 1000);
          const prediction = classifyReviewSentiment(body);
          const timestamp = now();
          const existing = this.db.prepare('SELECT id FROM user_reviews WHERE author_id = ? AND target_user_id = ?').get(userId, targetUserId) as Row | undefined;
          const reviewId = existing ? String(existing.id) : randomUUID();
          this.db.prepare(`INSERT INTO user_reviews(id,target_user_id,author_id,kind,rating,body,ml_sentiment,ml_score,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(author_id,target_user_id) DO UPDATE SET
              kind=excluded.kind, rating=excluded.rating, body=excluded.body,
              ml_sentiment=excluded.ml_sentiment, ml_score=excluded.ml_score, updated_at=excluded.updated_at`)
            .run(reviewId, targetUserId, userId, data.kind, data.rating, body, prediction.label, prediction.score, timestamp, timestamp);
          if (!target.is_demo) {
            this.notice(targetUserId, `${actor.name} профиліңізге пікір қалдырды (${data.rating}/5).`, '/profile');
          }
          recordActivity(this.db, userId, 'action', 'submitReview');
          return reviewId;
        }
        case 'deleteReview': {
          const targetUserId = identifier(data.targetUserId);
          const deleted = this.db.prepare('DELETE FROM user_reviews WHERE author_id = ? AND target_user_id = ?').run(userId, targetUserId);
          if (deleted.changes) recordActivity(this.db, userId, 'action', 'deleteReview');
          break;
        }
        case 'readConversation': {
          const conversationId = identifier(data.id);
          this.requireConversation(conversationId, userId);
          this.db.prepare('UPDATE message_receipts SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND message_id IN (SELECT id FROM messages WHERE conversation_id = ?)').run(now(), userId, conversationId);
          this.db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND href = ?').run(userId, `/chats?conversation=${encodeURIComponent(conversationId)}`);
          break;
        }
        case 'readNotifications':
          if (Object.keys(data).length) throw new LocalError('Артық деректер берілген.');
          this.db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
          break;
        default: throw new LocalError('Бұл әрекетке қолдау көрсетілмейді.');
      }
      return undefined;
    });
    return { snapshot: this.snapshot(userId), ...(id ? { id } : {}) };
  }
}

export function getLocalStore(): LocalStore {
  const globalStore = globalThis as typeof globalThis & { birgeLocalStore?: LocalStore };
  const current = globalStore.birgeLocalStore as unknown;
  if (current instanceof LocalStore) return current;
  try { (current as { close?: () => void } | undefined)?.close?.(); } catch {}
  const created = new LocalStore(process.env.BIRGE_DB_PATH || join(process.cwd(), 'private', 'birge.sqlite'));
  globalStore.birgeLocalStore = created;
  return created;
}
