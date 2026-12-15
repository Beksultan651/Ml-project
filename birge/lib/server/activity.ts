import type { DatabaseSync } from 'node:sqlite';
import { recordFeatureActivity, usageDay } from './feature-usage.ts';

export type ActivityEvent = { kind: 'page' | 'action'; code: string; at: string };
export type ActivityAccount = {
  id: string; handle: string; role: string; openReports: number; needsDetails: number; events: ActivityEvent[];
};
export const accountsPerPage = 20;

export function recordActivity(db: DatabaseSync, userId: string, kind: ActivityEvent['kind'], code: string) {
  const at = new Date();
  if (kind === 'page') {
    const last = db.prepare("SELECT kind,code,at FROM account_activity WHERE user_id=? ORDER BY seq DESC LIMIT 1").get(userId);
    if (last?.kind === 'page' && last.code === code && usageDay(new Date(String(last.at))) === usageDay(at)) {
      // A visit predating this deployment can still be the first one we measure.
      const tracking = db.prepare('SELECT started_at FROM usage_tracking WHERE id=1').get()!;
      if (String(last.at) >= String(tracking.started_at)) return;
    }
  }
  recordFeatureActivity(db, userId, kind, code, at);
  db.prepare('INSERT INTO account_activity(user_id,kind,code,at) VALUES(?,?,?,?)').run(userId, kind, code, at.toISOString());
  // Keep navigation and actions independently so one cannot displace the other.
  db.prepare(`DELETE FROM account_activity WHERE user_id=? AND kind=? AND seq <=
    (SELECT seq FROM account_activity WHERE user_id=? AND kind=? ORDER BY seq DESC LIMIT 1 OFFSET 20)`)
    .run(userId, kind, userId, kind);
}

export function activityAccounts(db: DatabaseSync, role: 'admin' | 'user', page: number): ActivityAccount[] {
  const rows = db.prepare(`SELECT u.id,u.handle,u.role,
    (SELECT a.at FROM account_activity a WHERE a.user_id=u.id ORDER BY a.at DESC,a.seq DESC LIMIT 1) AS latest,
    COUNT(r.id) AS openReports, COUNT(CASE WHEN t.action='needs_details' THEN 1 END) AS needsDetails
    FROM users u LEFT JOIN reports r ON r.reporter_id=u.id AND r.status='open'
    LEFT JOIN report_triage t ON t.report_id=r.id
    WHERE u.role=? AND u.is_demo=0 AND u.deleted=0 GROUP BY u.id
    ORDER BY latest DESC,u.handle,u.id LIMIT ? OFFSET ?`).all(role, accountsPerPage + 1, (page - 1) * accountsPerPage);
  const history = db.prepare('SELECT kind,code,at FROM account_activity WHERE user_id=? ORDER BY at DESC,seq DESC');
  return rows.map(row => ({
    id: String(row.id), handle: String(row.handle), role: String(row.role),
    openReports: Number(row.openReports), needsDetails: Number(row.needsDetails),
    events: history.all(row.id).map(e => ({ kind: e.kind as ActivityEvent['kind'], code: String(e.code), at: String(e.at) })),
  }));
}
