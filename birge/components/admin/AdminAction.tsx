import { useLanguage } from '@/components/LanguageProvider';
import { useRef, useState, type FormEvent } from 'react';

export function AdminAction({ label, explanation, onConfirm, dangerous = false, confirmation = '', disabled = false, withReason = false }: {
  label: string; explanation: string; onConfirm: (reason: string) => Promise<void>;
  dangerous?: boolean; confirmation?: string; disabled?: boolean; withReason?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const needsReason = !confirmation || withReason;

  function close() { setOpen(false); setReason(''); setConfirmed(false); setError(''); trigger.current?.focus(); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled) return;
    if (confirmation && !confirmed) { setError('Өзгерісті растаңыз.'); return; }
    if (needsReason && reason.trim().length < 3) { setError('Себебін кемінде 3 таңбамен жазыңыз.'); return; }
    setBusy(true); setError('');
    try { await onConfirm(reason.trim()); close(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Өзгеріс сақталмады. Қайта көріңіз.'); }
    finally { setBusy(false); }
  }

  return <div className={`admin-action${open ? ' expanded' : ''}`}>
    <button ref={trigger} className={`button ${dangerous ? 'danger-button' : 'soft'}`} type="button" aria-expanded={open} disabled={disabled || busy} onClick={() => { setOpen(value => !value); setError(''); }}>{label}</button>
    {open && <form className="admin-action-form" onSubmit={submit} aria-label={label}>
      <p>{explanation}</p>
      {needsReason && <label>{t("Себебі немесе шешімнің түсіндірмесі")}<textarea autoFocus required minLength={3} maxLength={1000} rows={3} value={reason} disabled={busy || disabled} onChange={event => setReason(event.target.value)} placeholder={t("Шешімнің себебін жазыңыз")} /></label>}
      {confirmation && <label className="admin-confirmation"><input type="checkbox" required checked={confirmed} disabled={busy || disabled} onChange={event => setConfirmed(event.target.checked)} /><span>{confirmation}</span></label>}
      {error && <p className="social-error" role="alert">{t(error)}</p>}
      <div className="quick"><button className={`button ${dangerous ? 'danger-button' : 'primary'}`} type="submit" disabled={busy || disabled || (!!confirmation && !confirmed) || (needsReason && reason.trim().length < 3)}>{busy ? t("Сақталуда…") : t("Растау")}</button><button className="button soft" type="button" disabled={busy} onClick={close}>{t("Бас тарту")}</button></div>
    </form>}
  </div>;
}
