import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { Check, MessageCircle, Pencil, Settings, ShieldCheck, Sparkles, UserCheck, UserPlus } from 'lucide-react';
import { ReportForm } from '@/components/listings/ReportForm';
import { Avatar } from '@/components/Avatar';
import type { UserProfile } from '@/lib/types';
import { ProfileEditForm } from './ProfileEditForm';
import type { ProfileActions } from './useProfileActions';

function phoneLabel(value: string) {
  return value.replace(/^(\+7)(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 ($2) $3-$4-$5');
}

type ProfileCardProps = {
  person: UserProfile;
  own: boolean;
  viewerBlocked: boolean;
  listingCount: number;
  actions: ProfileActions;
};

export function ProfileCard({ person, own, viewerBlocked, listingCount, actions }: ProfileCardProps) {
  const { t } = useLanguage();
  const { editing, saved, busy, error, editButton, edit, follow, message } = actions;
  const trust = person.trustScore;
  const trustLevelLabel = trust.level === 'high' ? 'Жоғары сенім' : trust.level === 'low' ? 'Төмен сенім' : 'Орташа сенім';
  return <article className="card panel profile-card social-profile">
    {editing && own && !person.blocked ? <ProfileEditForm actions={actions} /> : <>
      <div className="social-profile-identity"><Avatar person={person} large /><div><div className="social-name-line"><h2>{person.name}</h2>{person.isDemo && <span className="social-tag">{t('Үлгі')}</span>}{person.role === 'admin' && <span className="admin-badge"><ShieldCheck size={14} />{t('Әкімші')}</span>}{person.blocked && <span className="admin-status blocked">{t('Бұғатталған')}</span>}</div><small>{person.handle} · {person.city}</small></div></div>
      <div className={`trust-score-box trust-${trust.level}`} aria-label={t('Сенім индексі (ML)')}>
        <div className="trust-score-head">
          <div className="trust-score-title">
            <Sparkles size={17} />
            <strong>{t('Сенім индексі (ML)')}</strong>
            <span className={`trust-level-pill trust-${trust.level}`}>{t(trustLevelLabel)}</span>
          </div>
          <span className="trust-score-percent">{trust.percent}%</span>
        </div>
        <div className="trust-score-bar" role="progressbar" aria-valuenow={trust.percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="trust-score-fill" style={{ width: `${trust.percent}%` }} />
        </div>
        <small className="trust-score-meta">
          {trust.reviewCount > 0
            ? t('Пікірлер: {total} (оң: {pos} · бейтарап: {neu} · теріс: {neg}) · Орташа баға: {avg}/5 · ML оң тональдігі: {ml}%', {
              total: trust.reviewCount,
              pos: trust.positiveReviews,
              neu: trust.neutralReviews,
              neg: trust.negativeReviews,
              avg: trust.averageRating,
              ml: trust.mlSentimentPercent,
            })
            : t('Базалық ML болжамы · Пікірлер мен откликтар қосылғанда пайыз автоматты түрде өзгереді.')}
        </small>
      </div>
      <p className="profile-bio">{person.bio || t('Өзі туралы әлі жазбаған.')}</p>
      {own && person.phone && <div className="moderation-notice"><strong>{t('Аккаунт нөмірі: {phone}', { phone: phoneLabel(person.phone) })}</strong><small>{t('Бұл нөмір тек өзіңізге көрінеді.')}</small></div>}
      {person.blocked && <p className="moderation-notice" role="status">{t('Бұл аккаунт бұғатталған.')} {person.blockReason && <>{t('Себебі: {reason}', { reason: person.blockReason })}</>}</p>}
      <div className="social-stats"><div><strong>{listingCount}</strong><small>{t('жарияланым')}</small></div><div><strong>{person.followers}</strong><small>{t('оқырман')}</small></div><div><strong>{person.following}</strong><small>{t('жазылым')}</small></div></div>
      <div className="quick">{own ? <><button ref={editButton} className="button soft" type="button" disabled={person.blocked} onClick={edit}><Pencil size={19} />{t('Профильді өңдеу')}</button><Link className="button soft" href="/profile?settings=account"><Settings size={19} />{t('Аккаунт баптаулары')}</Link></> : <>
        <button className={`button ${person.followed ? 'soft' : 'primary'}`} type="button" disabled={busy || (person.blocked && !person.followed) || viewerBlocked} aria-pressed={person.followed} onClick={() => void follow(person)}>{person.followed ? <UserCheck size={18} /> : <UserPlus size={18} />}{person.followed ? t('Жазылдым') : t('Жазылу')}</button>
        <button className="button soft" type="button" disabled={busy || person.blocked || viewerBlocked} onClick={() => void message(person.id)}><MessageCircle size={18} />{t('Хат жазу')}</button>
      </>}</div>
      {!own && <ReportForm key={person.id} targetType="user" targetId={person.id} />}
      {error && <p className="social-error" role="alert">{t(error)}</p>}
    </>}
    {saved && <p className="profile-saved" role="status"><Check size={18} />{t('Өзгерістер сақталды.')}</p>}
    {person.isDemo && <small>{t('Бұл — үлгі профиль. Автоматты жауап жіберілмейді.')}</small>}
  </article>;
}
