import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Heart, MapPin, MessageCircle, Pencil, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useBirge } from '@/components/AppProvider';
import { listingCategories, priceLabel } from '@/lib/listings';
import { relatedListings } from '@/lib/ml/related';
import { ListingCard } from './ListingCard';
import type { Action } from '@/lib/types';
import { ReportForm } from './ReportForm';

export function ListingDetail({ id }: { id: string }) {
  const { t, locale, language } = useLanguage();
  const { data, loading, error: loadError, mutate, refresh } = useBirge();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const admin = data?.profile.role === 'admin' && !data.profile.blocked;
  const listing = (admin ? data?.moderation?.listings ?? data?.listings : data?.listings)?.find(item => item.id === id);
  const similar = useMemo(() => relatedListings(data?.listings ?? [], [id]), [data?.listings, id]);
  if (loading && !data) return <p role="status">{t('Хабарландыру жүктелуде…')}</p>;
  if (!data) return <div className="card panel"><p role="alert">{t(loadError || 'Хабарландыруды жүктеу мүмкін болмады.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайталау')}</button></div>;
  if (!listing) return <div className="card panel"><h1>{t('Хабарландыру қолжетімсіз')}</h1><p>{t('Хабарландыру жойылған, әкімші тарапынан жасырылған немесе сілтемесі қате болуы мүмкін.')}</p><Link className="button soft" href="/board">{t('Іздеуге оралу')}</Link>{data.profile.role === 'admin' && !data.profile.blocked && <Link className="text-button" href={'/admin/listings?target=' + encodeURIComponent(id)}><ShieldCheck size={18} />{t('Әкімші панелінен тексеру')}</Link>}</div>;
  const own = listing.ownerId === data.profile.id;
  const author = own ? data.profile : (admin ? data.moderation?.users ?? data.people : data.people).find(person => person.id === listing.ownerId);
  const category = listingCategories.find(item => item.id === listing.category)!;
  const Icon = category.icon;
  const favorite = data.favorites.includes(listing.id);
  const blocked = data.profile.blocked;
  const canManage = own || admin;
  const unavailable = listing.moderation === 'removed' || author?.blocked || author?.deleted;

  async function perform(command: Action, after?: (id?: string) => void) {
    if (busy || blocked) return;
    setBusy(true);
    setError('');
    try { const result = await mutate(command); after?.(result.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Әрекетті орындау мүмкін болмады.'); }
    finally { setBusy(false); }
  }

  function remove() {
    if (blocked || busy) return;
    const description = admin && !own ? t('{author} жариялаған «{title}» хабарландыруын әкімші ретінде біржола жоясыз. Қалпына келтіру мүмкін болмайды. Жалғастыру керек пе?', { author: author?.name ?? t('Қатысушы'), title: listing?.title ?? '' }) : t('Бұл хабарландыруды біржола жою керек пе? Қалпына келтіру мүмкін болмайды.');
    if (!window.confirm(description)) return;
    void perform({ action: 'deleteListing', data: { id } }, () => router.push(admin && !own ? '/admin/listings' : '/board?mine=1'));
  }

  return <>
    <Link className="text-button back-link" href="/board"><ArrowLeft size={18} />{t('Хабарландыруларға оралу')}</Link>
    <article className="card listing-detail">
      {listing.image && <img className="detail-image" src={listing.image} alt={listing.title} />}
      <div className="detail-content"><div className="section-heading"><span className={'symbol ' + listing.category}><Icon /></span><span className="listing-badge">{listing.status === 'active' ? t('Белсенді') : t('Аяқталды')}</span></div>
        <p className="detail-category">{t(category.name)}</p><h1>{listing.title}</h1><strong className="detail-price">{priceLabel(listing.price, locale, t)}</strong>
        <p className="detail-location"><MapPin size={18} />{listing.city}, {listing.district}</p><p className="detail-description">{listing.description}</p>
        <small>{t('Жарияланған күні:')} {new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(listing.createdAt))}</small>
        <div className="detail-author"><div><strong>{author?.name ?? t('Қатысушы')}</strong><small>{author?.handle}{own ? t(' · Сенің хабарландыруың') : ''}</small></div>{author?.isDemo && <span className="listing-badge">{t('Үлгі')}</span>}</div>
        {author?.isDemo && <small>{t('Бұл — үлгі профиль. Автоматты жауап берілмейді.')}</small>}
        {admin && <div className="moderation-notice" role="status"><strong>{t('Әкімші мүмкіндіктері')}</strong><p>{t('Хабарландыруды өңдеуге, күйін өзгертуге немесе біржола жоюға болады. Әрекеттер журналда сақталады.')}</p>{unavailable && <p>{t('Бұл хабарландыру жалпы тақтада көрсетілмейді.')}{listing.moderationReason && <> {t('Себебі:')} {listing.moderationReason}</>}</p>}</div>}
        {blocked && <div className="moderation-notice" role="status"><strong>{t('Аккаунтың бұғатталған.')}</strong><p>{t('Хабарландыруларды көруге болады. Жазу, сақтау және өңдеу әрекеттері қолжетімсіз.')}{data.profile.blockReason && <> {t('Себебі:')} {data.profile.blockReason}</>}</p></div>}
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <div className="listing-actions">
          {!own && <button className="button primary" type="button" disabled={busy || blocked || Boolean(author?.blocked || author?.deleted)} onClick={() => void perform({ action: 'conversation', data: { members: [listing.ownerId] } }, conversationId => { if (!conversationId) throw new Error('Чаттың мекенжайы алынбады. Қайталап көр.'); router.push('/chats?conversation=' + conversationId); })}><MessageCircle size={19} />{t('Авторға жазу')}</button>}
          <button className="button soft" type="button" disabled={busy || blocked || (!favorite && Boolean(unavailable))} aria-pressed={favorite} onClick={() => void perform({ action: 'favorite', data: { id, enabled: !favorite } })}><Heart size={19} fill={favorite ? 'currentColor' : 'none'} />{favorite ? t('Таңдаулыдан алу') : t('Таңдаулыға қосу')}</button>
          {canManage && <>{blocked ? <button className="button primary" type="button" disabled><Pencil size={18} />{t('Өңдеу')}</button> : <Link className="button primary" href={'/create?edit=' + id}><Pencil size={18} />{t('Өңдеу')}</Link>}<button className="button soft" type="button" disabled={busy || blocked} onClick={() => void perform({ action: 'listingStatus', data: { id, status: listing.status === 'active' ? 'completed' : 'active' } })}>{listing.status === 'active' ? <CheckCircle2 size={18} /> : <RotateCcw size={18} />}{listing.status === 'active' ? t('Аяқталды деп белгілеу') : t('Қайта ашу')}</button><button className="button danger-button" type="button" disabled={busy || blocked} onClick={remove}><Trash2 size={18} />{t('Жою')}</button></>}
          {data.profile.role === 'admin' && !blocked && <Link className="button soft" href={'/admin/listings?target=' + encodeURIComponent(id)}><ShieldCheck size={18} />{t('Хабарландыруды басқару')}</Link>}
        </div>
        {!own && !blocked && !unavailable && <ReportForm targetType="listing" targetId={id} />}
        {busy && <p role="status">{t('Өзгерістер сақталуда…')}</p>}
      </div>
    </article>
    {!unavailable && listing.status === 'active' && <section aria-labelledby="similar-listings-heading">
      <h2 id="similar-listings-heading">{{ kk: 'Ұқсас хабарландырулар', ru: 'Похожие объявления', en: 'Similar listings' }[language]}</h2>
      {similar.length ? <div className="listing-grid">{similar.map(item => <ListingCard key={item.id} listing={item} />)}</div>
        : <p>{{ kk: 'Әзірге осы тақырыпқа ұқсас басқа хабарландыру жоқ.', ru: 'Других объявлений на эту тему пока нет.', en: 'There are no other listings on this topic yet.' }[language]}</p>}
    </section>}
  </>;
}
