import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { Pencil } from 'lucide-react';
import type { Listing } from '@/lib/types';

export function ProfileListings({ listings, own, blocked }: { listings: Listing[]; own: boolean; blocked: boolean }) {
  const { t } = useLanguage();
  return <section className="social-page" aria-labelledby="profile-listings-title"><div className="social-heading"><div><h2 id="profile-listings-title">{own ? t('Менің жарияланымдарым') : t('Жарияланымдар')}</h2><small>{t('{active} белсенді · {completed} аяқталған', { active: listings.filter(listing => listing.status === 'active').length, completed: listings.filter(listing => listing.status === 'completed').length })}</small></div>{own && <Link className="social-text-link" href="/board?mine=1">{t('Барлығын басқару')}</Link>}</div>
    {listings.length ? <div className="social-owned-grid">{listings.map(listing => <article className="card social-owned-listing" key={listing.id}><div><span className="social-tag">{listing.status === 'active' ? t('Белсенді') : t('Аяқталған')}</span><h3>{listing.title}</h3><small>{listing.city}{listing.district ? ` · ${listing.district}` : ''}</small></div><div className="quick"><Link className="social-text-link" href={`/board?listing=${encodeURIComponent(listing.id)}`}>{t('Толығырақ')}</Link>{own && !blocked && <Link className="social-text-link" href={`/create?edit=${encodeURIComponent(listing.id)}`}><Pencil size={15} />{t('Өңдеу')}</Link>}</div></article>)}</div> : <div className="card social-empty"><p>{own ? t('Әзірге жарияланымдарыңыз жоқ.') : t('Әзірге жарияланым жоқ.')}</p>{own && !blocked && <Link className="button primary" href="/create">{t('Алғашқы жарияланым')}</Link>}</div>}
  </section>;
}
