import Link from 'next/link';
import { cookies } from 'next/headers';
import { AnalyticsNav } from '@/components/analytics/AnalyticsNav';
import { reportStatuses } from '@/components/admin/moderation';
import { getLocalStore } from '@/lib/data';
import { locales } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';
import { analyticsLanguage, requireAnalyticsOwner } from '@/lib/server/owner-access';
import { listingsCopy } from './copy';
import { DailyTrends } from './DailyTrends';
import { categoryName, listingFilters, listingsUrl, readListingFilter, readPage, reportsUrl } from './report-navigation';
import './listings.css';
import './daily.css';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Params = { days?: string; filter?: string; page?: string; metric?: string };

export default async function ListingAnalyticsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAnalyticsOwner();
  const [params, language, jar] = await Promise.all([searchParams, analyticsLanguage(), cookies()]);
  const days = params.days === '30' ? 30 : 7;
  const filter = readListingFilter(params.filter);
  const page = readPage(params.page);
  const report = getLocalStore().ownerListingAnalytics(jar.get('birge_session')?.value, days, filter, page);
  const origin = { filter, page: report.page };
  const copy = listingsCopy[language];
  const filterLabel = { all: copy.all, created: copy.new, edited: copy.edited, reported: copy.reported };
  const t = translator(language);
  const locale = locales[language];
  const count = new Intl.NumberFormat(locale);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Almaty' });
  const times = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  const dateRange = dates.formatRange(new Date(report.fromDay + 'T12:00:00Z'), new Date(report.toDay + 'T12:00:00Z'));
  const statusKeys = ['open', 'resolved', 'dismissed'] as const;
  const totalPages = Math.max(1, Math.ceil(report.totalRows / report.pageSize));
  const metrics = [
    { label: copy.created, value: report.createdListings, details: [[copy.authors, report.creators]] },
    { label: copy.edits, value: report.ownerEdits + report.adminEdits, details: [
      [copy.editedListings, report.editedListings], [copy.byOwner, report.ownerEdits], [copy.byAdmin, report.adminEdits],
    ] },
    { label: copy.reports, value: report.reportCount, details: [[copy.reportedListings, report.reportedListings]] },
  ] as const;

  return <section className="social-page admin-panel owner-analytics listing-analytics">
    <header className="admin-header"><h1>{copy.title}</h1></header>
    <AnalyticsNav active="listings" language={language} />
    <DailyTrends key={days + '-' + (params.metric ?? '')} rows={report.daily} days={days} language={language} origin={origin}
      dateRange={dateRange} initialMetric={params.metric === 'reports' || params.metric === 'edits' ? params.metric : 'created'}>
      <div className="listing-metrics">{metrics.map(metric =>
        <article className="card listing-metric" key={metric.label}>
          <h2>{metric.label}</h2><strong>{count.format(metric.value)}</strong>
          <dl>{metric.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{count.format(value)}</dd></div>)}</dl>
        </article>)}</div>
      <small>{copy.coverage} · <time dateTime={report.trackingStartedAt}>{times.format(new Date(report.trackingStartedAt))}</time></small>
    </DailyTrends>
    <section className="card listing-panel" aria-labelledby="listing-reports">
      <header className="listing-panel-heading"><h2 id="listing-reports">{copy.titleReports}</h2>
        <Link className="social-text-link" prefetch={false} href={reportsUrl(days, {}, origin)}>{copy.openReports}</Link>
      </header>
      {report.reportCount > 0 ? <div className="listing-breakdown">
        <div><h3>{copy.reasons}</h3><dl>{report.reasons.map(({ reason, count: n }) =>
          <div key={reason}><dt><Link prefetch={false} href={reportsUrl(days, { reason }, origin)}>{t(reason)}</Link></dt><dd>{count.format(n)}</dd></div>)}</dl></div>
        <div><h3>{copy.category}</h3><dl>{report.categories.map(({ category, count: n }) =>
          <div key={category}><dt><Link prefetch={false} href={reportsUrl(days, { category }, origin)}>{categoryName(category, copy.unknownCategory, t)}</Link></dt><dd>{count.format(n)}</dd></div>)}</dl>
          {report.categories.some(item => item.currentCount > 0) && <small className="report-source-note">{copy.legacyNote}</small>}</div>
        <div><h3>{copy.statuses}</h3><dl>{statusKeys.map(key =>
          <div key={key}><dt>{t(reportStatuses[key])}</dt><dd>{count.format(report.statuses[key])}</dd></div>)}</dl></div>
      </div> : <p>{copy.noReports}</p>}
    </section>
    <section className="card listing-panel" id="listing-records" aria-labelledby="listing-rows">
      <header className="listing-panel-heading"><h2 id="listing-rows">{copy.list}</h2>
        <small>{copy.results} · {count.format(report.totalRows)} · {copy.newest}</small></header>
      <nav className="listing-filters" aria-label={copy.listingFilter}>{listingFilters.map(key =>
        <Link key={key} prefetch={false} href={listingsUrl(days, key) + '#listing-records'} aria-current={key === filter ? 'page' : undefined}>{filterLabel[key]}</Link>)}</nav>
      {report.rows.length > 0 ? <ul className="listing-records">{report.rows.map(row =>
        <li key={row.id}>
          <div className="listing-record-heading"><h3>{row.available && row.title ?
            <Link className="social-text-link" prefetch={false} href={'/admin/listings?target=' + encodeURIComponent(row.id)}>{row.title}</Link> :
            row.title || copy.deleted}</h3>
            <small>{copy.last} · <time dateTime={row.lastActivityAt}>{times.format(new Date(row.lastActivityAt))}</time></small></div>
          {(row.authorHandle || row.createdAt || row.isDemo) && <div className="listing-record-meta">
            {row.isDemo && <small>{t('Үлгі')}</small>}
            {row.authorHandle && <small>{copy.author} · {row.authorId ? <Link className="report-inline-link" prefetch={false} href={'/profile?user=' + encodeURIComponent(row.authorId)}>{row.authorHandle}</Link> : row.authorHandle}</small>}
            {row.createdAt && <small>{copy.published} · <time dateTime={row.createdAt}>{dates.format(new Date(row.createdAt))}</time></small>}
          </div>}
          <dl className="listing-row-totals">
            <div><dt>{copy.byOwner}</dt><dd>{count.format(row.ownerEdits)}</dd></div>
            <div><dt>{copy.byAdmin}</dt><dd>{count.format(row.adminEdits)}</dd></div>
            <div><dt>{copy.rowReports}</dt><dd>{row.reports > 0 ?
              <Link className="report-inline-link" prefetch={false} href={reportsUrl(days, { listingId: row.id }, origin)} aria-label={copy.openListingReports + ' · ' + (row.title || copy.deleted) + ' (' + count.format(row.reports) + ')'}>{count.format(row.reports)} · {copy.view}</Link>
              : count.format(0)}</dd></div>
          </dl>
        </li>)}</ul> : <p>{copy.noRows}</p>}
      {totalPages > 1 && <nav aria-label={copy.pagination} className="listing-pager">
        {report.page > 1 && <Link className="social-text-link" prefetch={false} href={listingsUrl(days, filter, report.page - 1) + '#listing-records'}>{t('Алдыңғы бет')}</Link>}
        <small>{copy.currentPage} {count.format(report.page)} / {count.format(totalPages)}</small>
        {report.page < totalPages && <Link className="social-text-link" prefetch={false} href={listingsUrl(days, filter, report.page + 1) + '#listing-records'}>{t('Келесі бет')}</Link>}
      </nav>}
    </section>
  </section>;
}
