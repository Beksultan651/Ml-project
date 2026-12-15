import { useLanguage } from '@/components/LanguageProvider';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSiteSearchParams } from '@/lib/use-site-search-params';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Report, UserProfile } from '@/lib/types';
import type { AdminSection } from './sections';
import { triageActions } from './moderation';

export function useAdminFilters(tab: AdminSection | 'overview') {
  const params = useSiteSearchParams(), router = useRouter();
  const target = params.get('target') || '';
  const base = '/admin' + (tab === 'overview' ? '' : '/' + tab);
  const query = params.get('q') || '', state = params.get('state') || (tab === 'reports' ? 'open' : 'all');
  const defaultSort = tab === 'reports' ? 'priority' : 'newest';
  const sort = params.get('sort') || defaultSort, from = params.get('from') || '', to = params.get('to') || '';
  const triageFilter = tab === 'reports' ? params.get('agent') || '' : '';
  const personFilter = params.get('person') || '', listingFilter = params.get('listing') || '', typeFilter = params.get('type') || 'all';
  const [search, setSearch] = useState(query);
  useEffect(() => { setSearch(query); }, [query, tab]);
  const cleanParams = () => { const value = new URLSearchParams(params); value.delete('admin'); value.delete('target'); return value; };
  const listParams = cleanParams(), listHref = base + (listParams.size ? '?' + listParams : '');
  function href(id: string) { const value = cleanParams(); value.set('target', id); return base + '?' + value; }
  function filter(key: string, value: string) {
    const next = cleanParams(); if (value) next.set(key, value); else next.delete(key);
    router.replace(base + (next.size ? '?' + next : ''), { scroll: false });
  }
  const filters = { query, state, sort, from, to, personFilter, listingFilter, typeFilter, triageFilter };
  const activeFilters = Boolean(query || from || to || personFilter || listingFilter || triageFilter || typeFilter !== 'all' || state !== (tab === 'reports' ? 'open' : 'all') || sort !== defaultSort);
  return { base, tab, target, href, listHref, filter, search, setSearch, filters, activeFilters };
}

type AdminFilterProps = {
  controls: ReturnType<typeof useAdminFilters>;
  title?: string;
  count: number;
  users: UserProfile[];
  reports: Report[];
};

export function AdminFilters({ controls, title, count, users, reports }: AdminFilterProps) {
  const { t, locale } = useLanguage();
  const { tab, base, filter, search, setSearch, filters, activeFilters } = controls;
  const { state, sort, from, to, personFilter, listingFilter, typeFilter } = filters;
  return <>
    <div className="admin-toolbar">
      <label className="social-search"><Search size={18} /><span className="social-sr-only">{t('{section} бойынша іздеу', { section: title || '' })}</span><input type="search" placeholder={t("Іздеу…")} value={search} onChange={event => { setSearch(event.target.value); filter('q', event.target.value); }} /></label>
      {tab !== 'log' && <label className="admin-select">{t("Күйі")}<select value={state} onChange={event => filter('state', event.target.value)}>
        {tab === 'reports' ? <><option value="open">{t("Қаралуда")}</option><option value="resolved">{t("Шешілген")}</option><option value="dismissed">{t("Қабылданбаған")}</option><option value="all">{t("Барлығы")}</option></> : tab === 'listings' ? <><option value="all">{t("Барлығы")}</option><option value="spam">{t("Спам болуы мүмкін")}</option><option value="visible">{t("Жасыру белгісі жоқ")}</option><option value="removed">{t("Жасырылған")}</option></> : <><option value="all">{t("Барлығы")}</option><option value="active">{t("Белсенді")}</option><option value="blocked">{t("Бұғатталған")}</option><option value="deleted">{t("Жойылған")}</option></>}
      </select></label>}
      <label className="admin-select">{t("Реті")}<select value={sort} onChange={event => filter('sort', event.target.value)}>
        {tab === 'reports' && <option value="priority">{t("Алдымен шұғыл шағымдар")}</option>}
        <option value="newest">{t("Алдымен жаңасы")}</option><option value="oldest">{t("Алдымен ескісі")}</option>{tab === 'users' ? <><option value="name">{t("Аты: А–Я")}</option><option value="nameDesc">{t("Аты: Я–А")}</option></> : <><option value="person">{t("Қолданушы бойынша")}</option><option value="target">{tab === 'listings' ? t("Атауы бойынша") : t("Нысаны бойынша")}</option></>}</select></label>
      <details className="admin-filter-panel"><summary><SlidersHorizontal size={17} />{t("Сүзгілер")}</summary><div className="admin-filter-grid">
        {tab === 'reports' && <label>{t("Агент әрекеті")}<select value={filters.triageFilter} onChange={event => filter('agent', event.target.value)}>
          <option value="">{t("Барлығы")}</option>{Object.entries(triageActions).map(([key, label]) => <option value={key} key={key}>{t(label)}</option>)}
        </select></label>}
        <label>{t("Бастап")}<input type="date" aria-label={t("Бастапқы күн")} value={from} max={to || undefined} onChange={event => filter('from', event.target.value)} /></label>
        <label>{t("Дейін")}<input type="date" aria-label={t("Соңғы күн")} value={to} min={from || undefined} onChange={event => filter('to', event.target.value)} /></label>
        {tab !== 'users' && <label>{tab === 'log' ? t("Орындаған әкімші") : t("Қолданушы")}<select value={personFilter} onChange={event => filter('person', event.target.value)}><option value="">{t("Барлығы")}</option>{[...users].sort((a, b) => a.name.localeCompare(b.name, locale) || a.id.localeCompare(b.id)).map(person => <option key={person.id} value={person.id}>{person.name} · {person.handle}</option>)}</select></label>}
        {(tab === 'reports' || tab === 'log') && <label>{t("Нысан түрі")}<select value={typeFilter} onChange={event => filter('type', event.target.value)}><option value="all">{t("Барлығы")}</option><option value="listing">{t("Жарияланым")}</option><option value="user">{t("Пайдаланушы")}</option></select></label>}
        {tab === 'reports' && <label>{t("Жарияланым")}<select value={listingFilter} onChange={event => filter('listing', event.target.value)}><option value="">{t("Барлығы")}</option>{[...new Map(reports.filter(report => report.targetType === 'listing').map(report => [report.targetId, report.targetLabel])).entries()].sort((a, b) => a[1].localeCompare(b[1], locale)).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>}
      </div></details>
      {activeFilters && <Link className="social-text-link" href={base} scroll={false}>{t("Тазарту")}</Link>}
    </div><small className="admin-result-count" role="status">{t('Нәтижелер: {count}', { count: count.toLocaleString(locale) })}</small>
  </>;
}
