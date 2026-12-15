import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { AnalyticsNav } from '@/components/analytics/AnalyticsNav';
import { reportStatuses, triageTopics } from '@/components/admin/moderation';
import { getLocalStore } from '@/lib/data';
import { listingCategories, reportReasons } from '@/lib/listings';
import { locales } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';
import { isReportDay, type ListingComplaintFilters } from '@/lib/server/listing-analytics';
import { firstDay } from '@/lib/server/feature-usage';
import { analyticsLanguage, requireAnalyticsOwner } from '@/lib/server/owner-access';
import { identifier } from '@/lib/server/validation';
import { listingsCopy } from '../copy';
import { categoryName, listingsUrl, readListingFilter, readPage, reportsUrl } from '../report-navigation';
import '../listings.css';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Params = { days?: string; day?: string; listing?: string; category?: string; reason?: string; page?: string; fromPage?: string; fromFilter?: string };

export default async function ListingReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAnalyticsOwner();
  const [params, language, jar] = await Promise.all([searchParams, analyticsLanguage(), cookies()]);
  const days = params.days === '30' ? 30 : 7;
  const origin = { filter: readListingFilter(params.fromFilter), page: readPage(params.fromPage) };
  const filters: ListingComplaintFilters = {};
  if (params.day) {
    if (!isReportDay(params.day)) notFound();
    filters.day = params.day;
  }
  if (params.listing) {
    try { filters.listingId = identifier(params.listing); }
    catch { notFound(); }
  }
  if (params.reason) {
    if (!reportReasons.includes(params.reason)) notFound();
    filters.reason = params.reason;
  }
  if (params.category) {
    const category = params.category === 'unknown' ? 'unknown' : listingCategories.find(item => item.id === params.category)?.id;
    if (!category) notFound();
    filters.category = category;
  }
  const report = getLocalStore().ownerListingComplaints(jar.get('birge_session')?.value, days, filters, readPage(params.page));
  const totalPages = Math.max(1, Math.ceil(report.totalRows / report.pageSize));
  const copy = listingsCopy[language];
  const t = translator(language);
  const locale = locales[language];
  const count = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Almaty', dateStyle: 'medium' });
  const time = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Almaty', dateStyle: 'medium', timeStyle: 'short' });
  const sourceLabels = { submitted: copy.categoryAtSubmission, current: copy.categoryCurrent, unknown: copy.categoryMissing };
  const matchingListing = filters.listingId ? report.rows[0] : undefined;
  const dayOutsidePeriod = filters.day && (filters.day < report.fromDay || filters.day > report.toDay);
  const returnPath = listingsUrl(days, origin.filter, origin.page) + (filters.day ? '&metric=reports#daily-dynamics' : filters.listingId ? '#listing-records' : '#listing-reports');
  function periodHref(nextDays: 7 | 30) {
    const day = filters.day;
    const inRange = day && day >= firstDay(report.toDay, nextDays) && day <= report.toDay;
    return reportsUrl(nextDays, { ...filters, day: inRange ? day : undefined }, origin);
  }
  return <section className="social-page admin-panel owner-analytics listing-analytics">
    <header className="admin-header">
      <Link className="social-text-link" prefetch={false} href={returnPath}>← {copy.returnToList}</Link>
      <h1>{copy.titleReports}</h1>
    </header>
    <AnalyticsNav active="listings" language={language} />
    <div className="listing-period">
      <nav className="activity-roles" aria-label={copy.period}>{([7, 30] as const).map(n =>
        <Link key={n} href={periodHref(n)} prefetch={false} aria-current={n === days ? 'page' : undefined}>{copy.days(n)}</Link>)}</nav>
      <small>{date.formatRange(new Date(report.fromDay + 'T12:00:00Z'), new Date(report.toDay + 'T12:00:00Z'))}</small>
    </div>
    <section className="card listing-panel" aria-label={copy.filters}>
      {filters.listingId && <div className="listing-panel-heading">
        <strong>{copy.singleListing}{matchingListing && ' · ' + (matchingListing.listingAvailable ? matchingListing.listingTitle : copy.deleted)}</strong>
        <Link className="social-text-link" prefetch={false} href={reportsUrl(days, { ...filters, listingId: undefined }, origin)}>{copy.allListings}</Link>
      </div>}
      {filters.day && <div className="listing-panel-heading">
        <strong>{copy.reportDay} · <time dateTime={filters.day}>{date.format(new Date(filters.day + 'T12:00:00Z'))}</time></strong>
        <Link className="social-text-link" prefetch={false} href={reportsUrl(days, { ...filters, day: undefined }, origin)}>{copy.allDays}</Link>
      </div>}
      <form action="/owner/listings/reports" method="get" className="complaint-filters">
        <input type="hidden" name="days" value={days} />
        {filters.listingId && <input type="hidden" name="listing" value={filters.listingId} />}
        {origin.filter !== 'all' && <input type="hidden" name="fromFilter" value={origin.filter} />}
        {origin.page > 1 && <input type="hidden" name="fromPage" value={origin.page} />}
        <label>{copy.reportDay}<input type="date" name="day" min={report.fromDay} max={report.toDay} defaultValue={filters.day ?? ''} /></label>
        <label>{copy.reason}<select name="reason" defaultValue={filters.reason ?? ''}>
          <option value="">{copy.all}</option>
          {reportReasons.map(reason => <option key={reason} value={reason}>{t(reason)}</option>)}
        </select></label>
        <label>{copy.category}<select name="category" defaultValue={filters.category ?? ''}>
          <option value="">{copy.all}</option>
          {listingCategories.map(service => <option key={service.id} value={service.id}>{categoryName(service.id, copy.unknownCategory, t)}</option>)}
          <option value="unknown">{copy.unknownCategory}</option>
        </select></label>
        <button type="submit" className="button primary">{copy.apply}</button>
        {(filters.reason || filters.category) &&
          <Link className="social-text-link" prefetch={false} href={reportsUrl(days, { listingId: filters.listingId, day: filters.day }, origin)}>{copy.clearFilters}</Link>}
      </form>
    </section>
    <section className="report-results" id="report-results" aria-label={copy.openReports}>
      <small>{copy.results} · {count.format(report.totalRows)}</small>
      {report.rows.length === 0 && <p className="card listing-panel">{dayOutsidePeriod ? copy.outsidePeriod : copy.emptyFiltered}</p>}
      {report.rows.map(row => <article key={row.id} className="card listing-panel report-detail-card">
        <header className="listing-panel-heading"><h2>{row.listingAvailable ?
          <Link className="report-inline-link" prefetch={false} href={'/admin/listings?target=' + encodeURIComponent(row.listingId)}>{row.listingTitle}</Link> : copy.deleted}</h2>
          <span className={'admin-status ' + row.status}>{t(reportStatuses[row.status])}</span></header>
        <dl className="report-facts">
          <div><dt>{copy.reason}</dt><dd>{reportReasons.includes(row.reason) ? t(row.reason) : row.reason}</dd></div>
          <div data-category-source={row.categorySource}><dt>{copy.category}</dt><dd>{categoryName(row.category, copy.unknownCategory, t)}
            <small>{sourceLabels[row.categorySource]}</small></dd></div>
          {row.topic && <div><dt>{copy.agentTopic}</dt><dd>{t(triageTopics[row.topic])}</dd></div>}
        </dl>
        <div className="report-message"><h3>{copy.message}</h3><p>{row.details || copy.noMessage}</p></div>
        {row.clarification && <div className="report-message"><h3>{copy.clarification}</h3><p>{row.clarification}</p></div>}
        <dl className="report-facts report-people">
          <div><dt>{copy.reporter}</dt><dd>{row.reporterId && row.reporterHandle ?
            <Link prefetch={false} className="report-inline-link" href={'/profile?user=' + encodeURIComponent(row.reporterId)}>{row.reporterHandle}</Link> : copy.missingPerson}</dd></div>
          <div><dt>{copy.author}</dt><dd>{row.authorId && row.authorHandle ?
            <Link prefetch={false} className="report-inline-link" href={'/profile?user=' + encodeURIComponent(row.authorId)}>{row.authorHandle}</Link> : copy.missingPerson}</dd></div>
          <div><dt>{copy.submitted}</dt><dd><time dateTime={row.createdAt}>{time.format(new Date(row.createdAt))}</time></dd></div>
        </dl>
      </article>)}
      {totalPages > 1 && <nav aria-label={copy.reportPages} className="listing-pager">
        {report.page > 1 && <Link prefetch={false} className="social-text-link" href={reportsUrl(days, filters, origin, report.page - 1) + '#report-results'}>{t('Алдыңғы бет')}</Link>}
        <small>{copy.currentPage} {count.format(report.page)} / {count.format(totalPages)}</small>
        {report.page < totalPages && <Link prefetch={false} className="social-text-link" href={reportsUrl(days, filters, origin, report.page + 1) + '#report-results'}>{t('Келесі бет')}</Link>}
      </nav>}
    </section>
  </section>;
}
