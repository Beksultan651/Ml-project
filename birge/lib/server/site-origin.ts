import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';

function localOrigin(value: string | null | undefined, host: string | undefined | null): URL | null {
  if (!value || !host) return null;
  try {
    const origin = new URL(value);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== value || origin.host !== host) return null;
    const address = origin.hostname.replace(/^\[|\]$/g, '');
    const local = ['localhost', '127.0.0.1', '::1'].includes(address)
      || Object.values(networkInterfaces()).flat().some(nic => nic?.address === address);
    return local ? origin : null;
  } catch { return null; }
}

type Header = (name: string) => string | null | undefined;

// Pages API exposes the socket. Server Actions only expose headers.
export function siteRequest(header: Header, peer?: string | null) {
  const value = header('origin');
  const supplied = header('x-birge-ingress-secret');
  const clientIp = header('x-birge-client-ip');
  if (supplied == null && clientIp == null) {
    const origin = localOrigin(value, header('host'));
    return origin ? { origin, ip: peer } : null;
  }

  if (peer !== undefined && peer !== '127.0.0.1' && peer !== '::1' && peer !== '::ffff:127.0.0.1') return null;
  const expected = process.env.BIRGE_INGRESS_SECRET;
  if (!expected || Buffer.byteLength(expected) < 32 || !supplied) return null;
  const key = Buffer.from(supplied);
  if (key.length !== Buffer.byteLength(expected) || !timingSafeEqual(key, Buffer.from(expected))) return null;
  if (!value || value !== process.env.BIRGE_PUBLIC_ORIGIN || !clientIp || !isIP(clientIp)) return null;
  try {
    const origin = new URL(value);
    if (origin.protocol !== 'https:' || origin.origin !== value || header('x-forwarded-host') !== origin.host) return null;
    return { origin, ip: clientIp };
  } catch { return null; }
}
