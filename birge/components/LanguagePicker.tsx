'use client';

import { Languages } from 'lucide-react';
import { isLanguage, languages } from '@/lib/i18n/language';
import { useLanguage } from './LanguageProvider';

const names = { kk: 'Қазақша', ru: 'Русский', en: 'English' };
const short = { kk: 'ҚАЗ', ru: 'РУС', en: 'EN' };
export default function LanguagePicker() {
  const { language, setLanguage, t } = useLanguage();
  return <label className="language-picker" title={t('Тіл')}>
    <Languages size={17} aria-hidden="true" /><span aria-hidden="true">{short[language]}</span>
    <select aria-label={t('Тіл')} value={language} onChange={event => {
      const selected = event.currentTarget.value;
      if (isLanguage(selected)) setLanguage(selected);
    }}>{languages.map(code => <option key={code} value={code} lang={code}>{names[code]}</option>)}</select>
  </label>;
}
