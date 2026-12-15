import { Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useBirge } from '@/components/AppProvider';
import { useLanguage } from '@/components/LanguageProvider';
import type { Report } from '@/lib/types';
import { moderationDate, reportReason, reportStatuses } from '@/components/admin/moderation';

function ClarificationForm({ id }: { id: string }) {
  const { mutate } = useBirge();
  const { t } = useLanguage();
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || details.trim().length < 5) return;
    setBusy(true); setError('');
    try { await mutate({ action: 'clarifyReport', data: { id, details: details.trim() } }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Мәліметті жіберу мүмкін болмады.'); }
    finally { setBusy(false); }
  }
  return <form className="report-form" onSubmit={submit}>
    <label>{t('Не болды? Әкімшіге тексеруге көмектесетін мәлімет жазыңыз.')}
      <textarea required minLength={5} maxLength={2000} rows={3} disabled={busy} value={details} onChange={event => setDetails(event.target.value)} />
    </label>
    {error && <p role="alert" className="form-error">{t(error)}</p>}
    <button type="submit" className="button soft" disabled={busy || details.trim().length < 5}>{t('Мәліметті жіберу')}</button>
  </form>;
}

export function ProfileReports({ reports: allReports, reporterId }: { reports: Report[]; reporterId: string }) {
  const { t, locale } = useLanguage();
  const reports = allReports
    .filter(report => report.reporterId === reporterId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return <section className="social-page" aria-labelledby="my-reports-title"><div className="social-heading"><h2 id="my-reports-title">{t('Менің шағымдарым')}</h2><span className="social-tag">{reports.length}</span></div>
      {reports.length > 0 ? <div className="admin-records">{reports.map(report =>
        <article className="card admin-record" key={report.id} id={'report-' + report.id}>
          <div className="admin-record-heading"><h3>{report.targetLabel}</h3><span className={`admin-status ${report.status}`}>{t(reportStatuses[report.status])}</span></div>
          <p>{reportReason(report.reason, t)}</p>
          {report.details && <p className="admin-text">{report.details}</p>}
          {report.clarification && <p className="admin-text"><strong>{t('Қосымша мәлімет')}</strong><br />{report.clarification}</p>}
          <small><time dateTime={report.createdAt}>{moderationDate(report.createdAt, locale)}</time></small>
          {report.needsDetails ? <ClarificationForm id={report.id} /> : report.resolution
            ? <div className="admin-decision"><strong>{t('Әкімшінің жауабы')}</strong><p>{report.resolution}</p>{report.resolvedAt && <small><time dateTime={report.resolvedAt}>{moderationDate(report.resolvedAt, locale)}</time></small>}</div>
            : <small>{t('Шағымыңыз әкімшінің қарауын күтуде.')}</small>}
        </article>)}</div> : <div className="card social-empty"><Flag size={26} /><p>{t('Әзірге жіберілген шағым жоқ.')}</p><small>{t('Жарияланым немесе профиль туралы шағымның күйі осы жерде көрсетіледі.')}</small></div>}
  </section>;
}
