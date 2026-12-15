import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { cache, type ReactNode } from 'react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { AppProvider } from '@/components/AppProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import { languageCookie, preferredLanguage } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';
import { localAction } from './actions';
import './globals.css';

const requestLanguage = cache(async () => {
  const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
  return preferredLanguage(jar.get(languageCookie)?.value, requestHeaders.get('accept-language'));
});

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await requestLanguage());
  return { title: t('Birge — Жақсылық жаныңда'), description: t('Birge: зат алмасу, көмек, оқу орындары, адамдар және хабарламалар.') };
}
export const viewport: Viewport = { themeColor: '#393185' };

export default async function Layout({ children }: { children: ReactNode }) {
  const language = await requestLanguage();
  return <html lang={language}><body>
    <LanguageProvider initialLanguage={language}><AppProvider action={localAction}>
      <Header /><main id="content">{children}<Footer /></main>
    </AppProvider></LanguageProvider>
  </body></html>;
}
