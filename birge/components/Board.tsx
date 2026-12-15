'use client';

import { useLanguage } from '@/components/LanguageProvider';

import { Suspense, useEffect, useId, useMemo, useState } from 'react';
import { useSiteSearchParams } from '@/lib/use-site-search-params';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { useBirge } from '@/components/AppProvider';
import { defaultFilters, filterListings, filtersQuery, listingCategories, readFilters, type ListingFilters } from '@/lib/listings';
import Listings from './Listings';
import { ListingDetail } from './listings/ListingDetail';

export { defaultFilters, filterListings, filtersQuery, readFilters, type ListingFilters } from '@/lib/listings';

function BoardContent() {
  const { t, locale } = useLanguage();
  const { data } = useBirge();
  const params = useSiteSearchParams();
  const query = params.toString();
  const [filters, setFilters] = useState(() => readFilters(new URLSearchParams(query)));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();
  useEffect(() => { setFilters(readFilters(new URLSearchParams(query))); }, [query]);
  const cities = [...new Set([...(data?.listings.map(item => item.city) ?? []), ...(filters.city ? [filters.city] : [])])].sort((a, b) => a.localeCompare(b, locale));
  const rows = useMemo(() => data ? filterListings(data.listings, data.favorites, filters, data.profile.id, locale) : [], [data, filters, locale]);
  const activeCount = [filters.category, filters.city, filters.min || filters.max, filters.status !== 'active', filters.favorites, filters.mine].filter(Boolean).length;

  function update(patch: Partial<ListingFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    const search = filtersQuery(next);
    window.history.replaceState(null, '', '/board' + (search ? '?' + search : ''));
  }

  function resetAdvanced() {
    update({ ...defaultFilters, q: filters.q, sort: filters.sort });
  }

  const listingId = params.get('listing');
  if (listingId) return <ListingDetail key={listingId} id={listingId} />;

  return <>
    <div className="section-heading"><div><h1>{t('Іздеу')}</h1><p>{t('Қаладағы заттар, көмек және оқуға жайлы орындар.')}</p></div></div>
    <section className="card board-filters" aria-label={t('Хабарландыру сүзгілері')}>
      <div className="filter-toolbar">
        <label className="filter-search"><span>{t('Не іздеп жүрсің?')}</span><div className="search-field"><Search size={19} aria-hidden="true" /><input type="search" value={filters.q} onChange={event => update({ q: event.target.value })} placeholder={t('Атауы, сипаттамасы немесе қала')} /></div></label>
        <label className="filter-sort">{t('Реті')}<select value={!filters.q.trim() && filters.sort === 'auto' ? 'newest' : filters.sort} onChange={event => update({ sort: event.target.value as ListingFilters['sort'] })}>{filters.q.trim() && <option value="auto">{t('Сәйкестігі бойынша')}</option>}<option value="newest">{t('Жаңалары')}</option><option value="priceAsc">{t('Арзаннан')}</option><option value="priceDesc">{t('Қымбаттан')}</option></select></label>
        <button className="filter-toggle" type="button" aria-expanded={filtersOpen} aria-controls={filterPanelId} onClick={() => setFiltersOpen(open => !open)}><SlidersHorizontal size={18} aria-hidden="true" />{t('Сүзгілер')}{activeCount > 0 && <span className="filter-count">{activeCount}</span>}<ChevronDown size={16} aria-hidden="true" /></button>
      </div>
      <div className="filter-panel" id={filterPanelId} hidden={!filtersOpen}>
        <div className="filter-fields">
          <label>{t('Санат')}<select value={filters.category} onChange={event => update({ category: event.target.value as ListingFilters['category'] })}><option value="">{t('Барлық санат')}</option>{listingCategories.map(category => <option value={category.id} key={category.id}>{t(category.name)}</option>)}</select></label>
          <label>{t('Қала')}<select value={filters.city} onChange={event => update({ city: event.target.value })}><option value="">{t('Барлық қала')}</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
          <label>{t('Күйі')}<select value={filters.status} onChange={event => update({ status: event.target.value as ListingFilters['status'] })}><option value="active">{t('Белсенді')}</option><option value="completed">{t('Аяқталған')}</option><option value="all">{t('Барлығы')}</option></select></label>
          <fieldset className="filter-price"><legend>{t('Баға, ₸')}</legend><div className="filter-price-inputs">
            <label>{t('Бастап')}<input type="number" min="0" max="10000000" step="1" value={filters.min} onChange={event => update({ min: event.target.value })} placeholder="0" /></label>
            <label>{t('Дейін')}<input type="number" min="0" max="10000000" step="1" value={filters.max} onChange={event => update({ max: event.target.value })} placeholder={t('Кез келген')} /></label>
          </div></fieldset>
        </div>
        <div className="filter-actions"><label className="checkbox-label"><input type="checkbox" checked={filters.favorites} onChange={event => update({ favorites: event.target.checked })} />{t('Тек таңдаулылар')}</label><label className="checkbox-label"><input type="checkbox" checked={filters.mine} onChange={event => update({ mine: event.target.checked })} />{t('Менің хабарландыруларым')}</label><button type="button" className="text-button" onClick={resetAdvanced}><X size={17} />{t('Сүзгілерді тазалау')}</button></div>
      </div>
      {!filtersOpen && activeCount > 0 && <div className="filter-summary"><span>{t('{count} сүзгі қосулы', { count: activeCount })}</span><button type="button" className="text-button" onClick={resetAdvanced}><X size={15} aria-hidden="true" />{t('Тазалау')}</button></div>}
      {filters.min !== '' && filters.max !== '' && Number(filters.min) > Number(filters.max) && <p className="form-error" role="alert">{t('Бастапқы баға соңғы бағадан аспауы керек.')}</p>}
    </section>
    <section aria-label={t('Іздеу нәтижелері')}><div className="section-heading"><h2>{t('Хабарландырулар')}</h2>{data && <p role="status" aria-live="polite">{t('{count} нәтиже', { count: rows.length })}</p>}</div><Listings items={rows} /></section>
  </>;
}

export default function Board() {
  const { t } = useLanguage();
  return <Suspense fallback={<p role="status">{t('Іздеу жүктелуде…')}</p>}><BoardContent /></Suspense>;
}
