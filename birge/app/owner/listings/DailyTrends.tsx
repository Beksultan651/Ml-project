'use client';

import Link from 'next/link';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { locales, type Language } from '@/lib/i18n/language';
import type { ListingDailyRow } from '@/lib/server/listing-analytics';
import { listingsUrl, reportsUrl, type ListingContext } from './report-navigation';
import { dailyCopy } from './daily-copy';
import { listingsCopy } from './copy';

const metrics = ['created', 'edits', 'reports'] as const;
type Metric = typeof metrics[number];

function peaks(rows: ListingDailyRow[], metric: Metric) {
  const changes = rows.flatMap(row => row.change[metric] === null ? [] : [row.change[metric]]);
  const largest = changes.length ? Math.max(...changes) : null;
  const days = largest !== null && largest > 0 ? rows.filter(row => row.change[metric] === largest) : [];
  return { largest, days };
}

export function DailyTrends({ rows, language, days, origin, initialMetric, dateRange, children }: {
  rows: ListingDailyRow[]; language: Language; days: 7 | 30; origin: ListingContext; initialMetric: Metric;
  dateRange: string; children: ReactNode;
}) {
  const [metric, setMetric] = useState<Metric>(initialMetric);
  const [chosenDay, setChosenDay] = useState('');
  const chartRef = useRef<HTMLDivElement>(null);
  const copy = dailyCopy[language];
  const dateFormat = new Intl.DateTimeFormat(locales[language], { day: 'numeric', month: 'short', timeZone: 'Asia/Almaty' });
  const number = new Intl.NumberFormat(locales[language]);
  const signed = new Intl.NumberFormat(locales[language], { signDisplay: 'exceptZero' });
  const dateLabel = (day: string) => dateFormat.format(new Date(day + 'T12:00:00Z'));
  const tableCount = (value: number | null) => value === null ? '—' : number.format(value);
  const tableChange = (change: number | null) => change === null ? '—' : signed.format(change);
  const notes = (row: ListingDailyRow) => [
    row.isToday && copy.today,
    metric === 'edits' && row.editCoverage === 'untracked' && copy.missing,
    metric === 'edits' && row.editCoverage === 'partial' && copy.partial,
  ].filter(Boolean).join(' · ');
  const summaries = { created: peaks(rows, 'created'), edits: peaks(rows, 'edits'), reports: peaks(rows, 'reports') };
  const result = summaries[metric];
  const chosen = rows.find(row => row.day === chosenDay) ?? result.days.at(-1) ?? rows.at(-1);
  if (!chosen) return null;
  const amount = chosen[metric];
  const change = chosen.change[metric];
  const maximum = Math.max(1, ...rows.map(row => row[metric] ?? 0));
  const complaintHref = (day: string) => reportsUrl(days, { day }, origin);

  function selectMetric(value: Metric) {
    setMetric(value);
    setChosenDay('');
  }
  function navigateChart(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let destination = index;
    if (event.key === 'ArrowLeft') destination = Math.max(0, index - 1);
    else if (event.key === 'ArrowRight') destination = Math.min(rows.length - 1, index + 1);
    else if (event.key === 'Home') destination = 0;
    else if (event.key === 'End') destination = rows.length - 1;
    else return;
    event.preventDefault();
    setChosenDay(rows[destination].day);
    chartRef.current?.querySelectorAll('button')[destination]?.focus();
  }
  return <>
    <div className="listing-period">
      <nav className="activity-roles" aria-label={listingsCopy[language].period}>{([7, 30] as const).map(n =>
        <Link key={n} href={listingsUrl(n, origin.filter) + (metric === 'created' ? '' : '&metric=' + metric)} prefetch={false} aria-current={n === days ? 'page' : undefined}>
          {listingsCopy[language].days(n)}
        </Link>)}</nav><small>{dateRange}</small>
    </div>
    {children}
    <section id="daily-dynamics" tabIndex={-1} className="card listing-panel daily-trends" aria-labelledby="daily-title">
      <header><h2 id="daily-title">{copy.title}</h2><p>{copy.intro}</p></header>
      <div className="daily-picker" role="group" aria-label={copy.choose}>
        {metrics.map(key => {
          const { largest, days: peakDays } = summaries[key];
          const latest = peakDays.at(-1);
          return <button type="button" key={key} data-metric={key} aria-pressed={metric === key} onClick={() => selectMetric(key)}>
            <span>{copy[key]}</span><strong>{latest && largest !== null ? signed.format(largest) : largest === null ? '—' : copy.none}</strong>
            <small>{latest ? <><time dateTime={latest.day}>{dateLabel(latest.day)}</time>{peakDays.length > 1 && ' (×' + number.format(peakDays.length) + ')'}</>
              : largest === null ? copy.insufficient : copy.peak}</small>
          </button>;
        })}
      </div>
      {result.days.length > 1 && <details className="daily-ties">
        <summary>{copy.equalDays} ({number.format(result.days.length)})</summary>
        <ul>{result.days.map(row => <li key={row.day}><button type="button" onClick={() => setChosenDay(row.day)}>
          <time dateTime={row.day}>{dateLabel(row.day)}</time> · {number.format(Number(row[metric]) - row.change[metric]!)} → {number.format(Number(row[metric]))}
        </button></li>)}</ul>
      </details>}
      <div className="daily-chart-wrap">
        <div ref={chartRef} className="daily-chart" role="group" aria-label={copy.chart + ' · ' + copy[metric]}>
          {rows.map((row, index) => {
            const value = row[metric];
            const label = [dateLabel(row.day), copy[metric], value === null ? '' : number.format(value), notes(row)].filter(Boolean).join(' · ');
            return <button key={row.day} type="button" data-day={row.day} title={label} aria-label={label}
              aria-pressed={row.day === chosen.day} tabIndex={row.day === chosen.day ? 0 : -1}
              onClick={() => setChosenDay(row.day)} onKeyDown={event => navigateChart(event, index)}>
              <span className={value === null ? 'daily-untracked' : 'daily-bar'} style={{ height: value ? (value / maximum * 100) + '%' : undefined }} />
            </button>;
          })}
        </div>
        <div className="daily-axis" aria-hidden><span>{dateLabel(rows[0].day)}</span><span>{dateLabel(rows[rows.length - 1].day)}</span></div>
      </div>
      <div className="daily-inspection" aria-live="polite" aria-atomic="true">
        <div><strong><time dateTime={chosen.day}>{dateLabel(chosen.day)}</time> · {copy[metric]}</strong>
          <p>{change !== null && amount !== null ? <>
            {number.format(amount - change)} → {number.format(amount)} <b>({tableChange(change)})</b>
          </> : <>{copy.count} · {tableCount(amount)}</>}
          {notes(chosen) && <> · {notes(chosen)}</>}</p>
          {result.largest !== null && result.largest <= 0 && <small>{copy.noIncrease}</small>}
          {change === null && !notes(chosen) && <small>{copy.unavailable}</small>}
        </div>
        {metric === 'reports' && chosen.reports > 0 && <Link className="report-inline-link" prefetch={false} href={complaintHref(chosen.day)}>{copy.reportsLink}</Link>}
      </div>
      <details className="daily-table" data-daily-table>
        <summary>{copy.table} · {copy[metric]}</summary>
        <table aria-label={copy.table + ' · ' + copy[metric]}><thead><tr>
          <th scope="col">{copy.day}</th><th scope="col">{copy.count}</th><th scope="col">{copy.delta}</th>
        </tr></thead><tbody>{rows.toReversed().map(row => <tr key={row.day} data-day={row.day}>
          <th scope="row"><time dateTime={row.day}>{dateLabel(row.day)}</time>{notes(row) && <small>{notes(row)}</small>}</th>
          <td>{metric === 'reports' && row.reports > 0 ? <Link prefetch={false} className="report-inline-link" href={complaintHref(row.day)}
            aria-label={copy.reportsLink + ' · ' + dateLabel(row.day) + ' (' + number.format(row.reports) + ')'}>{tableCount(row[metric])}</Link> : tableCount(row[metric])}</td>
          <td>{tableChange(row.change[metric])}</td>
        </tr>)}</tbody></table>
      </details>
    </section>
  </>;
}
