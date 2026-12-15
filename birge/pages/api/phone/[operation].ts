import type { NextApiRequest, NextApiResponse } from 'next';
import { getLocalStore, LocalError } from '@/lib/data';
import { siteRequest } from '@/lib/server/site-origin';

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } };

function cookie(name: string, value: string, path: string, seconds: number, secure: boolean) {
  return `${name}=${value}; Path=${path}; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export default async function phoneAuth(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const op = req.query.operation;
  try {
    if (op !== 'login' && op !== 'register' && op !== 'change-password') return res.status(404).end();
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).end();
    }
    const site = siteRequest(name => {
      const value = req.headers[name];
      return Array.isArray(value) ? value.join(',') : value;
    }, req.socket.remoteAddress ?? null);
    if (!site) throw new LocalError('Сұрауды Birge сайтынан жіберіңіз.', 403);
    const { origin, ip } = site;
    if (!ip) throw new LocalError('Қосылым мекенжайы анықталмады.', 503);
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new LocalError('JSON пішімі қажет.', 415);
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new LocalError('Сұрау пішімі дұрыс емес.');
    const secure = origin.protocol === 'https:';
    const store = getLocalStore();

    if (op === 'change-password') {
      const session = store.authSession(req.cookies.birge_session);
      if (!session) throw new LocalError('Алдымен аккаунтыңызға кіріңіз.', 401);
      store.changePassword(session.userId, data.currentPassword, data.nextPassword);
      return res.json({ ok: true });
    }

    const session = op === 'register'
      ? store.registerWithPassword(data.phone, data.password, ip, data.name)
      : store.loginWithPassword(data.phone, data.password, ip);

    res.setHeader('Set-Cookie', [
      cookie('birge_session', session.token, '/', 30 * 86400, secure),
      cookie('birge_challenge', '', '/api/phone', 0, secure),
    ]);
    return res.json({ ok: true });
  } catch (error) {
    if (error instanceof LocalError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: 'Серверге қосылу мүмкін болмады. Кейін қайталап көріңіз.' });
  }
}
