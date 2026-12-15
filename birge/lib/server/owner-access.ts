import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getLocalStore } from '@/lib/data';
import { languageCookie, preferredLanguage } from '@/lib/i18n/language';

export async function requireAnalyticsOwner(): Promise<void> {
  const token = (await cookies()).get('birge_session')?.value;
  if (!token || !getLocalStore().analyticsOwner(token)) notFound();
}

export async function analyticsLanguage() {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return preferredLanguage(jar.get(languageCookie)?.value, h.get('accept-language'));
}
