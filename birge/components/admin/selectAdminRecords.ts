import type { Report, Snapshot } from '@/lib/types';
import { auditActions, auditReason, reportReason } from './moderation';

type AdminFilters = {
  query: string;
  state: string;
  sort: string;
  from: string;
  to: string;
  personFilter: string;
  listingFilter: string;
  typeFilter: string;
  triageFilter?: string;
};

export function selectAdminRecords(moderation: NonNullable<Snapshot['moderation']>, reports: Report[], filters: AdminFilters, locale: string, t: (source: string) => string) {
  const { users, listings } = moderation;
  const { query, state, sort, from, to, personFilter, listingFilter, typeFilter } = filters;
  const byId = (id: string) => users.find(person => person.id === id);
  const name = (id: string) => byId(id)?.name || t("Белгісіз пайдаланушы");
  const profileHref = (id: string) => byId(id)?.deleted ? '/admin/users?target=' + encodeURIComponent(id) : '/profile?user=' + encodeURIComponent(id);
  const normalized = query.trim().toLocaleLowerCase(locale);
  const matches = (value: string) => value.toLocaleLowerCase(locale).includes(normalized);
  const dateMatches = (value: string) => {
    const date = new Date(value);
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return (!from || day >= from) && (!to || day <= to);
  };
  function order<T extends { id: string }>(rows: T[], date: (row: T) => string, title: (row: T) => string, person: (row: T) => string = title, priority?: (row: T) => number) {
    return [...rows].sort((left, right) => {
      if (sort === 'priority' && priority) return priority(left) - priority(right) || date(right).localeCompare(date(left)) || left.id.localeCompare(right.id);
      const result = sort === 'newest' || sort === 'oldest' ? date(left).localeCompare(date(right)) * (sort === 'newest' ? -1 : 1)
        : (sort === 'person' ? person(left) : title(left)).localeCompare(sort === 'person' ? person(right) : title(right), locale) * (sort === 'nameDesc' ? -1 : 1);
      return result || left.id.localeCompare(right.id);
    });
  }
  const selectedUsers = order(users.filter(person => (state === 'all' || (state === 'deleted' ? person.deleted : !person.deleted && (state === 'blocked' ? person.blocked : !person.blocked)))
    && matches(`${person.name} ${person.handle} ${person.city}`) && dateMatches(person.createdAt)), person => person.createdAt, person => `${person.name} ${person.handle}`);
  const selectedListings = order(listings.filter(listing => (state === 'all' || listing.moderation === state || (state === 'spam' && moderation.spamReviews?.[listing.id])) && (!personFilter || listing.ownerId === personFilter)
    && matches(`${listing.title} ${listing.description} ${listing.city} ${name(listing.ownerId)} ${byId(listing.ownerId)?.handle || ''}`) && dateMatches(listing.createdAt)), listing => listing.createdAt, listing => listing.title, listing => name(listing.ownerId));
  const selectedReports = order(reports.filter(report => (state === 'all' || report.status === state) && (typeFilter === 'all' || report.targetType === typeFilter)
    && (!filters.triageFilter || report.triage?.action === filters.triageFilter)
    && (!personFilter || report.reporterId === personFilter || report.targetUserId === personFilter) && (!listingFilter || report.targetType === 'listing' && report.targetId === listingFilter)
    && matches(`${report.targetLabel} ${reportReason(report.reason, t)} ${report.details} ${report.clarification || ''} ${name(report.reporterId)} ${byId(report.reporterId)?.handle || ''}`) && dateMatches(report.createdAt)), report => report.createdAt, report => report.targetLabel, report => name(report.reporterId),
    report => report.status !== 'open' ? 2 : report.triage?.priority === 'urgent' ? 0 : 1);
  function logTarget(entry: { targetId: string; action: string }) {
    const listing = listings.find(item => item.id === entry.targetId), user = byId(entry.targetId), report = reports.find(item => item.id === entry.targetId);
    return { label: listing?.title || user?.name || report?.targetLabel || t("Жойылған нысан"), type: listing ? 'listing' : user ? 'user' : report?.targetType || (/Listing$|^listingStatus$/.test(entry.action) ? 'listing' : ''),
      href: listing ? '/admin/listings?target=' + encodeURIComponent(listing.id) : user ? '/admin/users?target=' + encodeURIComponent(user.id) : report ? '/admin/reports?target=' + encodeURIComponent(report.id) : '' };
  }
  const selectedLog = order(moderation.log.filter(entry => (!personFilter || entry.actorId === personFilter) && (typeFilter === 'all' || logTarget(entry).type === typeFilter)
    && matches(`${t(auditActions[entry.action] || entry.action)} ${auditReason(entry, t)} ${name(entry.actorId)} ${logTarget(entry).label}`) && dateMatches(entry.createdAt)), entry => entry.createdAt, entry => logTarget(entry).label, entry => name(entry.actorId));
  return { byId, name, profileHref, logTarget, selectedUsers, selectedListings, selectedReports, selectedLog };
}
