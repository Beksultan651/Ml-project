import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { classifyReport } from '../ml/report-triage.ts';
import { assessAccountRisk } from '../ml/account-risk-forest.ts';
import type { ReportTriage } from '../types.ts';

type Complaint = {
  id: string; target_type: string; target_id: string; target_label: string;
  target_user_id: string; reporter_id: string; reason: string; details: string;
};
type Notify = (userId: string, text: string, href: string) => void;
type AccountReview = { score: number; summary: string };
const agentId = 'birge-ai-agent';
const reasonTopics = new Map<string, ReportTriage['topic']>([
  ['Спам немесе жарнама', 'spam'], ['Алаяқтық', 'fraud'],
]);
const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');

function auditAgent(db: DatabaseSync, action: string, targetId: string, reason: string) {
  db.prepare('INSERT INTO moderation_events (id,actor_id,action,target_id,reason,created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), agentId, action, targetId, reason, new Date().toISOString());
}

function inspectAccount(db: DatabaseSync, userId: string, currentReportId?: string, currentTopic?: ReportTriage['topic']): AccountReview {
  const profile = db.prepare('SELECT created_at FROM users WHERE id=?').get(userId) as { created_at: string } | undefined;
  if (!profile) return { score: 0, summary: 'Профиль табылмады' };
  const listings = Number((db.prepare('SELECT count(*) AS count FROM listings WHERE owner_id=?').get(userId) as { count: number }).count);
  // Count only moderator-confirmed reports or ML-verified non-duplicate/non-vague open reports,
  // so mass fake/empty/copy-paste complaints cannot inflate an innocent user's risk score.
  let reports = Number((db.prepare(`SELECT count(*) AS count FROM reports r
    LEFT JOIN report_triage a ON a.report_id=r.id
    WHERE r.target_user_id=? AND r.id<>?
      AND (r.status='resolved' OR (r.status='open' AND a.model_topic IN ('threat','fraud','spam','abuse') AND a.action NOT IN ('duplicate','needs_details')))`)
    .get(userId, currentReportId ?? '') as { count: number }).count);
  if (currentTopic && currentTopic !== 'other') reports += 1;
  const priorActions = Number((db.prepare(`SELECT count(*) AS count FROM moderation_events
    WHERE action IN ('agentBlockUser','agentHideListing') AND (target_id=? OR target_id IN (SELECT id FROM listings WHERE owner_id=?))`).get(userId, userId) as { count: number }).count);
  const sharedSignup = Number((db.prepare(`SELECT count(*) AS count FROM signup_accounts source
    JOIN signup_accounts target ON target.ip_tag=source.ip_tag WHERE target.user_id=?`).get(userId) as { count: number }).count);
  const ageDays = Math.max(0, Math.floor((Date.now() - Date.parse(profile.created_at)) / 86_400_000));
  const signals: string[] = [`${listings} жарияланым`, `${reports} расталған шағым`];
  if (ageDays < 7) signals.push('жаңа профиль');
  if (reports >= 3) signals.push('қайталанған шағымдар');
  if (priorActions) signals.push('бұрынғы агент әрекеті');
  if (sharedSignup >= 3) signals.push('бір тіркелу желісінде бірнеше аккаунт');
  const risk = assessAccountRisk({ accountAgeDays: ageDays, listingCount: listings, reportCount: reports, priorAgentActions: priorActions, sharedSignupCount: sharedSignup });
  return { score: risk.score, summary: signals.join(' · ') };
}

function decide(db: DatabaseSync, row: Complaint, topic: ReportTriage['topic'], review: AccountReview, notify: Notify): NonNullable<ReportTriage['agentDecision']> {
  if (topic === 'threat') {
    // Threat reports must remain reviewable. Automatic account blocking is reserved
    // for a later explicit policy to avoid suppressing a disputed allegation.
    return 'none';
  }
  if (row.target_type !== 'listing' || (topic !== 'fraud' && topic !== 'spam') || review.score + 2 < 3) return 'none';
  const listing = db.prepare('SELECT moderation,title FROM listings WHERE id=?').get(row.target_id) as { moderation: string; title: string } | undefined;
  if (!listing || listing.moderation !== 'visible') return 'none';
  const reason = topic === 'fraud' ? `Birge AI: алаяқтық туралы шағым бойынша уақытша жасырылды. Тексеру: ${review.summary}.` : `Birge AI: спам туралы шағым бойынша уақытша жасырылды. Тексеру: ${review.summary}.`;
  db.prepare("UPDATE listings SET moderation='removed',moderation_reason=?,updated_at=? WHERE id=?").run(reason, new Date().toISOString(), row.target_id);
  notify(row.target_user_id, `«${listing.title}» жарияланымы Birge AI арқылы уақытша жасырылды.`, '/profile');
  auditAgent(db, 'agentHideListing', row.target_id, reason);
  return 'hidden';
}

/** Run in the same SQLite transaction as the report or its clarification. */
export function triageReport(db: DatabaseSync, id: string, notify: Notify, clarification = '', backlog = false) {
  const row = db.prepare('SELECT * FROM reports WHERE id=? AND status=\'open\'').get(id) as Complaint | undefined;
  if (!row) return;
  const initial = classifyReport(row.details);
  const extra = clarification ? classifyReport(clarification) : undefined;
  const topics = [initial, extra].filter(result => result?.confident).map(result => result!.topic);
  const modelTopic = topics.includes('threat') ? 'threat' : topics.includes('fraud') ? 'fraud'
    : topics.at(-1) ?? 'other';
  const topic = modelTopic === 'other' ? reasonTopics.get(row.reason) ?? 'other' : modelTopic;
  // The combined menu reason covers both abuse and threats. An ambiguous report
  // still gets prompt human attention without labelling the allegation a threat.
  const urgent = topic === 'threat' || topic === 'fraud' || row.reason === 'Алаяқтық'
    || (row.reason === 'Қорлау немесе қоқан-лоқы' && topic !== 'abuse');
  const vague = !clarification && topic === 'other' && (row.details.match(/\p{L}+/gu) ?? []).length < 5;
  let action: ReportTriage['action'] = urgent ? 'escalated' : vague ? 'needs_details' : 'queued';
  let relatedId: string | null = null;
  const text = normalize(row.details);
  if (action === 'queued' && !clarification && text.length >= 16) {
    const previous = db.prepare(`SELECT r.id,r.details FROM reports r JOIN report_triage a ON a.report_id=r.id
      WHERE r.target_type=? AND r.target_id=? AND r.reason=? AND r.status='open'
      AND a.action='queued' AND r.id<>? ORDER BY r.created_at,r.rowid`).all(row.target_type, row.target_id, row.reason, id);
    const original = previous.find(r => normalize(String(r.details)) === text);
    if (original) { action = 'duplicate'; relatedId = String(original.id); }
  }
  const review = inspectAccount(db, row.target_user_id, id, action === 'duplicate' || action === 'needs_details' ? 'other' : modelTopic);
  const prior = db.prepare('SELECT agent_decision FROM report_triage WHERE report_id=?').get(id) as { agent_decision?: string } | undefined;
  const agentDecision: NonNullable<ReportTriage['agentDecision']> = prior?.agent_decision && prior.agent_decision !== 'none'
    ? prior.agent_decision as NonNullable<ReportTriage['agentDecision']> : decide(db, row, modelTopic, review, notify);
  db.prepare(`INSERT INTO report_triage(report_id,topic,priority,action,related_id,clarification,model_topic,agent_decision,context_score,context_summary) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(report_id) DO UPDATE SET topic=excluded.topic,priority=excluded.priority,action=excluded.action,
    related_id=excluded.related_id,clarification=excluded.clarification,model_topic=excluded.model_topic,agent_decision=excluded.agent_decision,
    context_score=excluded.context_score,context_summary=excluded.context_summary`)
    .run(id, topic, urgent ? 'urgent' : 'normal', action, relatedId, clarification, modelTopic, agentDecision, review.score, review.summary);
  if (action === 'needs_details') {
    notify(row.reporter_id, `«${row.target_label}» туралы шағымға қосымша мәлімет керек.`, '/profile?reports=1#report-' + id);
  }
  if (action === 'duplicate' || (backlog && !urgent)) return;
  const textForAdmin = urgent ? `Шұғыл шағым: ${row.target_label}`
    : clarification ? `Шағымға мәлімет қосылды: ${row.target_label}` : `Жаңа шағым: ${row.target_label}. Себебі: ${row.reason}`;
  for (const admin of db.prepare("SELECT id FROM users WHERE role='admin' AND blocked=0 AND deleted=0").all()) {
    notify(String(admin.id), textForAdmin, '/admin/reports?target=' + id);
  }
}
