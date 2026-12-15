import Link from 'next/link';
import { cookies } from 'next/headers';
import { ChevronDown } from 'lucide-react';
import { AnalyticsNav } from '@/components/analytics/AnalyticsNav';
import { getLocalStore } from '@/lib/data';
import { feedbackReasons } from '@/lib/feature-usage';
import { locales } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';
import { usageActionLabels, usageFeatureLabels, usageReasonLabels } from '@/lib/i18n/usage-labels';
import { analyticsLanguage, requireAnalyticsOwner } from '@/lib/server/owner-access';
import './usage.css';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function UsagePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireAnalyticsOwner();
  const [params, language, jar] = await Promise.all([searchParams, analyticsLanguage(), cookies()]);
  const days = params.days === '30' ? 30 : 7;
  const report = getLocalStore().ownerUsage(jar.get('birge_session')?.value, days);
  const t = translator(language);
  const locale = locales[language];
  const count = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Almaty', dateStyle: 'medium' });
  const dateTime = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Almaty', dateStyle: 'medium', timeStyle: 'short' });
  const rows = report.features.toSorted((a, b) => b.users - a.users || b.repeatUsers - a.repeatUsers);
  const answered = rows.filter(row => feedbackReasons.some(reason => row.reasons[reason] > 0));
  const trackingDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty', dateStyle: 'short' }).format(new Date(report.trackingStartedAt));
  const coverageFrom = report.fromDay > trackingDay ? report.fromDay : trackingDay;
  const leaders = rows.filter(row => row.users > 0 && row.users === rows[0].users);
  const unused = rows.filter(row => row.users === 0);
  const names = (features: typeof rows) => new Intl.ListFormat(locale).format(features.map(row => t(usageFeatureLabels[row.id])));
  return <section className="social-page admin-panel owner-analytics usage-page">
    <header className="admin-header"><h1>{t('Бөлімдердің қолданылуы')}</h1></header>
    <AnalyticsNav active="usage" language={language} />
    <div className="usage-period">
      <nav className="activity-roles" aria-label={t('Есеп кезеңі')}>{([7, 30] as const).map(n =>
        <Link key={n} prefetch={false} href={'/owner/usage?days=' + n} aria-current={n === days ? 'page' : undefined}>{t('{days} күн', { days: n })}</Link>)}</nav>
      <small>{date.formatRange(new Date(coverageFrom + 'T12:00:00Z'), new Date(report.toDay + 'T12:00:00Z'))}</small>
    </div>
    <section className="card usage-card" aria-labelledby="usage-comparison">
      <header className="usage-chart-heading">
        <div><h2 id="usage-comparison">{t('Бөлімдерді қанша адам қолданды?')}</h2>
          <p>{t('Жолақ бөлімді ашқан немесе негізгі әрекетін жасаған адамдардың барлық тіркелген қолданушылар ішіндегі үлесін көрсетеді.')}</p></div>
        <div className="usage-base"><strong>{count.format(report.totalUsers)}</strong><span>{t('Жалпы қолданушылар')}</span></div>
      </header>
      {!report.totalUsers && <p className="usage-empty">{t('Қарапайым қолданушылар әлі тіркелмеген.')}</p>}
      {report.totalUsers > 0 && <div className="usage-observations">
        {leaders.length > 0 && leaders.length < rows.length && <p>{t('Ең көп адам қолданған бөлімдер — {names} ({n}).', { names: names(leaders), n: count.format(leaders[0].users) })}</p>}
        {unused.length > 0 && <p>{t('Қолданылуы тіркелмеген бөлімдер — {names}.', { names: names(unused) })}</p>}
      </div>}
      <div className="usage-rows">
        {rows.map(row => {
          const share = report.totalUsers > 0 ? row.users / report.totalUsers : 0;
          const metrics: [string, number][] = [
            ['Бөлімді ашқан адамдар', row.visitors], ['Негізгі әрекетті жасаған адамдар', row.actors],
            ['Жалпы қолданушылар ішінде пайдаланбағандар', report.totalUsers - row.users],
            ['Барлық ашылу саны', row.visits], ['Орындалған негізгі әрекеттер', row.actions],
          ];
          return <details key={row.id} className="usage-row">
            <summary><span className="usage-name"><strong>{t(usageFeatureLabels[row.id])}</strong>
              <small>{t('{n} адам қолданды', { n: count.format(row.users) })} · {t('Бірнеше күн қолданғандар')} ({count.format(row.repeatUsers)})</small></span>
              <span className="usage-track" aria-hidden><span style={{ width: (share * 100) + '%', minWidth: share > 0 ? '4px' : undefined }} /></span>
              <b className="usage-percent">{report.totalUsers ? percent.format(share) : '—'}</b><ChevronDown size={17} aria-hidden />
            </summary>
            <div className="usage-details">
              <p><strong>{t('Негізгі әрекет')}</strong> · {t(usageActionLabels[row.id])}</p>
              <dl>{metrics.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{count.format(value)}</dd></div>)}</dl>
              {row.visitors > 0 && <p>{t('Бөлімді ашқан {visitors} адамның {idle} адамында осы кезеңде негізгі әрекет тіркелмеді.', {
                visitors: count.format(row.visitors), idle: count.format(row.visitors - row.visitorsWithAction),
              })}</p>}
            </div>
          </details>;
        })}
      </div>
      <small>{t('Дерек жинау басталған уақыт')} · <time dateTime={report.trackingStartedAt}>{dateTime.format(new Date(report.trackingStartedAt))}</time></small>
    </section>
    <section className="card usage-card" aria-labelledby="usage-reasons">
      <header><h2 id="usage-reasons">{t('Қолданушылардың себептері')}</h2>
        <p>{t('Пікір профильдегі сауалдан алынады. Әр қолданушының әр бөлімге соңғы жауабы есептеледі.')}</p></header>
      {answered.length ? answered.map(row => <div key={row.id} className="usage-feedback-row">
        <h3>{t(usageFeatureLabels[row.id])}</h3>
        <ul>{feedbackReasons.filter(reason => row.reasons[reason]).sort((a,b) => row.reasons[b] - row.reasons[a]).map(reason =>
          <li key={reason}><span>{t(usageReasonLabels[reason])}</span><strong>{count.format(row.reasons[reason])}</strong></li>)}</ul>
      </div>) : <p className="usage-empty">{t('Осы кезеңге әзірге жауап жоқ.')}</p>}
    </section>
  </section>;
}
