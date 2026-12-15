import { createHmac } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { LocalError } from './validation.ts';

const MAX_ACCOUNTS = 3;

function sourceTag(db: DatabaseSync, address: string): string {
  const family = typeof address === 'string' && isIP(address);
  if (!family) throw new LocalError('Қосылымның IP мекенжайын анықтау мүмкін болмады.', 503);
  const { address: canonical } = new SocketAddress({ address, family: family === 4 ? 'ipv4' : 'ipv6' });
  const normalized = canonical === '::1' ? '127.0.0.1' : canonical.replace(/^::ffff:(?=\d+\.)/, '');
  const { secret } = db.prepare('SELECT secret FROM signup_privacy_key WHERE id=1').get() as { secret: Uint8Array };
  return createHmac('sha256', secret).update(normalized).digest('hex');
}

/** Called inside the same BEGIN IMMEDIATE transaction as the new user and session. */
export function checkSignupSource(db: DatabaseSync, address: string, timestamp: string): string | null {
  const tag = sourceTag(db, address);
  db.prepare(`INSERT INTO signup_sources (ip_tag,last_seen) VALUES (?,?)
    ON CONFLICT(ip_tag) DO UPDATE SET last_seen=excluded.last_seen`).run(tag, timestamp);
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM signup_accounts WHERE ip_tag=?').get(tag) as { count: number };
  if (count < MAX_ACCOUNTS) return tag;
  db.prepare('UPDATE signup_sources SET denied_count=denied_count+1 WHERE ip_tag=?').run(tag);
  return null;
}

export function suspiciousSignups(db: DatabaseSync) {
  const groups = db.prepare(`SELECT s.ip_tag, s.denied_count, s.last_seen, COUNT(*) AS signup_count
    FROM signup_sources s JOIN signup_accounts a ON a.ip_tag=s.ip_tag
    GROUP BY s.ip_tag HAVING COUNT(*) >= ? OR s.denied_count > 0
    ORDER BY s.last_seen DESC, s.ip_tag`).all(MAX_ACCOUNTS);
  const associated = db.prepare(`SELECT u.id,u.name,u.handle FROM signup_accounts a
    JOIN users u ON u.id=a.user_id WHERE a.ip_tag=? ORDER BY u.created_at,u.id`);
  return groups.map(group => ({
    ipTag: String(group.ip_tag).slice(0, 16), signupCount: Number(group.signup_count),
    deniedCount: Number(group.denied_count), lastSeen: String(group.last_seen),
    accounts: associated.all(group.ip_tag).map(user => ({
      id: String(user.id), name: String(user.name), handle: String(user.handle),
    })),
  }));
}
