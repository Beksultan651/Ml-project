'use client';

import { useLanguage } from '@/components/LanguageProvider';
import LanguagePicker from '@/components/LanguagePicker';
import Link from 'next/link';
import { bugReportPath } from '@/lib/bug-reports';
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import Brand from '@/components/Brand';

type Mode = 'login' | 'register';

async function api(path: 'login' | 'register', body: object) {
  const response = await fetch('/api/phone/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) throw new Error(
    typeof data?.error === 'string' ? data.error : 'Серверден жауап келмеді. Қосылымды тексеріп, қайталаңыз.'
  );
  return data;
}

type Props = {
  loading: boolean;
  connectionError: string;
  outdated: boolean;
  refresh: () => Promise<void>;
  onVerified: () => Promise<void>;
};

export default function AuthScreen({ loading, connectionError, outdated, refresh, onVerified }: Props) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let theme: string | null = null;
    try { theme = localStorage.getItem('birge.theme'); } catch {}
    document.documentElement.classList.toggle('dark', theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setError('');
    setConfirmPassword('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (mode === 'register' && password !== confirmPassword) {
      setError('Құпиясөздер сәйкес келмейді.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (signedIn) {
        await onVerified();
      } else {
        const result = mode === 'register'
          ? await api('register', { phone: phone.trim(), password, ...(name.trim() ? { name: name.trim() } : {}) })
          : await api('login', { phone: phone.trim(), password });
        if (result.ok !== true) throw new Error('Кіру мүмкін болмады. Қайталап көріңіз.');
        setSignedIn(true);
        setPassword('');
        setConfirmPassword('');
        await onVerified();
      }
    } catch (failure) {
      setError(
        failure instanceof TypeError
          ? 'Серверге қосылу мүмкін болмады. Интернетті тексеріңіз.'
          : failure instanceof Error ? failure.message : 'Сұрау орындалмады. Қайталап көріңіз.'
      );
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell" id="content">
    <div className="auth-brand"><Brand /><LanguagePicker /></div>
    <section className="card auth-card" aria-labelledby="auth-title">
      <div className="auth-intro">
        <h1 id="auth-title">{signedIn ? t('Кіру сәтті орындалды') : mode === 'login' ? t('Аккаунтқа кіру') : t('Тіркелу')}</h1>
        <p>{signedIn
          ? t('Аккаунтыңыз ашылып жатыр.')
          : mode === 'login'
            ? t('Телефон нөміріңіз бен құпиясөзіңізді енгізіңіз.')
            : t('Жаңа аккаунт ашу үшін телефон нөміріңіз бен құпиясөз ойлап табыңыз.')}</p>
      </div>
      {loading ? <p role="status">{t('Аккаунт тексерілуде…')}</p> : connectionError && (!signedIn || outdated) ? <div className="auth-unavailable">
        <p className="social-error" role="alert">{t(connectionError)}</p>
        <button className="button soft" type="button" onClick={() => void refresh()}>{t(outdated ? 'Бетті жаңарту' : 'Қайта тексеру')}</button>
      </div> : <>
        {!signedIn && <div className="auth-tabs" role="tablist" aria-label={t('Кіру тәсілі')}>
          <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => switchMode('login')}>{t('Кіру')}</button>
          <button type="button" aria-pressed={mode === 'register'} disabled={busy} onClick={() => switchMode('register')}>{t('Тіркелу')}</button>
        </div>}
        <form className="draft auth-form" onSubmit={submit}>
          {!signedIn && <>
            {mode === 'register' && <label>{t('Аты-жөні')}
              <input name="name" type="text" autoComplete="name" maxLength={60} placeholder={t('Мысалы, Әлия')} value={name} disabled={busy} onChange={e => setName(e.target.value)} />
            </label>}
            <label>{t('Телефон нөмірі')}
              <input autoFocus name="phone" type="tel" autoComplete="tel" dir="ltr" required maxLength={40} placeholder="+7 700 000 00 00" value={phone} disabled={busy} onChange={e => setPhone(e.target.value)} />
            </label>
            <label>{t('Құпиясөз')}
              <span className="auth-password-field">
                <input name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={6} maxLength={128} placeholder={t('Кемінде 6 таңба')} value={password} disabled={busy} onChange={e => setPassword(e.target.value)} />
                <button type="button" className="auth-eye" aria-label={showPassword ? t('Құпиясөзді жасыру') : t('Құпиясөзді көрсету')} onClick={() => setShowPassword(v => !v)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            {mode === 'register' && <label>{t('Құпиясөзді қайталаңыз')}
              <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={6} maxLength={128} placeholder={t('Құпиясөзді қайта енгізіңіз')} value={confirmPassword} disabled={busy} onChange={e => setConfirmPassword(e.target.value)} />
            </label>}
          </>}
          {error && <p className="social-error" role="alert">{t(error)}</p>}
          <button className="button primary" type="submit" disabled={busy || (!signedIn && (!phone.trim() || password.length < 6 || (mode === 'register' && confirmPassword.length < 6)))}>
            {busy ? t('Күте тұрыңыз…') : signedIn ? t('Аккаунтты ашу') : mode === 'login' ? t('Кіру') : t('Тіркелу және кіру')}
          </button>
        </form>
      </>}
      <Link className="auth-bug-report" href={bugReportPath}>{t('Ақау өтінімдерін жіктеу')}</Link>
    </section>
  </main>;
}
