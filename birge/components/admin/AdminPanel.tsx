'use client';

import { useLanguage } from '@/components/LanguageProvider';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ClipboardList, Flag, Search, Settings, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { useBirge } from '@/components/AppProvider';
import { Avatar } from '@/components/Avatar';
import type { Action, Listing, UserProfile } from '@/lib/types';
import { AdminAction } from './AdminAction';
import { SuspiciousAccounts } from './SuspiciousAccounts';
import { AdminFilters, useAdminFilters } from './AdminFilters';
import { ListingActions, UserActions } from './ModerationActions';
import { auditActions, auditReason, reportReason, moderationDate, reportStatuses, triageActions, triageTopics } from './moderation';
import { selectAdminRecords } from './selectAdminRecords';
import type { AdminSection } from './sections';

type AdminPanelProps = { section: AdminSection | 'overview' };

export function AdminPanel({ section }: AdminPanelProps) {
  const { t } = useLanguage();
  return <Suspense fallback={<p role="status">{t("Профиль жүктелуде…")}</p>}><AdminContent section={section} /></Suspense>;
}

function AdminContent({ section }: AdminPanelProps) {
  const { t, locale } = useLanguage();
  const { data, loading, error, mutate, refresh } = useBirge();
  const router = useRouter();
  const controls = useAdminFilters(section);
  const { tab, target, listHref, href, filters } = controls;
  const [notice, setNotice] = useState('');
  useEffect(() => { setNotice(''); }, [tab, target]);

  if (!data) return <><h1>{t("Профиль")}</h1><section className="card social-empty">{loading ? <p role="status">{t("Профиль жүктелуде…")}</p> : <><p role="alert">{error ? t(error) : t("Профиль жүктелмеді.")}</p><button className="button soft" onClick={() => void refresh()}>{t("Қайта жүктеу")}</button></>}</section></>;
  if (data.profile.role !== 'admin' || data.profile.blocked) return <section className="card social-empty"><ShieldCheck size={32} /><h1>{t("Бұл бөлімге қолжетімділік жоқ")}</h1><p>{t("Басқару панелі әкімшілерге арналған.")}</p><Link className="button soft" href="/profile">{t("Профильге оралу")}</Link></section>;
  const moderation = data.moderation;
  if (!moderation) return <section className="card social-empty"><h1>{t("Басқару панелі")}</h1><p role="alert">{error ? t(error) : t("Басқару деректері жүктелмеді.")}</p><button className="button soft" disabled={loading} onClick={() => void refresh()}>{t("Қайталау")}</button></section>;
  const users = moderation.users, listings = moderation.listings, reports = data.reports;
  const { byId, name, profileHref, logTarget, selectedUsers, selectedListings, selectedReports, selectedLog } = selectAdminRecords(moderation, reports, filters, locale, t);
  const spamReviews = moderation.spamReviews || {};
  const openCount = reports.filter(report => report.status === 'open').length;
  const entries = [
    { id: 'reports', title: t("Шағымдар"), text: t("Келген өтініштерді қарау"), count: openCount, Icon: Flag },
    { id: 'listings', title: t("Жарияланымдар"), text: t("Жарияланымдарды басқару"), count: listings.length, Icon: ClipboardList },
    { id: 'users', title: t("Пайдаланушылар"), text: t("Аккаунттарды басқару"), count: users.length, Icon: Users },
    { id: 'suspicious', title: t("Күдікті тіркелулер"), text: t("Тіркелу шегіне жеткен желілер"), count: moderation.suspicious.length, Icon: ShieldAlert },
    { id: 'log', title: t("Әрекеттер журналы"), text: t("Өзгерістер тарихы"), count: moderation.log.length, Icon: ShieldCheck },
  ];
  const current = entries.find(entry => entry.id === tab);
  const selectedUser = users.find(person => person.id === target), selectedListing = listings.find(listing => listing.id === target), selectedReport = reports.find(report => report.id === target);
  const missing = target && (tab === 'users' ? !selectedUser : tab === 'listings' ? !selectedListing : tab === 'reports' ? !selectedReport : false);
  const count = tab === 'users' ? selectedUsers.length : tab === 'listings' ? selectedListings.length : tab === 'reports' ? selectedReports.length : selectedLog.length;
  async function act(command: Action, success: string) {
    setNotice(''); await mutate(command); setNotice(success);
    if (command.action === 'deleteListing' && tab === 'listings' && target === command.data.id) router.replace(listHref);
  }
  function userStatus(person: UserProfile) { return <span className={`admin-status ${person.deleted ? 'removed' : person.blocked ? 'blocked' : 'visible'}`}>{person.deleted ? t("Жойылған") : person.blocked ? t("Бұғатталған") : t("Белсенді")}</span>; }
  function listingStatus(listing: Listing) {
    const owner = byId(listing.ownerId);
    return <span className={`admin-status ${listing.moderation === 'removed' ? 'removed' : owner?.blocked || owner?.deleted ? 'blocked' : 'visible'}`}>{listing.moderation === 'removed' ? t("Жасырылған") : owner?.deleted ? t("Автор жойылған") : owner?.blocked ? t("Автор бұғатталған") : listing.status === 'completed' ? t("Аяқталған") : t("Белсенді")}</span>;
  }

  const empty = <div className="card admin-empty"><Search size={24} /><h2>{t("Нәтиже табылмады")}</h2><p>{t("Іздеуді немесе сүзгілерді өзгертіңіз.")}</p></div>;
  return <div className="social-page admin-panel">
    <header className="admin-header">{tab !== 'overview' && <Link className="admin-breadcrumb" href={target ? listHref : '/admin'}><ArrowLeft size={17} />{target ? current?.title : t("Басқару панелі")}</Link>}<div><h1>{current?.title || t("Басқару панелі")}</h1>{tab === 'overview' && <small>{data.profile.name} · {data.profile.handle}</small>}</div></header>
    {tab !== 'overview' && <nav className="admin-section-nav" aria-label={t("Басқару бөлімдері")}>{entries.map(({ id, title, Icon }) => <Link key={id} href={'/admin/' + id} aria-current={tab === id ? 'page' : undefined}><Icon size={16} />{title}</Link>)}</nav>}
    {error && <div className="admin-error"><p className="social-error" role="alert">{t(error)}</p><button className="social-text-button" disabled={loading} onClick={() => void refresh()}>{t("Қайталау")}</button></div>}
    {notice && <p className="report-success" role="status"><Check size={17} />{t(notice)}</p>}
    {tab === 'overview' ? <>
      {data.analyticsOwner && <Link className="social-text-link" prefetch={false} href="/owner/usage">{t("Жеке аналитика")} <ChevronRight size={16} /></Link>}
      <div className="admin-home-metrics" aria-label={t("Басқару көрсеткіштері")}><Link href="/admin/reports?state=open"><strong>{openCount.toLocaleString(locale)}</strong><span>{t("қаралуын күткен шағым")}</span></Link><Link href="/admin/listings?state=removed"><strong>{listings.filter(listing => listing.moderation === 'removed').length.toLocaleString(locale)}</strong><span>{t("жасырылған жарияланым")}</span></Link><Link href="/admin/users?state=blocked"><strong>{users.filter(person => person.blocked && !person.deleted).length.toLocaleString(locale)}</strong><span>{t("бұғатталған аккаунт")}</span></Link></div>
      <div className="admin-entry-grid">{entries.map(({ id, title, text, count, Icon }) => <Link className="card admin-entry" key={id} href={'/admin/' + id}><Icon size={22} /><span><strong>{title}</strong><small>{text}</small></span><b>{count.toLocaleString(locale)}</b><ChevronRight size={18} /></Link>)}</div>
    </> : tab === 'suspicious' ? <SuspiciousAccounts groups={moderation.suspicious} /> : missing ? <div className="card admin-empty"><h2>{t("Нысан қолжетімсіз")}</h2><p>{t("Бұл жазба жойылған немесе сілтемесі қате.")}</p><Link className="social-text-link" href={listHref}>{t("Тізімге оралу")}</Link></div> : tab === 'users' && selectedUser ? <article className="card admin-detail" key={selectedUser.id}>
      <div className="admin-detail-heading"><div className="social-person-title"><Avatar person={selectedUser} /><div><h2>{selectedUser.name}</h2><small>{selectedUser.handle} · {selectedUser.city}</small></div></div>{userStatus(selectedUser)}</div>
      <div className="admin-detail-meta"><span>{selectedUser.role === 'admin' ? t("Әкімші") : t("Қолданушы")}{selectedUser.isDemo ? t(" · Үлгі") : ''}</span><time dateTime={selectedUser.createdAt}>{t('Тіркелді: {date}', { date: moderationDate(selectedUser.createdAt, locale) })}</time><span>{t('{followers} оқырман · {following} жазылым', { followers: selectedUser.followers.toLocaleString(locale), following: selectedUser.following.toLocaleString(locale) })}</span></div>
      {selectedUser.accountRisk !== undefined && <aside className="admin-decision">
        <strong>{t("Random Forest тәуекел бағасы")}</strong>
        <p>{t("Модельдің 6 ағаштан алған ұпайы: {score}/6. Бұл шешім емес, тек әкімші тексеруі үшін қосымша контекст.", { score: String(selectedUser.accountRisk) })}</p>
      </aside>}
      <p className="admin-text">{selectedUser.bio || t("Өзі туралы мәлімет жоқ.")}</p>{selectedUser.blockReason && <p className="moderation-notice">{t("Бұғаттау себебі:")} {selectedUser.blockReason}</p>}
      {!selectedUser.deleted && <Link className="social-text-link" href={profileHref(selectedUser.id)}>{t("Профильді ашу")}<ChevronRight size={15} /></Link>}
      {selectedUser.deleted && <p className="admin-text">{t("Кіру тоқтатылған. Профиль мен жарияланымдар жасырылған; чаттар мен шағымдар сақталған.")}</p>}
      <details className="admin-tools" key={selectedUser.id + '-' + selectedUser.deleted}><summary><Settings size={17} />{t("Әрекеттер")}</summary><UserActions person={selectedUser} own={selectedUser.id === data.profile.id} act={act} /></details>
    </article> : tab === 'listings' && selectedListing ? <article className="card admin-detail" key={selectedListing.id}>
      <div className="admin-detail-heading"><h2>{selectedListing.title}</h2>{listingStatus(selectedListing)}</div>
      <div className="admin-detail-meta"><strong>{selectedListing.price ? selectedListing.price.toLocaleString(locale) + ' ₸' : t("Тегін")}</strong><span>{selectedListing.city} · {selectedListing.district}</span><time dateTime={selectedListing.createdAt}>{moderationDate(selectedListing.createdAt, locale)}</time><Link href={profileHref(selectedListing.ownerId)}>{name(selectedListing.ownerId)} · {byId(selectedListing.ownerId)?.handle}</Link></div>
      {selectedListing.image && <img className="admin-detail-image" src={selectedListing.image} alt={selectedListing.title} />}<p className="admin-text">{selectedListing.description}</p>{selectedListing.moderationReason && <p className="moderation-notice">{t("Себебі:")} {selectedListing.moderationReason}</p>}
      {spamReviews[selectedListing.id] && <aside className="admin-decision">
        <strong>{t("Спам болуы мүмкін")}</strong>
        <p>{t("Модель мәтінді спам үлгілеріне ұқсас деп белгіледі. Жарияланымды қарап, қалдыру немесе жасыру туралы шешім қабылдаңыз.")}</p>
        <AdminAction key={spamReviews[selectedListing.id]} label={t("Тексердім, жарияланымды қалдыру")} explanation={t("Мәтін өзгерсе, модель оны қайта бағалайды.")}
          onConfirm={reason => act({ action: 'dismissListingFlag', data: { id: selectedListing.id, revision: spamReviews[selectedListing.id], reason } }, 'Спам белгісі алынды.')} />
      </aside>}
      <Link className="social-text-link" href={'/board?listing=' + encodeURIComponent(selectedListing.id)}>{t("Жарияланымды ашу")}<ChevronRight size={15} /></Link>
      <details className="admin-tools" key={selectedListing.id}><summary><Settings size={17} />{t("Әрекеттер")}</summary><ListingActions listing={selectedListing} act={act} /></details>
    </article> : tab === 'reports' && selectedReport ? <article className="card admin-detail" key={selectedReport.id}>
      <div className="admin-detail-heading"><div><small>{selectedReport.targetType === 'listing' ? t("Жарияланымға шағым") : t("Пайдаланушыға шағым")}</small><h2>{selectedReport.targetLabel}</h2></div><span className={'admin-status ' + selectedReport.status}>{t(reportStatuses[selectedReport.status])}</span></div>
      <div className="admin-detail-meta"><span>{t("Жіберген:")} <Link href={profileHref(selectedReport.reporterId)}>{name(selectedReport.reporterId)} · {byId(selectedReport.reporterId)?.handle}</Link></span><time dateTime={selectedReport.createdAt}>{moderationDate(selectedReport.createdAt, locale)}</time></div>
      <strong>{reportReason(selectedReport.reason, t)}</strong>{selectedReport.details && <p className="admin-text">{selectedReport.details}</p>}
      {selectedReport.clarification && <div><strong>{t('Шағым иесінің қосымша мәліметі')}</strong><p className="admin-text">{selectedReport.clarification}</p></div>}
      {selectedReport.triage && <section className="admin-report-assessment" aria-label={t('Агент бағасы')}>
        <strong>{t('Агент бағасы')}</strong>
        <span>{t(triageTopics[selectedReport.triage.topic])}</span>
        <span className={'admin-status ' + (selectedReport.triage.priority === 'urgent' ? 'blocked' : 'dismissed')}>{t(selectedReport.triage.priority === 'urgent' ? 'Шұғыл' : 'Қалыпты')}</span>
        <small>{t(triageActions[selectedReport.triage.action])}</small>
        {selectedReport.triage.action === 'duplicate' && selectedReport.triage.relatedId && <Link className="social-text-link" href={href(selectedReport.triage.relatedId)}>{t('Бұрынғы шағымды ашу')}<ChevronRight size={15} /></Link>}
      </section>}
      <div className="admin-target-links"><Link className="social-text-link" href={'/admin/' + (selectedReport.targetType === 'listing' ? 'listings' : 'users') + '?target=' + encodeURIComponent(selectedReport.targetId)}>{t("Шағым нысанын қарау")}<ChevronRight size={15} /></Link>{selectedReport.targetType === 'listing' && <Link className="social-text-link" href={profileHref(selectedReport.targetUserId)}>{t("Автордың профилі")}<ChevronRight size={15} /></Link>}</div>
      {selectedReport.status === 'open' ? <details className="admin-tools"><summary><ShieldCheck size={17} />{t("Шешім қабылдау")}</summary><div className="admin-actions"><AdminAction key={selectedReport.id + '-resolve'} label={t("Шағымды шешу")} explanation={t("Қандай шара қолданылғанын түсіндіріңіз. Жауап шағым жіберген адамға көрсетіледі.")} onConfirm={resolution => act({ action: 'resolveReport', data: { id: selectedReport.id, status: 'resolved', resolution } }, 'Шағым шешілді.')} /><AdminAction key={selectedReport.id + '-dismiss'} label={t("Қабылдамау")} explanation={t("Себебін жазыңыз. Түсіндірме шағым жіберген адамға көрсетіледі.")} onConfirm={resolution => act({ action: 'resolveReport', data: { id: selectedReport.id, status: 'dismissed', resolution } }, 'Шағым қабылданбады.')} /></div></details>
        : <div className="admin-decision"><strong>{t("Әкімшінің жауабы")}</strong><p>{selectedReport.resolution}</p><small>{name(selectedReport.reviewedBy)} · <time dateTime={selectedReport.resolvedAt}>{moderationDate(selectedReport.resolvedAt, locale)}</time></small></div>}
    </article> : <section className="admin-section" aria-label={current?.title}>
      {tab === 'listings' && filters.state !== 'spam' && Object.keys(spamReviews).length > 0 && <Link className="social-text-link" href="/admin/listings?state=spam"><ShieldAlert size={16} />{t('Спамға тексеру ({count})', { count: Object.keys(spamReviews).length.toLocaleString(locale) })}</Link>}
      <AdminFilters controls={controls} title={current?.title} count={count} users={users} reports={reports} />
      {tab === 'users' ? selectedUsers.length ? <div className="card admin-list">{selectedUsers.map(person => <Link className="admin-row" key={person.id} href={href(person.id)}><Avatar person={person} /><span className="admin-row-main"><strong>{person.name}</strong><small>{person.handle} · {person.city}</small></span><span className="admin-row-meta">{userStatus(person)}{person.role === 'admin' && <small>{t("Әкімші")}</small>}<ChevronRight size={17} /></span></Link>)}</div> : empty
        : tab === 'listings' ? selectedListings.length ? <div className="card admin-list">{selectedListings.map(listing => <Link className="admin-row" key={listing.id} href={href(listing.id)}><ClipboardList size={21} /><span className="admin-row-main"><strong>{listing.title}</strong><small>{name(listing.ownerId)} · {moderationDate(listing.createdAt, locale)}</small></span><span className="admin-row-meta">{spamReviews[listing.id] && <small>{t("Спам болуы мүмкін")}</small>}{listingStatus(listing)}<ChevronRight size={17} /></span></Link>)}</div> : empty
          : tab === 'reports' ? selectedReports.length ? <div className="card admin-list">{selectedReports.map(report =>
            <Link className="admin-row" key={report.id} href={href(report.id)} data-priority={report.triage?.priority} data-triage-action={report.triage?.action}>
              <Flag size={21} /><span className="admin-row-main"><strong>{report.targetLabel}</strong>
                <small>{report.targetType === 'listing' ? t("Жарияланым") : t("Пайдаланушы")} · {reportReason(report.reason, t)}</small>
                <small>{name(report.reporterId)} · {moderationDate(report.createdAt, locale)}</small>
                {report.triage && <small>{t(triageActions[report.triage.action])}</small>}
              </span>
              <span className="admin-row-meta">
                {report.triage?.priority === 'urgent' && report.status === 'open' && <span className="admin-status blocked">{t('Шұғыл')}</span>}
                <span className={'admin-status ' + report.status}>{t(reportStatuses[report.status])}</span><ChevronRight size={17} />
              </span>
            </Link>)}</div> : empty
            : selectedLog.length ? <ol className="card admin-list admin-log">{selectedLog.map(entry => { const target = logTarget(entry); return <li className="admin-log-row" key={entry.id}><div className="admin-record-heading"><strong>{t(auditActions[entry.action] || entry.action)}</strong><time dateTime={entry.createdAt}>{moderationDate(entry.createdAt, locale)}</time></div><p className="admin-text">{auditReason(entry, t)}</p><div className="admin-detail-meta"><Link href={profileHref(entry.actorId)}>{name(entry.actorId)}</Link>{target.href ? <Link href={target.href}>{target.label}</Link> : <span>{target.label}</span>}</div></li>; })}</ol> : empty}
    </section>}
  </div>;
}
