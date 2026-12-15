'use client';

import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Plus, Users, X } from 'lucide-react';
import { listingCategories } from '@/lib/listings';
import { relatedListings } from '@/lib/ml/related';
import { useBirge } from '@/components/AppProvider';
import { ListingCard } from './listings/ListingCard';
import Listings from './Listings';

export default function Home() {
  const { t } = useLanguage();
  const { data } = useBirge();
  const suggestions = useMemo(() => data?.favorites.length
    ? relatedListings(data.listings, data.favorites, { limit: 3, excludeOwnerId: data.profile.id })
    : [], [data]);
  const [showBanner, setShowBanner] = useState(true);
  const listingsHeading = useRef<HTMLHeadingElement>(null);
  const Heading = showBanner ? 'h2' : 'h1';
  useEffect(() => {
    try { setShowBanner(sessionStorage.getItem('birge.home-banner.hidden') !== '1'); } catch {}
  }, []);
  function skipBanner() {
    setShowBanner(false);
    try { sessionStorage.setItem('birge.home-banner.hidden', '1'); } catch {}
    requestAnimationFrame(() => {
      listingsHeading.current?.focus({ preventScroll: true });
      listingsHeading.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
  return <>
    {showBanner && <section className="hero" aria-label={t('Birge таныстыру баннері')}>
      <button className="hero-skip" type="button" onClick={skipBanner} aria-label={t('Баннерді өткізу')}>{t('Өткізу')}<X size={16} aria-hidden="true" /></button>
      <div className="hero-copy">
        <div className="eyebrow">{t('БІР ҚАЛА. МЫҢ МҮМКІНДІК.')}</div>
        <h1>{t('Бірге болсақ,')}<br />{t('бәрі мүмкін.')}</h1>
        <p>{t('Бөлісетін зат, көмектесетін адам,')}<br />{t('оқитын орын — бәрі осы жерде.')}</p>
        <Link className="button gold" href="/board"><ArrowRight size={22} />{t('Мүмкіндіктерді қарау')}</Link>
      </div>
      <div className="hero-art" aria-hidden="true" />
    </section>}
    <section className="services" aria-label={t('Birge қызметтері')}>
      {listingCategories.filter(category => category.id !== 'task').map(({ id, name, text, icon: Icon }) => (
        <Link className="card service" key={id} href={'/board?category=' + id}>
          <span className={'symbol ' + id}><Icon /></span><div><strong>{t(name)}</strong><small>{t(text)}</small></div>
        </Link>
      ))}
    </section>
    <div className="quick">
      <Link href="/people" className="button soft"><Users size={22} />{t('Адамдарды табу')}</Link>
      <Link href="/create/task" className="button soft"><Plus size={21} />{t('Ақылы тапсырма')}</Link>
    </div>
    <section><div className="section-heading"><Heading className="home-listings-title" ref={listingsHeading} tabIndex={-1}>{t('Хабарландырулар')}</Heading><Link className="text-button" href="/board">{t('Барлығын қарау')}<ArrowRight size={18} /></Link></div><p>{t('Кішкентай әрекеттен үлкен жақсылық басталады.')}</p><Listings limit={4} /></section>
    {suggestions.length > 0 && <section aria-labelledby="favorite-suggestions">
      <div className="section-heading"><h2 id="favorite-suggestions">{t('Таңдаулыларыңа ұқсас')}</h2></div>
      <div className="listing-grid">{suggestions.map(listing => <ListingCard key={listing.id} listing={listing} />)}</div>
    </section>}
  </>;
}
