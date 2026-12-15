'use client';

import { useState, type FormEvent } from 'react';
import { useLanguage } from '@/components/LanguageProvider';
import { bugReportCategoryLabels, bugReportLimit, type BugReportResult } from '@/lib/bug-reports';

const messages = {
  empty: 'Ақау сипаттамасын енгізіңіз.',
  'too-long': 'Сипаттама {limit} таңбадан аспауы керек.',
  unrecognized: 'Таныс сөздер табылмады. Ақаудың қай кезде шыққанын нақтылап жазыңыз.',
};

export default function BugReportForm() {
  const { t } = useLanguage();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<BugReportResult | null>(null);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setResult(null);
    setFailed(false);
    if (!text.trim()) {
      setResult({ kind: 'empty' });
      return;
    }
    setPending(true);
    try {
      const response = await fetch('/api/ml/bug-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!response.ok && response.status !== 400) throw new Error('Classification request failed');
      setResult(await response.json() as BugReportResult);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return <section className="card panel bug-report-panel" aria-labelledby="bug-report-title">
    <h1 id="bug-report-title">{t('Ақау өтінімдерін жіктеу')}</h1>
    <p>{t('Қазақша ақау сипаттамасын енгізіңіз. Модель интерфейс, сервер немесе дерекқор санатын ұсынады.')}</p>
    <form className="draft bug-report-form" onSubmit={submit} aria-busy={pending}>
      <label>
        {t('Ақау сипаттамасы')}
        <textarea name="text" rows={5} maxLength={bugReportLimit} value={text} readOnly={pending}
          placeholder={t('Мысалы, сурет жібергенде API HTTP 503 қатесін қайтарады.')}
          onChange={event => {
            setText(event.target.value);
            setResult(null);
            setFailed(false);
          }} />
      </label>
      <button className="button primary" type="submit" disabled={pending}>
        {pending ? t('Анықталуда…') : t('Санатты анықтау')}
      </button>
    </form>
    {result?.kind === 'prediction'
      ? <div className="bug-report-result" role="status">{t('Ұсынылған санат — {category}', {
          category: t(bugReportCategoryLabels[result.category]),
        })}</div>
      : result && <p className="social-error" role="alert">{t(messages[result.kind], result.kind === 'too-long'
          ? { limit: bugReportLimit } : undefined)}</p>}
    {failed && <p className="social-error" role="alert">{t('Санатты анықтау мүмкін болмады. Қайталап көріңіз.')}</p>}
  </section>;
}
