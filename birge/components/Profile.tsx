'use client';

import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { redirect } from 'next/navigation';
import { useSiteSearchParams } from '@/lib/use-site-search-params';
import { Suspense } from 'react';
import { useBirge } from '@/components/AppProvider';
import { isAdminSection } from '@/components/admin/sections';
import { AccountSettings } from '@/components/profile/AccountSettings';
import { ProfileCard } from '@/components/profile/ProfileCard';
import { ProfileListings } from '@/components/profile/ProfileListings';
import { ProfileReports } from '@/components/profile/ProfileReports';
import { ProfileReviews } from '@/components/profile/ProfileReviews';
import { UsageFeedback } from '@/components/profile/UsageFeedback';
import { useProfileActions } from '@/components/profile/useProfileActions';

function ProfileContent() {
  const { t } = useLanguage();
  const { data, loading, error: connectionError, refresh } = useBirge();
  const searchParams = useSiteSearchParams();
  const requestedUser = searchParams.get('user');
  const actions = useProfileActions(requestedUser);

  const requestedAdmin = searchParams.get('admin');
  if (requestedAdmin !== null) {
    const params = new URLSearchParams(searchParams);
    params.delete('admin');
    const path = isAdminSection(requestedAdmin) ? '/admin/' + requestedAdmin : '/admin';
    redirect(path + (params.size ? '?' + params : ''));
  }

  if (!data) return <><h1>{t('Профиль')}</h1><section className="card social-empty">{loading ? <p role="status">{t('Профиль жүктелуде…')}</p> : <><p role="alert">{t(connectionError || 'Профиль жүктелмеді.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайта жүктеу')}</button></>}</section></>;
  if (searchParams.get('settings') === 'account') return <AccountSettings profile={data.profile} />;
  const own = !requestedUser || requestedUser === data.profile.id;
  const person = own ? data.profile : data.people.find(candidate => candidate.id === requestedUser);
  if (!person || person.deleted) return <section className="card social-empty"><h1>{t('Профиль қолжетімсіз')}</h1><p>{t('Бұл аккаунт жойылған немесе тізімде жоқ.')}</p><Link className="button soft" href="/people">{t('Адамдарды табу')}</Link>{data.profile.role === 'admin' && requestedUser && <Link className="button soft" href={`/admin/users?target=${encodeURIComponent(requestedUser)}`}>{t('Басқару панелінен қарау')}</Link>}</section>;
  const listings = data.listings.filter(listing => listing.ownerId === person.id);
  const reviews = data.reviews.filter(review => review.targetUserId === person.id);

  return <div className="social-page">
    <div className="social-heading"><h1>{own ? t('Менің профилім') : t('Профиль')}</h1>{!own && <Link className="social-text-link" href="/people">{t('Барлық адамдар')}</Link>}</div>
    {connectionError && <p className="social-error" role="alert">{t(connectionError)}</p>}
    <ProfileCard person={person} own={own} viewerBlocked={data.profile.blocked} listingCount={listings.length} actions={actions} />
    <ProfileReviews person={person} own={own} viewerId={data.profile.id} viewerBlocked={data.profile.blocked} reviews={reviews} people={data.people} />
    {own && person.role === 'user' && !person.isDemo && !person.blocked && <UsageFeedback key={person.id} />}
    <ProfileListings listings={listings} own={own} blocked={person.blocked} />
    {own && <ProfileReports reports={data.reports} reporterId={data.profile.id} />}
  </div>;
}

export default function Profile() {
  const { t } = useLanguage();
  return <Suspense fallback={<p role="status">{t('Профиль жүктелуде…')}</p>}><ProfileContent /></Suspense>;
}
