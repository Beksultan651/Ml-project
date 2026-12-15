import { useLanguage } from '@/components/LanguageProvider';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { reportReasons } from '@/lib/listings';
import { Flag } from 'lucide-react';
import type { Report } from '@/lib/types';
import { useBirge } from '@/components/AppProvider';

type ReportFormProps = Pick<Report, 'targetType' | 'targetId'>;

export function ReportForm(props: ReportFormProps) {
  const { data } = useBirge();
  return <ReportFormContent key={data?.profile.id + ':' + props.targetType + ':' + props.targetId} {...props} />;
}

function ReportFormContent({ targetType, targetId }: ReportFormProps) {
  const { t } = useLanguage();
  const { data, mutate } = useBirge();
  const formId = useId();
  const reasonRef = useRef<HTMLSelectElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const alreadyReported = data?.reports.some(report => report.reporterId === data.profile.id && report.targetType === targetType && report.targetId === targetId && report.status === 'open') ?? false;
  const ownTarget = targetType === 'user' ? targetId === data?.profile.id : data?.listings.some(listing => listing.id === targetId && listing.ownerId === data.profile.id);

  useEffect(() => { if (expanded) reasonRef.current?.focus(); }, [expanded]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || data.profile.blocked || ownTarget || alreadyReported || pending.current) return;
    setError('');
    if (!reason) {
      setError('Шағымның себебін таңда.');
      reasonRef.current?.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await mutate({ action: 'report', data: { targetType, targetId, reason, details: details.trim() } });
      setSubmitted(true);
      setExpanded(false);
      setReason('');
      setDetails('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Шағымды жіберу мүмкін болмады. Қайталап көр.');
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!data || data.profile.blocked || ownTarget) return null;
  return <div>
    <button ref={toggleRef} className="button soft report-toggle" type="button" aria-expanded={expanded && !alreadyReported} aria-controls={formId} disabled={busy || alreadyReported} onClick={() => { setError(''); setSubmitted(false); setExpanded(previous => !previous); }}><Flag size={17} />{alreadyReported ? t('Шағым қаралуда') : t('Шағымдану')}</button>
    {submitted && <p className="report-success" role="status">{t('Шағым жіберілді. Әкімші оны қарап, шешім қабылдайды.')}</p>}
    {!submitted && alreadyReported && <p className="report-note" role="status">{t('Бұл нысанға жіберген шағымың қаралуда. Қайта жіберудің қажеті жоқ.')}</p>}
    {expanded && !alreadyReported && <form id={formId} className="report-form" noValidate aria-label={targetType === 'listing' ? t('Хабарландыруға шағым') : t('Қатысушыға шағым')} aria-busy={busy} onSubmit={submit}>
      <label htmlFor={formId + '-reason'}>{t('Шағымның себебі')}</label>
      <select ref={reasonRef} id={formId + '-reason'} value={reason} onChange={event => { setReason(event.target.value); setError(''); }} required disabled={busy}>
        <option value="">{t('Себебін таңда')}</option>
        {reportReasons.map(reason => <option key={reason} value={reason}>{t(reason)}</option>)}
      </select>
      <label htmlFor={formId + '-details'}>{t('Қосымша мәлімет (міндетті емес)')}</label>
      <textarea id={formId + '-details'} value={details} onChange={event => setDetails(event.target.value)} rows={3} maxLength={2000} disabled={busy} aria-describedby={formId + '-hint'} placeholder={t('Мәселені қысқаша сипатта.')} />
      <small id={formId + '-hint'}>{t('Ең көбі — 2000 таңба.')}</small>
      {error && <p ref={errorRef} tabIndex={-1} className="form-error" role="alert">{t(error)}</p>}
      <div className="listing-actions"><button className="button primary" type="submit" disabled={busy}>{busy ? t('Жіберілуде…') : t('Шағымды жіберу')}</button><button className="button soft" type="button" disabled={busy} onClick={() => { setExpanded(false); setError(''); toggleRef.current?.focus(); }}>{t('Бас тарту')}</button></div>
    </form>}
  </div>;
}
