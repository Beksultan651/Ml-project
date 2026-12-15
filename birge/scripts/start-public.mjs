import http from 'node:http';
import { isIP } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { marketOrigin, readyPath, sign } from '../deploy/cloudflare/tunnel-protocol.mjs';
import { registerMarketRoute } from './register-market-route.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const appPort = 3054;
const bridge = http.createServer(proxy);
const children = new Set();
const stableOrigin = process.env.BIRGE_STABLE_ORIGIN || '';
const routeKey = process.env.BIRGE_INGRESS_SECRET;
let ingressKey = randomBytes(32).toString('hex');
const privateDir = join(root, 'private');
let tunnelHost = '';
let publicOrigin = '';
let ready = false;
let closing = false;

function finish(code, message) {
  if (closing) return;
  closing = true;
  if (message) console.error(message);
  bridge.close();
  for (const child of children) child.kill();
  process.exitCode = code;
  setTimeout(() => process.exit(code), 400).unref();
}

function start(exe, args, env = process.env) {
  const child = spawn(exe, args, { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  child.on('error', err => finish(1, `Could not start ${exe}: ${err.code || err.message}`));
  child.on('exit', code => finish(code || 1, 'Public site stopped.'));
  return child;
}

function validKey(value) {
  if (typeof value !== 'string' || !ingressKey) return false;
  const a = Buffer.from(value), b = Buffer.from(ingressKey);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function proxy(req, res) {
  const reject = code => { res.writeHead(code, { 'Cache-Control': 'no-store' }); res.end(); };
  if (!publicOrigin || req.headers.host !== tunnelHost) return reject(403);
  if (stableOrigin && req.method === 'GET' && req.url.startsWith(readyPath)) {
    const nonce = req.url.slice(readyPath.length);
    if (!ready || !/^[a-f0-9-]{36}$/.test(nonce)) return reject(503);
    const proof = await sign(routeKey, 'ready', 'https://' + tunnelHost + '\n' + nonce);
    res.writeHead(204, { 'cache-control': 'no-store', 'x-birge-proof': proof });
    return res.end();
  }
  if (stableOrigin && !validKey(req.headers['x-birge-ingress-secret'])) return reject(403);
  const clientIp = stableOrigin ? req.headers['x-birge-client-ip'] : req.headers['cf-connecting-ip'];
  if (typeof clientIp !== 'string' || !isIP(clientIp)) return reject(403);
  const headers = { ...req.headers };
  const hop = String(headers.connection || '').toLowerCase().split(',').map(name => name.trim());
  for (const name of Object.keys(headers)) {
    if (/^(x-birge-|x-forwarded-|cf-|x-middleware-|x-nextjs-|x-invoke-|x-now-route-matches$)/.test(name)
      || ['forwarded', 'x-real-ip', 'connection', 'keep-alive', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'proxy-authorization', 'proxy-connection'].includes(name)
      || hop.includes(name)) delete headers[name];
  }
  headers.host = new URL(publicOrigin).host;
  headers['x-forwarded-host'] = headers.host;
  headers['x-forwarded-proto'] = 'https';
  headers['x-birge-client-ip'] = clientIp;
  headers['x-birge-ingress-secret'] = ingressKey;
  const upstream = http.request({ hostname: '127.0.0.1', port: appPort, path: req.url, method: req.method, headers }, response => {
    const output = { ...response.headers };
    if (!req.url.startsWith('/_next/static/')) output['cache-control'] = 'private, no-store';
    res.writeHead(response.statusCode, output);
    response.on('error', () => res.destroy());
    response.pipe(res);
  });
  upstream.on('error', () => res.headersSent ? res.destroy() : reject(503));
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
}

async function launch() {
  if (stableOrigin && (stableOrigin !== marketOrigin || !routeKey || Buffer.byteLength(routeKey) < 32)) throw Error('Invalid stable origin or missing ingress secret.');
  await access(join(root, '.next', 'BUILD_ID'));
  await mkdir(privateDir, { recursive: true });
  await new Promise((resolve, reject) => { bridge.once('error', reject); bridge.listen(0, '127.0.0.1', resolve); });
  const tunnel = start(process.env.BIRGE_CLOUDFLARED || 'cloudflared', [
    'tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${bridge.address().port}`,
  ]);
  const timer = setTimeout(() => finish(1, 'Cloudflare did not allocate a public URL.'), 90000);
  let tail = '';
  const discover = async chunk => {
    if (tunnelHost) return;
    tail = (tail + chunk.toString()).slice(-12000);
    const url = tail.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s)/i)?.[0];
    if (!url) return;
    clearTimeout(timer);
    tunnelHost = new URL(url).host;
    publicOrigin = stableOrigin || url;
    if (stableOrigin) ingressKey = await sign(routeKey, 'ingress', url);
    const app = start(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'start', '-H', '0.0.0.0', '-p', String(appPort)], {
      ...process.env, BIRGE_PUBLIC_ORIGIN: publicOrigin, BIRGE_INGRESS_SECRET: ingressKey,
    });
    app.stdout.pipe(process.stdout);
    app.stderr.pipe(process.stderr);
    for (let attempt = 0; attempt < 30 && !ready; attempt++) {
      const page = await fetch(`http://127.0.0.1:${appPort}/icon.svg`, { signal: AbortSignal.timeout(2000) }).catch(() => null);
      ready = page?.status === 200;
      await page?.body?.cancel();
      if (!ready) await delay(500);
    }
    if (!ready) throw Error('The local Next.js server did not start.');
    if (stableOrigin) {
      let retryMs = 3000;
      for (;;) {
        try {
          await registerMarketRoute(url, routeKey);
          break;
        } catch (error) {
          const status = error.status;
          if (status && status < 500 && status !== 408 && status !== 429) throw error;
          // Keep the app and its quick tunnel alive while public DNS propagates.
          console.warn(`Waiting for the public route. Retrying in ${retryMs / 1000}s.`);
          await delay(retryMs);
          retryMs = Math.min(retryMs * 2, 30000);
        }
      }
    }
    await writeFile(join(privateDir, 'market-public.json'), JSON.stringify({ publicOrigin, tunnelOrigin: url, pid: process.pid }) + '\n');
    console.log(`Birge: ${publicOrigin}`);
  };
  const onOutput = chunk => discover(chunk).catch(error => finish(1, error.message));
  tunnel.stderr.on('data', onOutput);
  tunnel.stdout.on('data', onOutput);
}

process.on('SIGINT', () => finish(0));
process.on('SIGTERM', () => finish(0));
launch().catch(error => finish(1, error.message));
