'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { languageCookie, locales, type Language } from '@/lib/i18n/language';
import { translator, type Translate } from '@/lib/i18n/translate';

type LanguageState = {
  language: Language; locale: string; t: Translate; setLanguage: (value: Language) => void;
};
const LanguageContext = createContext<LanguageState | null>(null);

export function LanguageProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  const router = useRouter();
  const [language, setCurrent] = useState(initialLanguage);
  const value = useMemo<LanguageState>(() => ({
    language, locale: locales[language], t: translator(language),
    setLanguage(next) {
      document.cookie = `${languageCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
      setCurrent(next);
      if (location.pathname.startsWith('/owner/')) router.refresh();
    },
  }), [language, router]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = value.t('Birge — Жақсылық жаныңда');
    document.querySelector('meta[name="description"]')?.setAttribute('content', value.t('Birge: зат алмасу, көмек, оқу орындары, адамдар және хабарламалар.'));
  }, [language, value]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('LanguageProvider is required');
  return value;
}
