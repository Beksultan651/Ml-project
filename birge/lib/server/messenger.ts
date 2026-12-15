import { randomBytes } from 'node:crypto';
import { LocalError, normalizePhone } from './validation.ts';

type Channel = 'telegram' | 'whatsapp';
type Fields = Record<string, unknown>;
type Pending = {
  channel: Channel; origin: string; phone: string; address: string; remoteId: string;
  expiresAt: number; mistakes: number; verifying: boolean;
};
type SendAttempt = { channel: Channel; phone: string; address: string; at: number };
type Health = { ready: boolean; bot?: string };
type GatewayState = {
  challenges: Map<string, Pending>; attempts: SendAttempt[];
  health: Map<string, { expiresAt: number; value: Promise<Health> }>;
};

const service = globalThis as typeof globalThis & { birgeMessenger?: GatewayState };
const state = service.birgeMessenger ??= { challenges: new Map(), attempts: [], health: new Map() };
const minute = 60000, hour = 60 * minute;
const defaults = { telegram: 'https://birge-api.birge-app.workers.dev', whatsapp: 'http://127.0.0.1:8787' };
const expired = () => new LocalError('Кодтың уақыты аяқталды. Жаңа код сұраңыз.');
const unavailable = (channel: Channel) => new LocalError(
  channel === 'whatsapp' ? 'WhatsApp коды әзірге қолжетімсіз. Telegram арқылы кіріп көріңіз.' : 'Telegram боты әзірге қолжетімсіз. Кейінірек қайталаңыз.', 503);
const asFields = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};

function gateway(channel: Channel): string {
  const configured = (channel === 'telegram' ? process.env.BIRGE_TELEGRAM_ORIGIN : process.env.BIRGE_WHATSAPP_ORIGIN) || defaults[channel];
  let url: URL;
  try { url = new URL(configured); } catch { throw unavailable(channel); }
  const local = ['localhost', '[::1]', '127.0.0.1'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) throw unavailable(channel);
  return url.origin;
}

class GatewayError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) { super('Messenger gateway error'); this.code = code; this.status = status; }
}

async function call(origin: string, path: string, timeout: number, payload?: Fields, token?: string): Promise<Fields> {
  const response = await fetch(origin + path, {
    method: payload ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeout),
    headers: { ...payload && { 'Content-Type': 'application/json' }, ...token && { Authorization: 'Bearer ' + token } },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = asFields(await response.json().catch(() => ({})));
  if (!response.ok) throw new GatewayError(String(data.error), response.status);
  return data;
}

function health(channel: Channel, origin: string): Promise<Health> {
  const key = channel + ':' + origin;
  const cached = state.health.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = call(origin, '/health', 4500).then(info => {
    if (info.service !== 'birge-whatsapp-auth' || info.ready !== true) return { ready: false };
    if (channel === 'telegram') {
      const tg = asFields(info.telegram), bot = tg.botUsername;
      return Array.isArray(info.authMethods) && info.authMethods.includes('telegram') && tg.enabled === true && tg.ready === true
        && tg.channel === 'telegram' && typeof bot === 'string' && /^[a-z0-9_]{2,29}bot$/i.test(bot)
        ? { ready: true, bot } : { ready: false };
    }
    // The standalone laptop sender predates authMethods. Its ready flag describes the paired account.
    if (!('authMethods' in info)) return { ready: true };
    const wa = asFields(info.otp);
    return { ready: Array.isArray(info.authMethods) && info.authMethods.includes('phone') && wa.channel === 'whatsapp' && wa.enabled === true && wa.ready === true };
  }).catch(() => ({ ready: false }));
  state.health.set(key, { expiresAt: Date.now() + 10000, value });
  return value;
}

export async function messengerChannels() {
  async function ready(channel: Channel) { try { return (await health(channel, gateway(channel))).ready; } catch { return false; } }
  const [telegram, whatsapp] = await Promise.all([ready('telegram'), ready('whatsapp')]);
  return { telegram, whatsapp };
}

function reserve(channel: Channel, phone: string, address: string) {
  const now = Date.now();
  state.attempts = state.attempts.filter(a => a.at > now - hour);
  for (const [key, entry] of state.challenges) if (entry.expiresAt <= now) state.challenges.delete(key);
  if (state.attempts.some(a => a.channel === channel && a.phone === phone && a.at > now - minute)) {
    throw new LocalError('Кодты бір минуттан кейін қайта сұраңыз.', 429);
  }
  if (state.attempts.length >= 300 || state.attempts.filter(a => a.address === address).length >= 15 ||
      state.attempts.filter(a => a.phone === phone).length >= 6) {
    throw new LocalError('Код тым жиі сұралды. Біраз уақыттан кейін қайталаңыз.', 429);
  }
  state.attempts.push({ channel, phone, address, at: now });
}

function gatewayFailure(channel: Channel, error: unknown): LocalError {
  if (error instanceof GatewayError) {
    if (error.status === 429) return new LocalError('Код тым жиі сұралды. Кейінірек қайталаңыз.', 429);
    if (error.code === 'DELIVERY_PENDING') return new LocalError('Telegram ботын ашып, өз контактіңізді бөлісіңіз.');
    if (error.code === 'INVALID_CODE') return new LocalError('Алты таңбалы код қате.');
    if (['CODE_EXPIRED', 'TOO_MANY_ATTEMPTS', 'CHALLENGE_EXPIRED'].includes(error.code)) return expired();
  }
  return unavailable(channel);
}

export async function requestMessengerCode(channel: Channel, input: string, address: string) {
  if (channel !== 'telegram' && channel !== 'whatsapp') throw new LocalError('Код жіберу арнасын таңдаңыз.');
  const origin = gateway(channel), phone = normalizePhone(input);
  const status = await health(channel, origin);
  if (!status.ready) throw unavailable(channel);
  reserve(channel, phone, address);
  const path = channel === 'telegram' ? '/auth/telegram/send' : '/auth/send';
  let data: Fields;
  try { data = await call(origin, path, channel === 'whatsapp' ? 45000 : 10000, { phone, language: 'kk', ...(channel === 'whatsapp' && { name: 'Birge' }) }); }
  catch (error) { throw gatewayFailure(channel, error); }
  const now = Date.now(), { challengeId: remoteId, expiresAt, resendAfter } = data;
  if (typeof remoteId !== 'string' || !/^[a-zA-Z0-9_-]{12,100}$/.test(remoteId) ||
      typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > now + 10 * minute ||
      typeof resendAfter !== 'number' || !Number.isInteger(resendAfter) || resendAfter < 60 || resendAfter > 3600) throw unavailable(channel);
  let botUrl: string | undefined;
  if (channel === 'telegram') {
    const prefix = 'https://t.me/' + status.bot + '?start=t_';
    if (data.channel !== 'telegram' || data.delivery !== 'pending' || typeof data.botUrl !== 'string' ||
        !data.botUrl.startsWith(prefix) || !/^[A-Za-z0-9_-]{43}$/.test(data.botUrl.slice(prefix.length))) throw unavailable(channel);
    botUrl = data.botUrl;
  }
  const challengeId = randomBytes(32).toString('base64url');
  state.challenges.set(challengeId, { channel, origin, address, phone, remoteId, expiresAt, mistakes: 0, verifying: false });
  return { challengeId, expiresAt, resendAfter, ...(botUrl && { botUrl }) };
}

export async function verifyMessengerCode(challengeId: string, code: string, address: string): Promise<string> {
  const entry = state.challenges.get(challengeId);
  if (!entry || entry.address !== address || entry.expiresAt <= Date.now() || entry.mistakes >= 5) throw expired();
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new LocalError('Алты таңбалы код енгізіңіз.');
  if (entry.verifying) throw new LocalError('Код тексерілуде.', 409);
  entry.verifying = true;
  try {
    let session: Fields;
    try {
      session = await call(entry.origin, entry.channel === 'telegram' ? '/auth/telegram/verify' : '/auth/verify', 10000,
        { challengeId: entry.remoteId, code, device: { name: 'Birge Market', platform: 'web' } });
    } catch (error) {
      if (error instanceof GatewayError && error.code === 'INVALID_CODE') entry.mistakes++;
      throw gatewayFailure(entry.channel, error);
    }
    // Consume before further awaits. Only a verifier response on the original server can attest the number.
    state.challenges.delete(challengeId);
    const token = session.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,150}$/.test(token)) throw unavailable(entry.channel);
    try {
      if (asFields(session.user).phone !== entry.phone || typeof session.expiresAt !== 'number' || !(session.expiresAt > Date.now())) throw unavailable(entry.channel);
      return entry.phone;
    } finally {
      // The laptop issues its own session; never forward the upstream bearer to the browser.
      await call(entry.origin, '/auth/logout', 2500, {}, token).catch(() => {});
    }
  } finally { entry.verifying = false; }
}

