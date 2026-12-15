// Run after npm run build. All numbers, messenger responses, and the DB belong to this test.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmdirSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { LocalStore } from '../lib/data.ts';

const primary = '+77000000001';
const root = fileURLToPath(new URL('..', import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), 'birge-http-smoke-'));
const filename = join(sandbox, 'test.sqlite');
const host = '127.0.0.1';
const code = '384729';
const pending = new Map();
const token = () => randomBytes(32).toString('base64url');
const gateway = createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const input = text ? JSON.parse(text) : {};
  let result;
  if (req.url === '/health') result = {
    service: 'birge-whatsapp-auth', ready: true, authMethods: ['telegram', 'phone'],
    telegram: { channel: 'telegram', enabled: true, ready: true, botUsername: 'qa_test_bot' },
    otp: { channel: 'whatsapp', enabled: true, ready: true },
  };
  else if (['/auth/send', '/auth/telegram/send'].includes(req.url)) {
    const challengeId = token();
    pending.set(challengeId, input.phone);
    result = { challengeId, expiresAt: Date.now() + 180000, resendAfter: 60, channel: 'telegram',
      delivery: 'pending', botUrl: 'https://t.me/qa_test_bot?start=t_' + token() };
  } else if (['/auth/verify', '/auth/telegram/verify'].includes(req.url)) {
    if (input.code !== code || !pending.has(input.challengeId)) {
      res.statusCode = 400;
      result = { error: 'INVALID_CODE' };
    } else {
      result = { token: token(), user: { phone: pending.get(input.challengeId) }, expiresAt: Date.now() + 60000 };
      pending.delete(input.challengeId);
    }
  } else if (req.url === '/auth/logout') result = { ok: true };
  else { res.statusCode = 404; result = {}; }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(result));
});

async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
const gatewayOrigin = 'http://127.0.0.1:' + await listen(gateway);
const reservation = createServer();
const port = await listen(reservation);
await new Promise(resolve => reservation.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const next = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'start', '-H', host, '-p', String(port)], {
  cwd: root, windowsHide: true, stdio: 'ignore',
  env: { ...process.env, BIRGE_DB_PATH: filename, BIRGE_ADMIN_PHONE: primary,
    BIRGE_TELEGRAM_ORIGIN: gatewayOrigin, BIRGE_WHATSAPP_ORIGIN: gatewayOrigin },
});
function call(operation, data, localAddress, cookie = '', forwarded = '203.0.113.1') {
  return new Promise((resolve, reject) => {
    const req = request({
      host, port, localAddress, method: data ? 'POST' : 'GET', path: '/api/phone/' + operation,
      headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': forwarded },
    }, async res => {
      let text = '';
      for await (const part of res) text += part;
      try { resolve({ status: res.statusCode, cookies: res.headers['set-cookie'] || [], data: JSON.parse(text) }); }
      catch { reject(new Error('Unexpected non-JSON response, HTTP ' + res.statusCode)); }
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('HTTP timeout')));
    req.end(data ? JSON.stringify(data) : undefined);
  });
}
const signup = async (phone, channel, localAddress, forwarded, checkProof = false) => {
  const start = await call('request', { channel, phone }, localAddress, '', forwarded);
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const cookie = start.cookies[0].split(';')[0];
  assert.match(start.cookies[0], /HttpOnly/);
  if (channel === 'telegram') assert.ok(start.data.telegramUrl.startsWith('https://t.me/qa_test_bot'));
  const proof = { challengeId: start.data.challengeId, code };
  if (checkProof) {
    assert.equal((await call('verify', proof, localAddress)).status, 401, 'same-socket possession of the browser cookie is required');
    const other = await call('verify', proof, '127.0.0.3', cookie, forwarded);
    assert.notEqual(other.status, 200, 'the socket peer is bound to the challenge');
    const wrong = await call('verify', { ...proof, code: '000000' }, localAddress, cookie, forwarded);
    assert.notEqual(wrong.status, 200, 'wrong code is refused');
  }
  const result = await call('verify', proof, localAddress, cookie, forwarded);
  if (checkProof && result.status === 200) assert.notEqual((await call('verify', proof, localAddress, cookie, forwarded)).status, 200);
  return result;
};

try {
  let channels;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (next.exitCode !== null) throw new Error('next start failed. Run npm run build before this check.');
    try { channels = await call('channels', null, host); break; }
    catch { await pause(150); }
  }
  assert.deepEqual(channels?.data, { telegram: true, whatsapp: true });
  const admin = await signup(primary, 'telegram', host, '203.0.113.1', true);
  assert.equal(admin.status, 200);
  assert.ok(admin.cookies.some(item => item.startsWith('birge_session=') && item.includes('HttpOnly') && item.includes('SameSite=Lax')));
  const tokenCookie = admin.cookies.find(item => item.startsWith('birge_session=')).split(';')[0].split('=')[1];
  for (const [index, channel] of ['whatsapp', 'telegram'].entries()) {
    const nextAccount = await signup('+7700000000' + (index + 2), channel, host, '203.0.113.' + (index + 2));
    assert.equal(nextAccount.status, 200);
  }
  const fourth = await signup('+77000000004', 'whatsapp', host, '203.0.113.99');
  assert.equal(fourth.status, 429, 'a fourth account must be rejected despite new forwarded headers');
  assert.ok(!fourth.cookies.some(s => s.startsWith('birge_session=')));
  const independent = await signup('+77000000005', 'whatsapp', '127.0.0.2', '203.0.113.99');
  assert.equal(independent.status, 200, 'distinct socket peers have separate signup quotas');
  const returning = await signup(primary, 'whatsapp', host, '203.0.113.99');
  assert.equal(returning.status, 200, 'returning account can log in at the limit');
  const store = new LocalStore(filename);
  try {
    const session = store.authSession(tokenCookie);
    assert.ok(session?.authenticated);
    const snapshot = store.snapshot(session.userId);
    assert.equal(snapshot.profile.role, 'admin');
    const flags = snapshot.moderation.suspicious;
    assert.equal(flags.length, 1);
    assert.equal(flags[0].signupCount, 3);
    assert.equal(flags[0].deniedCount, 1);
  } finally { store.close(); }
  console.log('HTTP smoke passed: both messenger flows, cookie proof, real socket peer, IP quota, admin, replay and returning login.');
} finally {
  if (next.exitCode === null && next.signalCode === null) {
    const stopped = once(next, 'exit');
    next.kill();
    await stopped;
  }
  await new Promise(resolve => gateway.close(resolve));
  for (const suffix of ['', '-wal', '-shm']) rmSync(filename + suffix, { force: true });
  rmdirSync(sandbox);
}
