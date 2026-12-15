'use client';

import { useLanguage } from '@/components/LanguageProvider';

export default function Footer() {
  const { t } = useLanguage();
  return <footer className="page-footer"><span>birge. © 2026</span><span>{t("Жақсылық жаныңда · Жергілікті нұсқа")}</span></footer>;
}
