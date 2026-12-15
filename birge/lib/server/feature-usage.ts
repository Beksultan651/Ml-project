import type { DatabaseSync } from 'node:sqlite';
import { featureIds, isFeedbackReason, type FeatureId, type FeedbackReason, type FeatureUsage, type UsageReport } from '../feature-usage.ts';

const pages = new Map<string, FeatureId>([
  ['/board', 'board'], ['/create', 'publish'], ['/create/task', 'publish'],
  ['/chats', 'chats'], ['/people', 'people'], ['/profile', 'profile'],
]);
const actions = new Map<string, FeatureId>([
  ['saveFavorite', 'board'], ['createListing', 'publish'],
  ['message', 'chats'], ['conversation', 'chats'],
  ['follow', 'people'], ['profile', 'profile'],
]);
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty', dateStyle: 'short' });
const includedUser = 'u.deleted=0';

export function usageDay(at: Date): string {
  return calendar.format(at);
}

export function firstDay(day: string, length: number): string {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - length + 1);
  return date.toISOString().slice(0, 10);
}

function pruneUsage(db: DatabaseSync, today: string) {
  const cutoff = firstDay(today, 30);
  db.prepare('DELETE FROM feature_usage_days WHERE day<?').run(cutoff);
  db.prepare('DELETE FROM feature_feedback WHERE day<?').run(cutoff);
}

export function recordFeatureActivity(db: DatabaseSync, userId: string, kind: 'page' | 'action', code: string, at: Date) {
  const day = usageDay(at);
  const feature = (kind === 'page' ? pages : actions).get(code);
  pruneUsage(db, day);
  // The empty key counts active people even if they only visited home or signed in.
  db.prepare(`INSERT INTO feature_usage_days(day,user_id,feature,visits,actions)
    SELECT ?,u.id,?,?,? FROM users u WHERE u.id=? AND ${includedUser}
    ON CONFLICT(day,user_id,feature) DO UPDATE SET
      visits=visits+excluded.visits, actions=actions+excluded.actions`)
    .run(day, feature ?? '', Number(Boolean(feature) && kind === 'page'), Number(Boolean(feature) && kind === 'action'), userId);
}

export function recordFeatureFeedback(db: DatabaseSync, userId: string, feature: FeatureId, reason: FeedbackReason) {
  const at = new Date();
  recordFeatureActivity(db, userId, 'action', 'feedback', at);
  db.prepare(`INSERT INTO feature_feedback(user_id,feature,reason,day) VALUES (?,?,?,?)
    ON CONFLICT(user_id,feature) DO UPDATE SET reason=excluded.reason, day=excluded.day
    WHERE feature_feedback.reason<>excluded.reason OR feature_feedback.day<>excluded.day`)
    .run(userId, feature, reason, usageDay(at));
}

export function featureUsageReport(db: DatabaseSync, days: 7 | 30, at = new Date()): UsageReport {
  const toDay = usageDay(at);
  const fromDay = firstDay(toDay, days);
  pruneUsage(db, toDay);
  const active = db.prepare(`SELECT COUNT(DISTINCT d.user_id) AS n FROM feature_usage_days d
    JOIN users u ON u.id=d.user_id WHERE ${includedUser} AND d.day BETWEEN ? AND ?`).get(fromDay,toDay)!;
  const total = db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${includedUser}`).get()!;
  const counts = db.prepare(`WITH per_user AS (
    SELECT d.feature,d.user_id,SUM(d.visits) AS visits,SUM(d.actions) AS actions,COUNT(*) AS active_days
    FROM feature_usage_days d JOIN users u ON u.id=d.user_id
    WHERE d.day BETWEEN ? AND ? AND d.feature<>'' AND ${includedUser} GROUP BY d.feature,d.user_id
  ) SELECT feature,COUNT(*) AS users,SUM(visits>0) AS visitors,SUM(actions>0) AS actors,
    SUM(visits>0 AND actions>0) AS visitors_with_action,SUM(active_days>=2) AS repeat_users,
    SUM(visits) AS visits,SUM(actions) AS actions FROM per_user GROUP BY feature`).all(fromDay, toDay);
  const answers = db.prepare(`SELECT f.feature,f.reason,COUNT(*) AS n FROM feature_feedback f
    JOIN users u ON u.id=f.user_id WHERE f.day BETWEEN ? AND ? AND ${includedUser}
    GROUP BY f.feature,f.reason`).all(fromDay, toDay);
  const features = featureIds.map((id): FeatureUsage => {
    const row = counts.find(r => r.feature === id);
    const reasons = { helpful: 0, 'not-needed': 0, 'hard-to-find': 0, unclear: 0, technical: 0 };
    for (const answer of answers) {
      if (answer.feature === id && isFeedbackReason(answer.reason)) reasons[answer.reason] = Number(answer.n);
    }
    return { id, users: Number(row?.users ?? 0), visitors: Number(row?.visitors ?? 0),
      actors: Number(row?.actors ?? 0), visitorsWithAction: Number(row?.visitors_with_action ?? 0),
      repeatUsers: Number(row?.repeat_users ?? 0), visits: Number(row?.visits ?? 0), actions: Number(row?.actions ?? 0), reasons };
  });
  const meta = db.prepare('SELECT started_at FROM usage_tracking WHERE id=1').get()!;
  return { days, trackingStartedAt: String(meta.started_at), fromDay, toDay,
    activeUsers: Number(active.n), totalUsers: Number(total.n), features };
}

export function syncFeatureUsageFromActivity(db: DatabaseSync, at = new Date()): void {
  db.prepare('DELETE FROM feature_usage_days WHERE user_id IN (SELECT id FROM users WHERE deleted=1)').run();
  const meta = db.prepare('SELECT started_at FROM usage_tracking WHERE id=1').get() as { started_at?: string } | undefined;
  if (!meta?.started_at) return;
  const today = usageDay(at);
  const cutoff = firstDay(today, 30);
  const rows = db.prepare(`SELECT a.user_id, a.kind, a.code, a.at
    FROM account_activity a JOIN users u ON u.id=a.user_id
    WHERE ${includedUser} AND a.at >= ?`).all(meta.started_at) as { user_id: string; kind: string; code: string; at: string }[];
  const buckets = new Map<string, { day: string; userId: string; feature: string; visits: number; actions: number }>();
  for (const row of rows) {
    const day = usageDay(new Date(row.at));
    if (day < cutoff) continue;
    const feature = (row.kind === 'page' ? pages : actions).get(row.code) ?? '';
    const key = `${day}\0${row.user_id}\0${feature}`;
    const bucket = buckets.get(key) ?? { day, userId: row.user_id, feature, visits: 0, actions: 0 };
    if (feature && row.kind === 'page') bucket.visits += 1;
    if (feature && row.kind === 'action') bucket.actions += 1;
    buckets.set(key, bucket);
  }
  const upsert = db.prepare(`INSERT INTO feature_usage_days(day,user_id,feature,visits,actions) VALUES(?,?,?,?,?)
    ON CONFLICT(day,user_id,feature) DO UPDATE SET
      visits=MAX(visits, excluded.visits), actions=MAX(actions, excluded.actions)`);
  for (const b of buckets.values()) upsert.run(b.day, b.userId, b.feature, b.visits, b.actions);
  pruneUsage(db, today);
}
