'use client';

import { useLanguage } from '@/components/LanguageProvider';
import LanguagePicker from '@/components/LanguagePicker';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Brand from '@/components/Brand';

type Channel = 'telegram' | 'whatsapp';
type Availability = Record<Channel, boolean>;
type Challenge = { id: string; channel: Channel; telegramUrl?: string; expiresIn?: number };
const channels = ['telegram', 'whatsapp'] as const;
const labels = { telegram: 'Telegram', whatsapp: 'WhatsApp' };

async function api(path: string, body?: object) {
  const response = await fetch('/api/phone/' + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    credentials: 'same-origin', cache: 'no-store',
  } : { credentials: 'same-origin', cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) throw new Error(
    typeof data?.error === 'string' ? data.error : 'Серверден жауап келмеді. Қосылымды тексеріп, қайталаңыз.'
  );
  return data;
}

type Props = {
  loading: boolean;
  connectionError: string;
  refresh: () => Promise<void>;
  onVerified: () => Promise<void>;
};

export default function AuthScreen({ loading, connectionError, refresh, onVerified }: Props) {
  const { t } = useLanguage();
  const [available, setAvailable] = useState<Availability | null>(null);
  const [preferred, setPreferred] = useState<Channel>('telegram');
  const [checking, setChecking] = useState(false);
  const [phone, setPhone] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const [channelError, setChannelError] = useState('');
  const channel = available?.[preferred] ? preferred : channels.find(item => available?.[item]);

  const checkChannels = useCallback(async () => {
    setChecking(true);
    try {
      const result = await api('channels');
      setAvailable({ telegram: result.telegram === true, whatsapp: result.whatsapp === true });
      setChannelError('');
    } catch {
      setChannelError('Код жіберу арналары жүктелмеді. Қосылымды тексеріп, қайталаңыз.');
    } finally { setChecking(false); }
  }, []);

  useEffect(() => {
    let theme: string | null = null;
    try { theme = localStorage.getItem('birge.theme'); } catch {}
    document.documentElement.classList.toggle('dark', theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    void checkChannels();
  }, [checkChannels]);

  useEffect(() => {
    if (!challenge?.expiresIn) return;
    const timer = setTimeout(() => setExpired(true), challenge.expiresIn * 1000);
    return () => clearTimeout(timer);
  }, [challenge]);

  function reset() {
    setChallenge(null); setExpired(false); setVerified(false); setCode(''); setError('');
    void checkChannels();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (verified) {
        await onVerified();
      } else if (challenge) {
        const result = await api('verify', { challengeId: challenge.id, code });
        if (result.ok !== true) throw new Error('Код расталмады. Хабарламадағы кодты тексеріңіз.');
        setVerified(true); setCode('');
        await onVerified();
      } else {
        if (!channel) return;
        const result = await api('request', { phone: phone.trim(), channel });
        if (typeof result.challengeId !== 'string' || !result.challengeId) throw new Error('Код сұрату мүмкін болмады. Қайталап көріңіз.');
        const telegramUrl = typeof result.telegramUrl === 'string' && /^https:\/\/t\.me\//i.test(result.telegramUrl) ? result.telegramUrl : undefined;
        setChallenge({ id: result.challengeId, channel, telegramUrl, expiresIn: Number(result.expiresIn) || undefined });
        setExpired(false); setCode('');
      }
    } catch (failure) {
      setError(failure instanceof TypeError ? 'Серверге қосылу мүмкін болмады. Интернетті тексеріңіз.' : failure instanceof Error ? failure.message : 'Сұрау орындалмады. Қайталап көріңіз.');
    } finally { setBusy(false); }
  }

  return <main className="auth-shell" id="content">
    <div className="auth-brand"><Brand /><LanguagePicker /></div>
    <section className="card auth-card" aria-labelledby="auth-title">
      <div className="auth-intro"><h1 id="auth-title">{verified ? t('Нөміріңіз расталды') : challenge ? t('Растау кодын енгізіңіз') : t('Телефон арқылы кіру')}</h1>
        <p>{verified ? t('Аккаунтыңыз ашылып жатыр.') : challenge ? phone + ' · ' + labels[challenge.channel] : t('Нөміріңізді енгізіп, кодты қай мессенджерден алатыныңызды таңдаңыз. Алғаш кіргенде аккаунт ашылады.')}</p></div>
      {loading ? <p role="status">{t("Аккаунт тексерілуде…")}</p> : connectionError && !challenge ? <div className="auth-unavailable">
        <p className="social-error" role="alert">{t(connectionError)}</p><button className="button soft" type="button" onClick={() => void refresh()}>{t("Қайта тексеру")}</button>
      </div> : <form className="draft auth-form" onSubmit={submit}>
        {verified ? null : challenge ? <>
          {challenge.telegramUrl && !expired && <>
            <p id="telegram-instructions">{t("Ботта Start басып, «Өз нөмірімді жіберу» батырмасын таңдаңыз. Келген кодты осында енгізіңіз.")}</p>
            <a className="button soft" href={challenge.telegramUrl} target="_blank" rel="noopener noreferrer" aria-describedby="telegram-instructions">{t("Telegram ботын ашу ↗")}</a>
          </>}
          {expired ? <p role="status">{t("Кодтың мерзімі аяқталды. Жаңа код сұратыңыз.")}</p> :
            <label>{t("Бір реттік код")}<input autoFocus name="code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required pattern="[0-9]{6}" maxLength={6} placeholder="000000" disabled={busy} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label>}
        </> : <>
          <label>{t("Телефон нөмірі")}<input name="phone" type="tel" autoComplete="tel" dir="ltr" required maxLength={40} placeholder="+7 700 000 00 00" value={phone} disabled={busy} onChange={e => setPhone(e.target.value)} /></label>
          <fieldset className="auth-channels"><legend>{t("Код алатын мессенджер")}</legend><div className="auth-tabs">
            {channels.map(item => <button key={item} type="button" aria-pressed={channel === item} disabled={busy || !available?.[item]} onClick={() => { setPreferred(item); setError(''); }}>
              {labels[item]}{available && !available[item] && <small>{t("Қолжетімсіз")}</small>}
            </button>)}
          </div></fieldset>
          {channelError && <p role="alert" className="social-error">{t(channelError)}</p>}
          {!available && checking && <p role="status">{t("Арналар тексерілуде…")}</p>}
          {available && !channel && !channelError && <p role="status">{t("Код жіберу үшін серверде мессенджер қосылуы керек.")}</p>}
          {(!channel || channelError) && <button type="button" className="button soft" disabled={checking} onClick={() => void checkChannels()}>{t("Арналарды қайта тексеру")}</button>}
        </>}
        {error && <p className="social-error" role="alert">{t(error)}</p>}
        {(verified || !expired) && <button className="button primary" type="submit" disabled={busy || (!challenge && !channel) || (Boolean(challenge) && !verified && code.length !== 6)}>
          {busy ? t('Күте тұрыңыз…') : verified ? t('Аккаунтты ашу') : challenge ? t('Растау және кіру') : t('Код сұрату')}
        </button>}
        {challenge && (!verified || error) && <button className="social-text-button" type="button" disabled={busy} onClick={reset}>{expired || verified ? t('Жаңа код сұрату') : t('Нөмірді өзгерту немесе жаңа код сұрату')}</button>}
      </form>}
    </section>
  </main>;
}
