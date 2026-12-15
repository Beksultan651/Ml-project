import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { LocalError } from './validation.ts';

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }

export function password(value: unknown): string {
  if (typeof value !== 'string' || value.length < 6 || value.length > 128) {
    throw new LocalError('Құпиясөз 6–128 таңбадан тұруы керек.');
  }
  return value;
}

export function passwordHash(value: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt1:${salt}:${scryptSync(value, salt, 64, SCRYPT).toString('hex')}`;
}

export function checkPassword(value: unknown, stored?: string): boolean {
  const match = /^scrypt1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(stored || '');
  const candidate = typeof value === 'string' && value.length <= 128 ? value : '';
  const derived = scryptSync(candidate, match?.[1] || '00000000000000000000000000000000', 64, SCRYPT);
  return timingSafeEqual(derived, match ? Buffer.from(match[2], 'hex') : Buffer.alloc(64)) && !!match && typeof value === 'string' && value.length <= 128;
}
