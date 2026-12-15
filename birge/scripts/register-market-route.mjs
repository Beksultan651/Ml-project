import { pathToFileURL } from 'node:url';
import { isTunnel, marketOrigin, routePath, sign } from '../deploy/cloudflare/tunnel-protocol.mjs';

export async function registerMarketRoute(origin, secret) {
  if (!isTunnel(origin) || !secret || Buffer.byteLength(secret) < 32) throw Error('Check the tunnel URL and BIRGE_INGRESS_SECRET.');
  const timestamp = String(Date.now());
  const result = await fetch(marketOrigin + routePath, {
    method: 'PUT', redirect: 'manual', signal: AbortSignal.timeout(16000),
    headers: {
      'user-agent': 'Birge-Market-Connector/1.0',
      'x-birge-tunnel': origin, 'x-birge-time': timestamp,
      'x-birge-signature': await sign(secret, 'route', timestamp + '\n' + origin),
    },
  });
  await result.body?.cancel();
  if (result.status !== 204) {
    throw Object.assign(new Error(`Cloudflare route update returned HTTP ${result.status}`), { status: result.status });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  registerMarketRoute(process.argv[2], process.env.BIRGE_INGRESS_SECRET)
    .then(() => console.log(marketOrigin)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
