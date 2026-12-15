import type { DatabaseSync } from 'node:sqlite';
import type { Category, Report, ReportTriage } from '../types.ts';
import { reportReasons } from '../report-reasons.ts';
import { firstDay, usageDay } from './feature-usage.ts';

export type ListingAnalyticsFilter = 'all' | 'created' | 'edited' | 'reported';
type ReportStatus = Report['status'];
export type ComplaintCategory = Category | 'unknown';
export type ListingComplaintFilters = { listingId?: string; reason?: string; category?: ComplaintCategory; day?: string };
export type ListingDailyRow = {
  day: string; isToday: boolean; editCoverage: 'full' | 'partial' | 'untracked';
  created: number; edits: number | null; reports: number;
  change: { created: number | null; edits: number | null; reports: number | null };
};
export type ListingComplaintRow = {
  id: string; listingId: string; listingTitle: string; listingAvailable: boolean;
  authorId: string | null; authorHandle: string | null; reporterId: string | null; reporterHandle: string | null;
  reason: string; details: string; clarification: string; status: ReportStatus; createdAt: string;
  topic: ReportTriage['topic'] | null; category: ComplaintCategory; categorySource: 'submitted' | 'current' | 'unknown';
};
export type ListingComplaintPage = {
  days: 7 | 30; fromDay: string; toDay: string; totalRows: number; page: number; pageSize: number; rows: ListingComplaintRow[];
};
export type ListingAnalyticsRow = {
  id: string; title: string | null; available: boolean; isDemo: boolean; authorId: string | null; authorHandle: string | null;
  createdAt: string | null; createdInPeriod: boolean; ownerEdits: number; adminEdits: number;
  reports: number; lastActivityAt: string;
};
export type ListingAnalyticsReport = {
  days: 7 | 30; fromDay: string; toDay: string; trackingStartedAt: string;
  daily: ListingDailyRow[];
  createdListings: number; creators: number; editedListings: number; ownerEdits: number; adminEdits: number;
  reportedListings: number; reportCount: number; statuses: Record<ReportStatus, number>;
  reasons: { reason: string; count: number }[]; filter: ListingAnalyticsFilter;
  categories: { category: ComplaintCategory; count: number; currentCount: number }[];
  page: number; pageSize: number; totalRows: number; rows: ListingAnalyticsRow[];
};

const pageSize = 20;
const filters: Record<ListingAnalyticsFilter, string> = {
  all: '1', created: 'published=1', edited: 'owner_edits+admin_edits>0', reported: 'reports>0',
};

// At UTC midnight in Almaty, the local clock is ahead by the applicable UTC offset.
const midnightClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function startOfDay(day: string): string {
  const midnight = Date.parse(day + 'T00:00:00Z');
  const [hours, minutes] = midnightClock.format(midnight).split(':').map(Number);
  return new Date(midnight - (hours * 60 + minutes) * 60_000).toISOString();
}

function reportWindow(days: 7 | 30, at: Date) {
  const toDay = usageDay(at), fromDay = firstDay(toDay, days);
  return { toDay, fromDay, bounds: { $start: startOfDay(fromDay), $end: at.toISOString() } };
}

export function isReportDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const reporters = 'FROM reports r JOIN users reporter ON reporter.id=r.reporter_id';
const inPeriod = "WHERE r.target_type='listing' AND reporter.is_demo=0 AND r.created_at BETWEEN $start AND $end";
const submittedReports = `${reporters} ${inPeriod}`;
const withCategories = `${reporters}
  LEFT JOIN report_listing_categories saved ON saved.report_id=r.id
  LEFT JOIN listings l ON l.id=r.target_id`;
const categoryValue = "COALESCE(saved.category,l.category,'unknown')";

// Union independent event streams before grouping: joining edits and reports directly
// would multiply the counts on listings with several of both.
const events = `WITH events(id,owner_id,event,at) AS (
  SELECT l.id,l.owner_id,'published',l.created_at
    FROM listings l JOIN users u ON u.id=l.owner_id
    WHERE u.is_demo=0 AND l.created_at BETWEEN $start AND $end
  UNION ALL
  SELECT d.listing_id,d.owner_id,'published',d.created_at
    FROM deleted_publications d JOIN users u ON u.id=d.owner_id
    WHERE u.is_demo=0 AND d.created_at BETWEEN $start AND $end
  UNION ALL
  SELECT listing_id,NULL,editor,at FROM listing_content_edits WHERE at BETWEEN $start AND $end
  UNION ALL
  SELECT r.target_id,r.target_user_id,'reported',r.created_at ${submittedReports}
)`;
const grouped = `${events}, tally AS (
  SELECT id,MAX(owner_id) owner_id,MAX(event='published') published,
    SUM(event='owner') owner_edits,SUM(event='admin') admin_edits,SUM(event='reported') reports,MAX(at) latest
  FROM events GROUP BY id
)`;

function dailyActivity(db: DatabaseSync, days: 7 | 30, at: Date, trackingStart: string): ListingDailyRow[] {
  const toDay = usageDay(at);
  const baselineDay = firstDay(toDay, days + 1);
  // Birge stores UTC timestamps. Almaty day boundaries fall on a UTC hour;
  // group in SQL, then assign the small set of hourly totals to local dates.
  const hours = db.prepare(`${events} SELECT substr(at,1,13) AS utc_hour,
    SUM(event='published') created,SUM(event IN ('owner','admin')) edits,SUM(event='reported') reports
    FROM events GROUP BY utc_hour`).all({ $start: startOfDay(baselineDay), $end: at.toISOString() });
  const counts = new Map<string, { created: number; edits: number; reports: number }>();
  for (const hour of hours) {
    const day = usageDay(new Date(hour.utc_hour + ':00:00Z'));
    const totals = counts.get(day) ?? { created: 0, edits: 0, reports: 0 };
    totals.created += Number(hour.created);
    totals.edits += Number(hour.edits);
    totals.reports += Number(hour.reports);
    counts.set(day, totals);
  }
  const trackingDay = usageDay(new Date(trackingStart));
  const result: ListingDailyRow[] = [];
  for (let remaining = days + 1; remaining > 0; remaining--) {
    const day = firstDay(toDay, remaining);
    const isToday = day === toDay;
    const totals = counts.get(day) ?? { created: 0, edits: 0, reports: 0 };
    const previous = result.at(-1);
    let editCoverage: ListingDailyRow['editCoverage'] = 'full';
    if (day < trackingDay || (isToday && trackingStart > at.toISOString())) editCoverage = 'untracked';
    else if (isToday || (day === trackingDay && trackingStart > startOfDay(day))) editCoverage = 'partial';
    const comparable = !isToday && previous !== undefined;
    result.push({ day, isToday, editCoverage, created: totals.created, reports: totals.reports,
      edits: editCoverage === 'untracked' ? null : totals.edits,
      change: {
        created: comparable ? totals.created - previous.created : null,
        reports: comparable ? totals.reports - previous.reports : null,
        edits: comparable && editCoverage === 'full' && previous.editCoverage === 'full' && previous.edits !== null
          ? totals.edits - previous.edits : null,
      },
    });
  }
  return result.slice(1);
}

export function listingAnalyticsReport(db: DatabaseSync, days: 7 | 30, filter: ListingAnalyticsFilter, requestedPage: number, at = new Date()): ListingAnalyticsReport {
  const { toDay, fromDay, bounds } = reportWindow(days,at);
  const totals = db.prepare(`${grouped} SELECT COUNT(*) all_rows, SUM(published) created,
    COUNT(DISTINCT CASE WHEN published=1 THEN owner_id END) creators, SUM(owner_edits+admin_edits>0) edited,
    SUM(owner_edits) owner_edits, SUM(admin_edits) admin_edits, SUM(reports>0) reported, SUM(reports) reports
    FROM tally`).get(bounds)!;
  const totalRows = Number(totals[filter === 'all' ? 'all_rows' : filter] ?? 0);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(totalRows / pageSize)));
  const rows = db.prepare(`${grouped} SELECT t.*, l.title, l.id IS NOT NULL available,
    COALESCE(l.created_at,d.created_at) created_at,u.is_demo,CASE WHEN u.deleted=0 THEN u.id END author_id,
    CASE WHEN u.deleted=0 THEN u.handle END handle
    FROM tally t LEFT JOIN listings l ON l.id=t.id LEFT JOIN deleted_publications d ON d.listing_id=t.id
    LEFT JOIN users u ON u.id=COALESCE(l.owner_id,d.owner_id,t.owner_id)
    WHERE ${filters[filter]} ORDER BY t.latest DESC,t.id ASC LIMIT $limit OFFSET $offset`)
    .all({ ...bounds, $limit: pageSize, $offset: (page - 1) * pageSize });
  const statuses = { open: 0, dismissed: 0, resolved: 0 };
  const counts = new Map<string, number>();
  for (const row of db.prepare(`SELECT r.reason,r.status,COUNT(*) n ${submittedReports} GROUP BY r.reason,r.status`).all(bounds)) {
    const count = Number(row.n);
    statuses[row.status as ReportStatus] += count;
    const reason = reportReasons.includes(String(row.reason)) ? String(row.reason) : 'Басқа себеп';
    counts.set(reason, (counts.get(reason) ?? 0) + count);
  }
  const tracking = db.prepare('SELECT started_at FROM listing_analytics_tracking WHERE id=1').get()!;
  const trackingStartedAt = String(tracking.started_at);
  const categories = db.prepare(`SELECT ${categoryValue} AS service,COUNT(*) AS n,
    SUM(saved.category IS NULL AND l.category IS NOT NULL) AS current_count
    ${withCategories} ${inPeriod} GROUP BY service ORDER BY n DESC,service`).all(bounds);
  return {
    days, fromDay, toDay, trackingStartedAt, daily: dailyActivity(db, days, at, trackingStartedAt), filter, page, pageSize, totalRows,
    createdListings: Number(totals.created ?? 0), creators: Number(totals.creators ?? 0),
    editedListings: Number(totals.edited ?? 0), ownerEdits: Number(totals.owner_edits ?? 0), adminEdits: Number(totals.admin_edits ?? 0),
    reportedListings: Number(totals.reported ?? 0), reportCount: Number(totals.reports ?? 0), statuses,
    reasons: [...counts].map(([reason, count]) => ({ reason, count })).sort((a,b) => b.count-a.count || a.reason.localeCompare(b.reason, 'kk')),
    categories: categories.map(row => ({ category: row.service as ComplaintCategory, count: Number(row.n), currentCount: Number(row.current_count) })),
    rows: rows.map(row => ({
      id: String(row.id), title: row.title == null ? null : String(row.title), available: Boolean(row.available),
      createdAt: row.created_at == null ? null : String(row.created_at), createdInPeriod: Boolean(row.published),
      isDemo: Boolean(row.is_demo), authorId: row.author_id == null ? null : String(row.author_id),
      authorHandle: row.handle == null ? null : String(row.handle), ownerEdits: Number(row.owner_edits),
      adminEdits: Number(row.admin_edits), reports: Number(row.reports), lastActivityAt: String(row.latest),
    })),
  };
}

export function listingComplaintPage(db: DatabaseSync, days: 7 | 30, filters: ListingComplaintFilters, requestedPage: number, at = new Date()): ListingComplaintPage {
  const { toDay, fromDay, bounds } = reportWindow(days,at);
  const bindings: Record<string, string> = { ...bounds };
  let where = inPeriod;
  if (filters.day !== undefined) {
    if (!isReportDay(filters.day)) throw new RangeError('Invalid report day');
    if (filters.day < fromDay || filters.day > toDay) where += ' AND 0';
    else {
      const next = new Date(filters.day + 'T00:00:00Z');
      next.setUTCDate(next.getUTCDate() + 1);
      where += ' AND r.created_at >= $dayStart AND r.created_at < $dayEnd';
      bindings.$dayStart = startOfDay(filters.day);
      bindings.$dayEnd = startOfDay(next.toISOString().slice(0,10));
    }
  }
  if (filters.listingId) {
    where += ' AND r.target_id=$listing';
    bindings.$listing = filters.listingId;
  }
  if (filters.category) {
    where += ' AND ' + categoryValue + '=$category';
    bindings.$category = filters.category;
  }
  if (filters.reason === 'Басқа себеп') {
    // Legacy clients could submit a custom reason. Keep the same group used in the summary.
    where += ' AND r.reason NOT IN (SELECT value FROM json_each($standard))';
    bindings.$standard = JSON.stringify(reportReasons.filter(reason => reason !== 'Басқа себеп'));
  } else if (filters.reason) {
    where += ' AND r.reason=$reason';
    bindings.$reason = filters.reason;
  }
  const totalRows = Number(db.prepare(`SELECT COUNT(*) AS n ${withCategories} ${where}`).get(bindings)!.n);
  const page = Math.min(requestedPage, Math.max(1,Math.ceil(totalRows / pageSize)));
  const rows = db.prepare(`SELECT r.id,r.target_id AS listingId,CASE WHEN l.id IS NULL THEN '' ELSE r.target_label END AS listingTitle,l.id IS NOT NULL AS available,
    CASE WHEN author.deleted=0 THEN author.id END AS authorId, CASE WHEN author.deleted=0 THEN author.handle END AS authorHandle,
    CASE WHEN reporter.deleted=0 THEN reporter.id END AS reporterId, CASE WHEN reporter.deleted=0 THEN reporter.handle END AS reporterHandle,
    r.reason,r.details,COALESCE(t.clarification,'') AS clarification,r.status,r.created_at AS createdAt,t.topic,
    ${categoryValue} AS category, CASE WHEN saved.category IS NOT NULL THEN 'submitted'
      WHEN l.category IS NOT NULL THEN 'current' ELSE 'unknown' END AS categorySource
    ${withCategories}
    LEFT JOIN users author ON author.id=r.target_user_id
    LEFT JOIN report_triage t ON t.report_id=r.id
    ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT $limit OFFSET $offset`)
    .all({ ...bindings, $limit: pageSize, $offset: (page - 1) * pageSize }) as (Omit<ListingComplaintRow,'listingAvailable'> & {available: number})[];
  return { days, fromDay, toDay, totalRows, page, pageSize,
    rows: rows.map(({ available, ...row }) => ({ ...row, listingAvailable: Boolean(available) })) };
}
