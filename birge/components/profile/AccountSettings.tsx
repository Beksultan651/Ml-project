import Link from 'next/link';
import LanguagePicker from '@/components/LanguagePicker';
import { useLanguage } from '@/components/LanguageProvider';
import { Download, KeyRound, LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useBirge } from '@/components/AppProvider';
import type { UserProfile } from '@/lib/types';

export function AccountSettings({ profile }: { profile: UserProfile }) {
  const { t } = useLanguage();
  const { data } = useBirge();
  function exportData() {
    if (!data) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: data.profile,
      listings: data.listings.filter(listing => listing.ownerId === data.profile.id),
      reports: data.reports,
      accountActivity: data.accountActivity ?? [],
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `birge-account-${data.profile.handle.replace(/^@/, '')}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return <div className="social-page">
    <div className="social-heading"><div><h1>{t('Аккаунт баптаулары')}</h1><p>{profile.name} · {profile.handle}</p></div><Link className="button soft" href="/profile">{t('Профильге оралу')}</Link></div>
    <section className="card panel"><h2>{t('Интерфейс тілі')}</h2><LanguagePicker /></section>
    <section className="card panel"><h2>{t('Кіру нөмірі')}</h2><p>{profile.phone || t('Нөмір байланыстырылмаған')}</p></section>
    <section className="card panel"><h2>{t('Құпиясөзді өзгерту')}</h2><ChangePasswordForm /></section>
    <section className="card panel"><h2>{t('Қауіпсіздік және деректер')}</h2>
      <p>{t('Белсенді браузер сеансы: {count}', { count: String(data?.activeSessions ?? 1) })}</p>
      <p>{t('Аккаунттың соңғы әрекеттері жеке қауіпсіздік тарихы ретінде сақталады.')}</p>
      <button className="button soft" type="button" onClick={exportData}><Download size={18} />{t('Жеке деректерді жүктеп алу')}</button>
    </section>
    <section className="card panel"><h2>{t('Соңғы аккаунт әрекеттері')}</h2>
      {(data?.accountActivity?.length ?? 0) === 0 ? <p>{t('Әлі әрекет тарихы жоқ.')}</p> :
        <ul>{data?.accountActivity?.slice(0, 12).map((event, index) =>
          <li key={`${event.at}-${event.code}-${index}`}><strong>{t(event.code)}</strong> · <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time></li>
        )}</ul>}
    </section>
    <section className="card panel"><h2>{t('Аккаунттан шығу')}</h2><p>{t('Осы браузердегі кіру сеансы жабылады. Қайта кіру үшін телефон нөміріңіз бен құпиясөзіңізді енгізіңіз.')}</p><ProfileSignOut /></section>
  </div>;
}

function ChangePasswordForm() {
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (nextPassword !== confirmPassword) {
      setError('Құпиясөздер сәйкес келмейді.');
      return;
    }
    setBusy(true); setError(''); setSaved(false);
    try {
      const response = await fetch('/api/phone/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, nextPassword }),
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'Құпиясөзді өзгерту мүмкін болмады.');
      setCurrentPassword(''); setNextPassword(''); setConfirmPassword('');
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Құпиясөзді өзгерту мүмкін болмады.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="draft auth-form" onSubmit={submit}>
    <label>{t('Қазіргі құпиясөз')}<input type="password" autoComplete="current-password" required minLength={6} maxLength={128} value={currentPassword} disabled={busy} onChange={e => setCurrentPassword(e.target.value)} /></label>
    <label>{t('Жаңа құпиясөз')}<input type="password" autoComplete="new-password" required minLength={6} maxLength={128} placeholder={t('Кемінде 6 таңба')} value={nextPassword} disabled={busy} onChange={e => setNextPassword(e.target.value)} /></label>
    <label>{t('Жаңа құпиясөзді қайталаңыз')}<input type="password" autoComplete="new-password" required minLength={6} maxLength={128} value={confirmPassword} disabled={busy} onChange={e => setConfirmPassword(e.target.value)} /></label>
    {error && <p className="social-error" role="alert">{t(error)}</p>}
    {saved && <p className="auth-success" role="status">{t('Құпиясөз сәтті жаңартылды.')}</p>}
    <button className="button soft" type="submit" disabled={busy || currentPassword.length < 6 || nextPassword.length < 6 || confirmPassword.length < 6}>
      <KeyRound size={17} />{busy ? t('Сақталуда…') : t('Құпиясөзді сақтау')}
    </button>
  </form>;
}

function ProfileSignOut() {
  const { t } = useLanguage();
  const { authenticate } = useBirge();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function signOut() {
    if (busy) return;
    setBusy(true); setError('');
    try { await authenticate({ action: 'logout', data: {} }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Аккаунттан шығу мүмкін болмады.'); }
    finally { setBusy(false); }
  }
  return <div className="profile-signout"><button className="button soft profile-signout-button" type="button" disabled={busy} onClick={() => void signOut()}><LogOut size={19} />{busy ? t('Шығуда…') : t('Аккаунттан шығу')}</button>{error && <p className="social-error" role="alert">{t(error)}</p>}</div>;
}
