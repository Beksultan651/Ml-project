import Link from 'next/link';
import { cookies } from 'next/headers';
import { AnalyticsNav } from '@/components/analytics/AnalyticsNav';
import { auditActions } from '@/components/admin/moderation';
import { isActivitySection, sectionLabels } from '@/lib/activity-sections';
import { getLocalStore } from '@/lib/data';
import { locales } from '@/lib/i18n/language';
import { translator } from '@/lib/i18n/translate';
import { analyticsLanguage, requireAnalyticsOwner } from '@/lib/server/owner-access';
import { accountsPerPage, type ActivityEvent } from '@/lib/server/activity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const actions: Record<string, string> = {
  ...auditActions, register: 'Тіркелді', login: 'Аккаунтқа кірді', logout: 'Аккаунттан шықты',
  profile: 'Профилін жаңартты', createListing: 'Хабарландыру жариялады', report: 'Шағым жіберді',
  clarifyReport: 'Шағымға мәлімет қосты', message: 'Хабарлама жіберді', conversation: 'Чат ашты',
  saveFavorite: 'Таңдаулыға қосты', removeFavorite: 'Таңдаулыдан алып тастады',
  follow: 'Қолданушыға жазылды', unfollow: 'Жазылымнан шықты',
};

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ role?: string; page?: string }> }) {
  await requireAnalyticsOwner();
  const [lang, params, jar] = await Promise.all([analyticsLanguage(), searchParams, cookies()]);
  const role = params.role === 'user' ? 'user' : 'admin';
  const pageNumber = /^\d{1,7}$/.test(params.page || '') ? Math.max(1, Number(params.page)) : 1;
  const rows = getLocalStore().ownerActivity(jar.get('birge_session')?.value, role, pageNumber);
  const people = rows.slice(0, accountsPerPage);
  const pageHref = (n: number) => `/owner/activity?role=${role}&page=${n}`;
  const t = translator(lang);
  const dates = new Intl.DateTimeFormat(locales[lang], { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  const when = (event: ActivityEvent) => <time dateTime={event.at}>{dates.format(new Date(event.at))}</time>;
  const label = (event: ActivityEvent) => t(event.kind === 'page' && isActivitySection(event.code)
    ? sectionLabels[event.code] : actions[event.code] || 'Әрекет тіркелді');
  return <section className="social-page admin-panel owner-analytics">
    <header className="admin-header"><h1>{t('Сайттағы әрекеттер')}</h1><p>{t('Аккаунттың соңғы әрекеті мен соңғы ашқан бөлімі. Уақыт Астана бойынша көрсетілген.')}</p></header>
    <AnalyticsNav active="activity" language={lang} />
    <nav className="activity-roles" aria-label={t('Аккаунт түрі')}>
      {(['admin', 'user'] as const).map(key => <Link key={key} prefetch={false} aria-current={key === role ? 'page' : undefined}
        href={'/owner/activity?role=' + key}>{t(key === 'admin' ? 'Әкімшілер' : 'Пайдаланушылар')}</Link>)}
    </nav>
    {people.length === 0 && <p className="card admin-empty">{t(pageNumber === 1 ? 'Бұл топта аккаунт жоқ.' : 'Бұл бетте аккаунт жоқ.')}</p>}
    {people.map(person => {
      const action = person.events.find(e => e.kind === 'action'), page = person.events.find(e => e.kind === 'page');
      return <article className="card admin-detail" key={person.id}>
        <h2><Link className="social-text-link" href={'/admin/users?target=' + encodeURIComponent(person.id)}>{person.handle}</Link></h2>
        <dl className="activity-steps">
          {([[t('Соңғы әрекеті'), action], [t('Соңғы ашқан бөлімі'), page]] as const).map(([heading, event]) =>
            <div key={heading}><dt>{heading}</dt><dd>{event ? <>{label(event)}<small>{when(event)}</small></> : t('Әзірге дерек жоқ')}</dd></div>)}
        </dl>
        {person.openReports > 0 && <p>{t('Ашық шағымдары: {open}. Қосымша мәлімет күтілуде: {waiting}.', { open: person.openReports, waiting: person.needsDetails })}</p>}
        {person.events.length > 0 && <details className="admin-tools"><summary>{t('Әрекеттер тарихы')}</summary>
          <ol className="activity-history">{person.events.map((e, index) => <li key={index}>
            <span>{e.kind === 'page' ? t('Бөлім ашылды: {name}', { name: label(e) }) : label(e)}</span>{when(e)}
          </li>)}</ol>
        </details>}
      </article>;
    })}
    {(pageNumber > 1 || rows.length > accountsPerPage) && <nav className="admin-section-nav" aria-label={t('Аккаунт беттері')}>
      {pageNumber > 1 && <Link href={pageHref(pageNumber - 1)} prefetch={false}>{t('Алдыңғы бет')}</Link>}
      {rows.length > accountsPerPage && <Link href={pageHref(pageNumber + 1)} prefetch={false}>{t('Келесі бет')}</Link>}
    </nav>}
    <p className="muted">{t('Әр аккаунттың соңғы 20 әрекеті мен 20 бөлім ауысуы сақталады. Бөлімдер осы жаңартудан бастап тіркеледі.')}</p>
  </section>;
}
