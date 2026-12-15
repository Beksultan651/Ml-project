import Link from 'next/link';
import { Activity, ChartNoAxesColumnIncreasing, ClipboardList, GitCommitHorizontal } from 'lucide-react';
import type { Language } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';

const tabs = [
  { slug: 'usage', label: 'Бөлімдердің қолданылуы', icon: ChartNoAxesColumnIncreasing },
  { slug: 'listings', label: 'Жарияланымдар есебі', icon: ClipboardList },
  { slug: 'activity', label: 'Сайттағы әрекеттер', icon: Activity },
  { slug: 'developers', label: 'Әзірлеушілер', icon: GitCommitHorizontal },
] as const;

export function AnalyticsNav({ active, language }: { active: typeof tabs[number]['slug']; language: Language }) {
  const t = translator(language);
  return <nav className="admin-section-nav" aria-label={t('Аналитика бөлімдері')}>
    {tabs.map(({ slug, label, icon: Icon }) =>
      <Link key={slug} href={'/owner/' + slug} prefetch={false} aria-current={active === slug ? 'page' : undefined}>
        <Icon size={16} aria-hidden />{t(label)}
      </Link>)}
  </nav>;
}
