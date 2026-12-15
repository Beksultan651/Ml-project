'use client';

import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { useBirge } from '@/components/AppProvider';
import type { Listing } from '@/lib/types';
import { ListingCard } from './listings/ListingCard';

export { listingCategories, priceLabel } from '@/lib/listings';
export { ListingDetail } from './listings/ListingDetail';
export { ReportForm } from './listings/ReportForm';

type ListingView = 'grid' | 'list';
const listingViewStorageKey = 'birge:listings-view';

export default function Listings({ items, limit }: { items?: Listing[]; limit?: number }) {
  const { t } = useLanguage();
  const { data, loading, error, refresh } = useBirge();
  const [view, setView] = useState<ListingView>('grid');

  useEffect(() => {
    try {
      const savedView = window.localStorage.getItem(listingViewStorageKey);
      if (savedView === 'grid' || savedView === 'list') setView(savedView);
    } catch {
      // The view switch remains available when browser storage is disabled.
    }
  }, []);

  function selectView(nextView: ListingView) {
    setView(nextView);
    try { window.localStorage.setItem(listingViewStorageKey, nextView); }
    catch { /* Keep the selection for this visit if storage is unavailable. */ }
  }

  if (loading && !data) return <p role="status">{t('Хабарландырулар жүктелуде…')}</p>;
  if (!data) return <div className="card panel"><p role="alert">{t(error || 'Хабарландыруларды жүктеу мүмкін болмады.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайталау')}</button></div>;
  const rows = items ?? data.listings.filter(item => item.status === 'active').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const visible = limit ? rows.slice(0, limit) : rows;
  if (!visible.length) return <div className="card listing-empty"><h3>{t('Хабарландыру табылмады')}</h3><p>{t('Іздеу сөзін немесе сүзгілерді өзгертіп көр.')}</p>{data.profile.blocked ? <p className="report-note">{t('Аккаунтың бұғатталғандықтан, хабарландыру жариялау қолжетімсіз.')}</p> : <Link href="/create" className="button soft">{t('Хабарландыру жариялау')}</Link>}</div>;
  return <div className="listings-results">
    <div className="listing-view-toolbar">
      <span className="listing-view-label">{t('Көрініс:')}</span>
      <div className="listing-view-switch" role="group" aria-label={t('Хабарландыру көрінісі')}>
        <button className="listing-view-button" type="button" aria-pressed={view === 'grid'} onClick={() => selectView('grid')}><LayoutGrid size={18} aria-hidden="true" />{t('Тор')}</button>
        <button className="listing-view-button" type="button" aria-pressed={view === 'list'} onClick={() => selectView('list')}><List size={18} aria-hidden="true" />{t('Тізім')}</button>
      </div>
    </div>
    <div className="listing-grid" data-view={view}>{visible.map(listing => <ListingCard key={listing.id} listing={listing} />)}</div>
  </div>;
}
