import { BookOpen, BriefcaseBusiness, Gift, HeartHandshake, Repeat2, type LucideIcon } from 'lucide-react';
import type { Category, Listing } from '@/lib/types';
import { searchScores } from './ml/search.ts';

export { reportReasons } from './report-reasons.ts';

export const listingCategories = [
  { id: 'swap', name: 'SwapX', text: 'Заттар мен қызметтер', icon: Repeat2, listing: 'Кітаптарды алмастырамын' },
  { id: 'help', name: 'Qasynda', text: 'Жақын жандарға көмек', icon: HeartHandshake, listing: 'Көршіге азық-түлік жеткізу' },
  { id: 'study', name: 'StudySpot', text: 'Оқуға жайлы орындар', icon: BookOpen, listing: 'Кітапханадағы тыныш оқу залы' },
  { id: 'aid', name: 'HelpLink', text: 'Игі іске бірге', icon: Gift, listing: 'Мектепке керек заттарды жинаймыз' },
  { id: 'task', name: 'Ақылы тапсырма', text: 'Істі бірге аяқтайық', icon: BriefcaseBusiness, listing: '' },
] satisfies { id: Category; name: string; text: string; icon: LucideIcon; listing: string }[];

export function priceLabel(price: number, locale = 'kk-KZ', t: (key: string) => string = key => key) {
  return price === 0 ? t('Тегін') : new Intl.NumberFormat(locale).format(price) + ' ₸';
}

export type ListingFilters = {
  q: string; category: Category | ''; city: string; min: string; max: string;
  status: 'active' | 'completed' | 'all'; sort: 'auto' | 'newest' | 'priceAsc' | 'priceDesc'; favorites: boolean; mine: boolean;
};

export const defaultFilters: ListingFilters = {
  q: '', category: '', city: '', min: '', max: '', status: 'active', sort: 'auto', favorites: false, mine: false,
};

export function readFilters(params: URLSearchParams): ListingFilters {
  const category = params.get('category') ?? '';
  const status = params.get('status') ?? '';
  const sort = params.get('sort') ?? '';
  return {
    q: params.get('q') ?? '',
    category: listingCategories.find(item => item.id === category)?.id ?? '',
    city: params.get('city') ?? '', min: params.get('min') ?? '', max: params.get('max') ?? '',
    status: status === 'all' || status === 'completed' ? status : 'active',
    sort: sort === 'priceAsc' || sort === 'priceDesc' || sort === 'newest' ? sort : 'auto',
    favorites: params.get('favorites') === '1', mine: params.get('mine') === '1',
  };
}

export function filtersQuery(filters: ListingFilters): string {
  const query = new URLSearchParams();
  for (const key of ['q', 'category', 'city', 'min', 'max'] as const) if (filters[key]) query.set(key, filters[key]);
  if (filters.status !== 'active') query.set('status', filters.status);
  if (filters.sort !== 'auto') query.set('sort', filters.sort);
  if (filters.favorites) query.set('favorites', '1');
  if (filters.mine) query.set('mine', '1');
  return query.toString();
}

export function filterListings(listings: Listing[], favorites: string[], filters: ListingFilters, ownerId?: string, locale = 'kk-KZ'): Listing[] {
  const query = filters.q.trim().toLocaleLowerCase(locale);
  const min = filters.min.trim() === '' ? null : Number(filters.min);
  const max = filters.max.trim() === '' ? null : Number(filters.max);
  const eligible = listings.filter(item =>
    (!filters.category || item.category === filters.category) &&
    (!filters.city || item.city === filters.city) &&
    (min === null || !Number.isFinite(min) || item.price >= min) &&
    (max === null || !Number.isFinite(max) || item.price <= max) &&
    (filters.status === 'all' || item.status === filters.status) &&
    (!filters.favorites || favorites.includes(item.id)) &&
    (!filters.mine || item.ownerId === ownerId)
  );
  const scores = query ? searchScores(eligible, query) : null;
  const matches = scores ? eligible.filter(item => scores.has(item.id)) : eligible;
  return matches.sort((a, b) => {
    if (scores && filters.sort === 'auto') {
      const relevance = scores.get(b.id)! - scores.get(a.id)!;
      if (relevance) return relevance;
    }
    const priceDifference = filters.sort === 'priceAsc' ? a.price - b.price : filters.sort === 'priceDesc' ? b.price - a.price : 0;
    return priceDifference || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  });
}
