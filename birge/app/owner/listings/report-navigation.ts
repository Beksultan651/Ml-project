import { listingCategories } from '@/lib/listings';
import type { ComplaintCategory, ListingComplaintFilters } from '@/lib/server/listing-analytics';

export const listingFilters = ['all', 'created', 'edited', 'reported'] as const;
export type ListingFilter = typeof listingFilters[number];
export type ListingContext = { filter: ListingFilter; page: number };

export function readListingFilter(value?: string): ListingFilter {
  return listingFilters.find(filter => filter === value) ?? 'all';
}

export function readPage(value?: string) {
  return typeof value === 'string' && /^[1-9]\d{0,6}$/.test(value) ? Number(value) : 1;
}

export function listingsUrl(days: number, filter: ListingFilter, page = 1) {
  const query = new URLSearchParams({ days: String(days) });
  if (filter !== 'all') query.set('filter', filter);
  if (page > 1) query.set('page', String(page));
  return '/owner/listings?' + query;
}

export function reportsUrl(days: number, filters: ListingComplaintFilters, origin: ListingContext, page = 1) {
  const query = new URLSearchParams({ days: String(days) });
  if (filters.day) query.set('day', filters.day);
  if (filters.listingId) query.set('listing', filters.listingId);
  if (filters.reason) query.set('reason', filters.reason);
  if (filters.category) query.set('category', filters.category);
  if (page > 1) query.set('page', String(page));
  if (origin.filter !== 'all') query.set('fromFilter', origin.filter);
  if (origin.page > 1) query.set('fromPage', String(origin.page));
  return '/owner/listings/reports?' + query;
}

export function categoryName(category: ComplaintCategory, unknownLabel: string, t: (label: string) => string) {
  const service = listingCategories.find(item => item.id === category);
  if (!service) return unknownLabel;
  return service.id === 'task' ? t(service.name) : t(service.name) + ' · ' + t(service.text);
}
