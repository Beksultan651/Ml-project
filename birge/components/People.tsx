'use client';

import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { useRouter } from 'next/navigation';
import { MessageCircle, Search, Sparkles, UserCheck, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from './Avatar';
import { useBirge } from './AppProvider';

export { Avatar } from './Avatar';

export default function People() {
  const { t, locale } = useLanguage();
  const { data, loading, error: connectionError, mutate, refresh } = useBirge();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [onlyFollowing, setOnlyFollowing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function follow(id: string, enabled: boolean) {
    setBusy(id); setError('');
    try { await mutate({ action: 'follow', data: { id, enabled } }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Жазылуды өзгерту мүмкін болмады.'); }
    finally { setBusy(''); }
  }
  async function message(id: string) {
    setBusy(id); setError('');
    try {
      const result = await mutate({ action: 'conversation', data: { members: [id] } });
      if (!result.id) throw new Error('Чат ашылмады. Қайта көріңіз.');
      router.push(`/chats?conversation=${encodeURIComponent(result.id)}`);
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Чатты ашу мүмкін болмады.'); }
    finally { setBusy(''); }
  }

  if (!data) return <><h1>{t('Адамдарды табу')}</h1><section className="card social-empty">
    {loading ? <p role="status">{t('Адамдар жүктелуде…')}</p> : <><p role="alert">{t(connectionError || 'Адамдар тізімі жүктелмеді.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайта жүктеу')}</button></>}
  </section></>;
  const normalized = query.trim().toLocaleLowerCase(locale);
  const people = [data.profile, ...data.people.filter(person => person.id !== data.profile.id)].filter(person =>
    !person.deleted && (!onlyFollowing || person.followed) && `${person.name} ${person.handle} ${person.city}`.toLocaleLowerCase(locale).includes(normalized));

  return <div className="social-page">
    <header className="social-heading"><div><h1>{t('Адамдарды табу')}</h1><p>{t('Ортақ қызығушылығы бар жандармен байланыс.')}</p></div><Users size={32} /></header>
    <div className="social-search-bar">
      <label className="social-search"><Search size={20} /><span className="social-sr-only">{t('Аты, @аты немесе қала бойынша іздеу')}</span><input type="search" placeholder={t('Аты, @аты немесе қаласы')} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className={`button ${onlyFollowing ? 'primary' : 'soft'}`} aria-pressed={onlyFollowing} onClick={() => setOnlyFollowing(value => !value)}><UserCheck size={18} />{t('Жазылғандарым')}</button>
    </div>
    {(error || connectionError) && <p className="social-error" role="alert">{t(error || connectionError)}</p>}
    <small role="status">{t('{count} адам табылды', { count: people.length })}</small>
    {people.length ? <div className="people-grid">{people.map(person => <article key={person.id} className="card social-person">
      <Link className="social-person-title" href={person.id === data.profile.id ? '/profile' : `/profile?user=${encodeURIComponent(person.id)}`}>
        <Avatar person={person} /><div><h2>{person.name}</h2><small>{person.handle} · {person.city}</small></div>
      </Link>
      <div className="social-person-tags">
        <span className={`trust-mini-pill trust-${person.trustScore.level}`} title={t('Сенім индексі (ML)')}><Sparkles size={12} />{person.trustScore.percent}%</span>
        {person.id === data.profile.id && <span className="social-tag">{t('Мен')}</span>}{person.isDemo && <span className="social-tag">{t('Үлгі')}</span>}{person.role === 'admin' && <span className="social-tag">{t('Әкімші')}</span>}{person.blocked && <span className="social-tag">{t('Бұғатталған')}</span>}
      </div>
      <p className="social-person-bio">{person.bio || t('Өзі туралы әлі жазбаған.')}</p>
      <small>{t('{followers} оқырман · {following} жазылым', { followers: person.followers, following: person.following })}</small>
      <div className="quick">{person.id === data.profile.id ? <Link className="button soft" href="/profile">{t('Менің профилім')}</Link> : <>
        <button className={`button ${person.followed ? 'soft' : 'primary'}`} disabled={Boolean(busy) || data.profile.blocked || (person.blocked && !person.followed)} aria-pressed={person.followed} onClick={() => void follow(person.id, !person.followed)}>{person.followed ? <UserCheck size={18} /> : <UserPlus size={18} />}{busy === person.id ? t('Күте тұрыңыз…') : person.followed ? t('Жазылдым') : t('Жазылу')}</button>
        <button className="button soft" disabled={Boolean(busy) || data.profile.blocked || person.blocked} onClick={() => void message(person.id)}><MessageCircle size={18} />{t('Хат жазу')}</button>
      </>}</div>
    </article>)}</div> : <section className="card social-empty"><Users size={32} /><h2>{t('Адам табылмады')}</h2><p>{onlyFollowing ? t('Жазылған адамдарды табу үшін сүзгіні немесе іздеу сөзін өзгертіңіз.') : t('Басқа ат, @аты немесе қаланы іздеп көріңіз.')}</p><button className="button soft" onClick={() => { setQuery(''); setOnlyFollowing(false); }}>{t('Іздеуді тазарту')}</button></section>}
    <small>{t('«Үлгі» белгісі бар профильдер танысуға арналған. Олар автоматты түрде жауап бермейді.')}</small>
  </div>;
}
