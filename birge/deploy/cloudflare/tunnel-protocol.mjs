export const marketOrigin = 'https://birge-market.birge-app.workers.dev';
export const routePath = '/.well-known/birge-route';
export const readyPath = '/.well-known/birge-ready/';
export const isTunnel = value => typeof value === 'string' && /^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(value);

const encoder = new TextEncoder();
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function sign(secret, scope, value) {
  const bytes = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(scope + '\n' + value));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}

export async function verify(secret, scope, value, signature) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, encoder.encode(scope + '\n' + value));
}
