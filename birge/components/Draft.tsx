'use client';

import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { useSiteSearchParams } from '@/lib/use-site-search-params';
import { Suspense } from 'react';
import { useBirge } from '@/components/AppProvider';
import { listingCategories } from '@/lib/listings';
import { DraftForm } from './listings/DraftForm';

function DraftContent({ category }: { category: string }) {
  const { t } = useLanguage();
  const { data, loading, error, refresh } = useBirge();
  const params = useSiteSearchParams();
  const editId = params.get('edit');
  const initialCategory = listingCategories.find(item => item.id === category || item.name === category)?.id ?? 'swap';
  if (loading && !data) return <p role="status">{t('Форма жүктелуде…')}</p>;
  if (!data) return <div className="card panel"><p role="alert">{t(error || 'Мәліметтерді жүктеу мүмкін болмады.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайталау')}</button></div>;
  if (data.profile.blocked) return <section className="card panel"><h1>{editId ? t('Өңдеу қолжетімсіз') : t('Жариялау қолжетімсіз')}</h1><div className="moderation-notice" role="status"><strong>{t('Аккаунтың бұғатталған.')}</strong><p>{t('Жаңа хабарландыру жариялау және бар хабарландыруды өңдеу қолжетімсіз.')}{data.profile.blockReason && <> {t('Себебі:')} {data.profile.blockReason}</>}</p></div><Link className="button soft" href="/board">{t('Хабарландыруларды қарау')}</Link></section>;
  const admin = data.profile.role === 'admin';
  const existing = editId ? (admin ? data.moderation?.listings ?? data.listings : data.listings).find(item => item.id === editId) : undefined;
  if (editId && (!existing || (!admin && existing.ownerId !== data.profile.id))) return <div className="card panel"><h1>{t('Өңдеу қолжетімсіз')}</h1><p>{existing ? t('Тек өз хабарландыруыңды өңдей аласың.') : t('Бұл хабарландыру табылмады.')}</p><Link className="button soft" href="/board">{t('Хабарландыруларға оралу')}</Link></div>;
  return <DraftForm key={editId ?? initialCategory} existing={existing} category={initialCategory} city={data.profile.city} adminReturn={admin && params.get('from') === 'admin'} />;
}

export default function Draft({ category = 'swap' }: { category?: string }) {
  const { t } = useLanguage();
  return <Suspense fallback={<p role="status">{t('Форма жүктелуде…')}</p>}><DraftContent category={category} /></Suspense>;
}
