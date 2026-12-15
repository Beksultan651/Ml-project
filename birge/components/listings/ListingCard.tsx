import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { useState } from 'react';
import { Heart, MapPin } from 'lucide-react';
import { useBirge } from '@/components/AppProvider';
import { listingCategories, priceLabel } from '@/lib/listings';
import type { Listing } from '@/lib/types';

export function ListingCard({ listing }: { listing: Listing }) {
  const { t, locale } = useLanguage();
  const { data, mutate } = useBirge();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const category = listingCategories.find(item => item.id === listing.category)!;
  const Icon = category.icon;
  const author = listing.ownerId === data?.profile.id ? data.profile : data?.people.find(person => person.id === listing.ownerId);
  const favorite = data?.favorites.includes(listing.id) ?? false;
  const blocked = data?.profile.blocked ?? false;

  async function toggleFavorite() {
    if (busy || blocked) return;
    setBusy(true);
    setError('');
    try { await mutate({ action: 'favorite', data: { id: listing.id, enabled: !favorite } }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Таңдаулыға сақтау мүмкін болмады.'); }
    finally { setBusy(false); }
  }

  return <article className={'card listing listing-item' + (listing.image ? ' listing-has-image' : '')}>
    {listing.image && <Link className="listing-image-link" href={'/board?listing=' + listing.id} tabIndex={-1} aria-hidden="true"><img className="listing-image" src={listing.image} alt="" /></Link>}
    <div className="listing-top"><span className={'symbol ' + listing.category}><Icon /></span>
      <button type="button" className={'favorite-button' + (favorite ? ' selected' : '')} aria-label={favorite ? t('{title}: таңдаулыдан алып тастау', { title: listing.title }) : t('{title}: таңдаулыға қосу', { title: listing.title })} aria-pressed={favorite} disabled={busy || blocked} title={blocked ? t('Бұғатталған аккаунт таңдаулыларды өзгерте алмайды.') : undefined} onClick={toggleFavorite}><Heart size={20} fill={favorite ? 'currentColor' : 'none'} /></button>
    </div>
    <small className="listing-category">{t(category.name)}{listing.status === 'completed' && <span className="listing-badge">{t('Аяқталды')}</span>}</small>
    <h3 className="listing-title"><Link href={'/board?listing=' + listing.id}>{listing.title}</Link></h3>
    <p className="listing-excerpt">{listing.description}</p>
    <div className="listing-meta"><strong>{priceLabel(listing.price, locale, t)}</strong><small><MapPin size={15} />{listing.city}</small></div>
    <small className="listing-author">{author?.name ?? t('Қатысушы')}{author?.isDemo && <span className="listing-badge">{t('Үлгі')}</span>}</small>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
  </article>;
}
