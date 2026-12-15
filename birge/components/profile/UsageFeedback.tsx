'use client';

import { useState, type FormEvent } from 'react';
import { useLanguage } from '@/components/LanguageProvider';
import { featureIds, feedbackReasons } from '@/lib/feature-usage';
import { usageFeatureLabels, usageReasonLabels } from '@/lib/i18n/usage-labels';
import styles from './UsageFeedback.module.css';

const copy = {
  kk: {
    title: 'Бөлімдер туралы пікір', feature: 'Қай бөлім туралы айтқың келеді?', choose: 'Таңда',
    reason: 'Бұл бөлімді не үшін қолданасың немесе қолданбайсың?', send: 'Пікірді жіберу', sending: 'Жіберілуде…',
    saved: 'Пікірің сақталды. Оны осы жерден өзгерте аласың.', error: 'Пікірді сақтау мүмкін болмады. Қайталап көр.',
    session: 'Пікір жіберу үшін аккаунтыңа қайта кір.', forbidden: 'Бұл аккаунттан пікір жіберу қолжетімсіз.',
  },
  ru: {
    title: 'Отзыв о разделах', feature: 'О каком разделе хочешь рассказать?', choose: 'Выбери',
    reason: 'Почему ты пользуешься этим разделом или пропускаешь его?', send: 'Отправить отзыв', sending: 'Отправка…',
    saved: 'Отзыв сохранён. Здесь его можно изменить.', error: 'Не удалось сохранить отзыв. Попробуй ещё раз.',
    session: 'Войди в аккаунт ещё раз, чтобы отправить отзыв.', forbidden: 'Отправка отзыва недоступна для этого аккаунта.',
  },
  en: {
    title: 'Give feedback on a feature', feature: 'Which feature is this about?', choose: 'Select an option',
    reason: 'Why do you use or skip this feature?', send: 'Send feedback', sending: 'Sending…',
    saved: 'Feedback saved. You can change your answer here.', error: 'Your feedback could not be saved. Please try again.',
    session: 'Sign in again to send feedback.', forbidden: 'Feedback is unavailable for this account.',
  },
};

export function UsageFeedback() {
  const { language, t } = useLanguage();
  const text = copy[language];
  const [feature, setFeature] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'saved' | 'error' | 'session' | 'forbidden'>('idle');
  const busy = status === 'sending';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!feature || !reason || busy || status === 'saved') return;
    setStatus('sending');
    try {
      const response = await fetch('/api/usage-feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ feature, reason }),
      });
      if (response.status === 204) setStatus('saved');
      else if (response.status === 401) setStatus('session');
      else if (response.status === 403) setStatus('forbidden');
      else setStatus('error');
    } catch { setStatus('error'); }
  }

  return <details className={'card ' + styles.feedback}>
    <summary>{text.title}</summary>
    <form className={styles.form} onSubmit={submit} aria-busy={busy}>
      <label>{text.feature}
        <select required value={feature} disabled={busy} onChange={event => {
          setFeature(event.target.value); setReason(''); setStatus('idle');
        }}>
          <option value="" disabled>{text.choose}</option>
          {featureIds.map(id => <option key={id} value={id}>{t(usageFeatureLabels[id])}</option>)}
        </select>
      </label>
      <label>{text.reason}
        <select required value={reason} disabled={!feature || busy} onChange={event => {
          setReason(event.target.value); setStatus('idle');
        }}>
          <option value="" disabled>{text.choose}</option>
          {feedbackReasons.map(id => <option key={id} value={id}>{t(usageReasonLabels[id])}</option>)}
        </select>
      </label>
      <button type="submit" className="button soft" disabled={!reason || busy || status === 'saved'}>{busy ? text.sending : text.send}</button>
    </form>
    {status === 'saved' && <p className="report-success" role="status">{text.saved}</p>}
    {(status === 'error' || status === 'session' || status === 'forbidden') && <p className="form-error" role="alert">{text[status]}</p>}
  </details>;
}
