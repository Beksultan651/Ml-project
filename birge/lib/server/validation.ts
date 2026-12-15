import type { Category, ListingInput } from '../types.ts';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const CATEGORIES = new Set<Category>(['swap', 'help', 'study', 'aid', 'task']);

export class LocalError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new LocalError('Деректер пішімі дұрыс емес.');
  return value as Record<string, unknown>;
}

export function string(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string') throw new LocalError(`${label}: мәтін енгізіңіз.`);
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) throw new LocalError(`${label}: ұзындығы ${min}–${max} таңба болуы керек.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(cleaned)) throw new LocalError(`${label}: жарамсыз таңбалар бар.`);
  return cleaned;
}

export function identifier(value: unknown): string { return string(value, 'Идентификатор', 1, 80); }

export function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new LocalError('Таңдау мәні дұрыс емес.');
  return value;
}

export function normalizePhone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 40 || !/^[+0-9 ().-]+$/.test(value)) throw new LocalError('Қазақстан нөмірін 8XXXXXXXXXX немесе +7XXXXXXXXXX пішімінде енгізіңіз.');
  const compact = value.replace(/[ ().-]/g, '');
  if (/^8\d{10}$/.test(compact)) return `+7${compact.slice(1)}`;
  if (/^7\d{10}$/.test(compact)) return `+${compact}`;
  if (/^\+7\d{10}$/.test(compact)) return compact;
  throw new LocalError('Қазақстан нөмірін 8XXXXXXXXXX немесе +7XXXXXXXXXX пішімінде енгізіңіз.');
}

function image(value: unknown): string {
  if (typeof value !== 'string') throw new LocalError('Сурет пішімі дұрыс емес.');
  if (!value) return '';
  if (value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 40) throw new LocalError('Сурет көлемі 2 МБ-тан аспауы керек.');
  const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) throw new LocalError('PNG, JPEG, WebP немесе GIF суретін таңдаңыз.');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > MAX_IMAGE_BYTES || data.toString('base64') !== match[2]) throw new LocalError('Сурет деректері дұрыс емес немесе 2 МБ-тан асады.');
  const valid = match[1] === 'png' ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : match[1] === 'jpeg' ? data[0] === 255 && data[1] === 216 && data[2] === 255
      : match[1] === 'gif' ? /^GIF8[79]a$/.test(data.subarray(0, 6).toString('ascii'))
        : data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!valid) throw new LocalError('Суреттің түрі мен мазмұны сәйкес емес.');
  return value;
}

export function listingInput(value: unknown): ListingInput {
  const data = record(value);
  const category = string(data.category, 'Санат', 1, 10) as Category;
  if (!CATEGORIES.has(category)) throw new LocalError('Хабарландыру санатын таңдаңыз.');
  const description = string(data.description, 'Сипаттама', 1, 4000);
  if (description.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length < 5) throw new LocalError('Сипаттама кемінде 5 сөзден тұруы керек.');
  if (typeof data.price !== 'number' || !Number.isSafeInteger(data.price) || data.price < 0 || data.price > 10_000_000) throw new LocalError('Баға 0–10 000 000 аралығындағы бүтін сан болуы керек.');
  return { category, title: string(data.title, 'Тақырып', 5, 120), description, city: string(data.city, 'Қала', 1, 60), district: string(data.district, 'Аудан', 1, 80), price: data.price, image: image(data.image) };
}

export function handle(value: unknown): string {
  const raw = string(value, 'Пайдаланушы аты', 3, 31).replace(/^@/, '');
  if (!/^[a-zA-Z0-9_.]{3,30}$/.test(raw)) throw new LocalError('Пайдаланушы аты: 3–30 латын әрпі, сан, нүкте немесе төменгі сызық.');
  return `@${raw.toLowerCase()}`;
}

export function profileInput(data: Record<string, unknown>) {
  return { name: string(data.name, 'Аты-жөні', 2, 60), handle: handle(data.handle), city: string(data.city, 'Қала', 1, 60), bio: string(data.bio, 'Өзіңіз туралы', 0, 500), avatar: image(data.avatar) };
}
