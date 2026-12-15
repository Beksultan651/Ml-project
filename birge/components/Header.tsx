'use client';

import { useLanguage } from '@/components/LanguageProvider';
import LanguagePicker from '@/components/LanguagePicker';
import { bugReportPath } from '@/lib/bug-reports';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bug, HeartHandshake, House, LogOut, MapPin, MessageCircle, Moon, Plus, Search, ShieldCheck, Sun, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import Brand from './Brand';
import NotificationMenu from './NotificationMenu';
import { useBirge } from './AppProvider';

const links: [string, string, LucideIcon][] = [
  ['/', 'Басты бет', House], ['/board', 'Іздеу', Search],
  ['/chats', 'Хабарламалар', MessageCircle], ['/profile', 'Профиль', UserRound],
  [bugReportPath, 'Ақаулар', Bug],
];

function Publish() {
  const { t } = useLanguage();
  const { data } = useBirge();
  if (data?.profile.blocked) return null;
  return <Link href="/create" aria-label={t("Жариялау")} className="button primary"><Plus size={20} />{t("Жариялау")}</Link>;
}

export default function Header() {
  const { t } = useLanguage();
  const path = usePathname() ?? '';
  const { data, error, outdated, refresh, authenticate } = useBirge();
  const [dark, setDark] = useState(false);
  const [signingOut, setSigningOut] = useState(false), [logoutError, setLogoutError] = useState('');
  const messages = data?.conversations.reduce((total, item) => total + item.unread, 0) ?? 0;
  const admin = data?.profile.role === 'admin' && !data.profile.blocked;
  const reports = data?.reports?.filter(item => item.status === 'open').length ?? 0;
  useEffect(() => {
    let theme: string | null = null;
    try { theme = localStorage.getItem('birge.theme'); } catch {}
    const enabled = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(enabled); document.documentElement.classList.toggle('dark', enabled);
  }, []);
  function toggleTheme() {
    document.documentElement.classList.toggle('dark', !dark);
    try { localStorage.setItem('birge.theme', !dark ? 'dark' : 'light'); } catch {}
    setDark(!dark);
  }
  async function signOut() {
    setSigningOut(true); setLogoutError('');
    try { await authenticate({ action: 'logout', data: {} }); }
    catch (failure) { setLogoutError(failure instanceof Error ? failure.message : 'Аккаунттан шығу мүмкін болмады.'); }
    finally { setSigningOut(false); }
  }
  if (!data) return <header className="topbar bug-report-guest">
    <Brand />
    <div className="tools">
      <LanguagePicker />
      <Link href="/" className="button soft">{t('Кіру')}</Link>
    </div>
  </header>;

  return <>
    <a className="skip-link" href="#content">{t("Мазмұнға өту")}</a>
    <aside className="rail">
      <Brand />
      <div className="motto">{t("ЖАҚСЫЛЫҚҚА БІР ҚАДАМ")}</div>
      <nav className={admin ? 'has-admin' : undefined} aria-label={t("Негізгі мәзір")}>{links.map(([url, label, Icon]) => (
        <Link key={url} href={url} aria-current={path === url ? 'page' : undefined}><Icon /><span className={url === '/chats' ? 'nav-label-long' : undefined}>{t(label)}</span>{url === '/chats' && <span className="nav-label-short">{t("Чаттар")}</span>}{url === '/chats' && messages > 0 && <span className="nav-count">{messages}</span>}</Link>
      ))}{admin && <Link className="admin-nav" href="/admin" aria-label={t("Әкімші панелі")} aria-current={path === '/admin' || path.startsWith('/admin/') ? 'page' : undefined}><ShieldCheck size={21} />{t("Басқару")}{reports > 0 && <span className="nav-count">{reports}</span>}</Link>}</nav>
      <Publish />
      <div className="trust"><HeartHandshake size={32} /><strong>{t("Сенімнен басталады")}</strong>
        <small>{t("Кездесуге қоғамдық орын таңда. Жеке деректеріңді ашық жариялама.")}</small></div>
    </aside>
    <header className="topbar">
      <Brand /><div className="location"><MapPin size={20} /><b>{data?.profile.city || t('Астана')}</b><span>{t("/ Жақсылық жаныңда")}</span></div>
      <div className="tools">
        <NotificationMenu admin={admin} reports={reports} />
        <LanguagePicker />
        <button className="circle" aria-label={dark ? t('Жарық тақырып') : t('Қараңғы тақырып')} aria-pressed={dark} onClick={toggleTheme}>{dark ? <Sun size={21} /> : <Moon size={21} />}</button>
        <Publish />
        <button className="button soft logout-button" type="button" aria-label={t("Аккаунттан шығу")} disabled={signingOut} onClick={() => void signOut()}><LogOut size={19} /><span>{signingOut ? t('Шығуда…') : t('Шығу')}</span></button>
      </div>
    </header>
    {logoutError && <div className="connection-error logout-error" role="alert">{t(logoutError)}</div>}
    {error && <div className="connection-error" role="alert"><span>{t(error)}</span><button onClick={() => void refresh()}>{t(outdated ? 'Бетті жаңарту' : 'Қайталау')}</button></div>}
    {data?.profile.blocked && <div className="connection-error account-blocked" role="alert"><strong>{t("Аккаунтыңыз бұғатталған.")}</strong><span>{data.profile.blockReason} {t("Жариялау, хат жазу және басқа әрекеттер уақытша тоқтатылды.")}</span></div>}
  </>;
}
