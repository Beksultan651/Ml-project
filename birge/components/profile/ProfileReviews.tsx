'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { MessageSquarePlus, Sparkles, Star, ThumbsDown, ThumbsUp, Minus, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { useBirge } from '@/components/AppProvider';
import { useLanguage } from '@/components/LanguageProvider';
import type { ReviewSentiment, UserProfile, UserReview } from '@/lib/types';

type ProfileReviewsProps = {
  person: UserProfile;
  own: boolean;
  viewerId: string;
  viewerBlocked: boolean;
  reviews: UserReview[];
  people: UserProfile[];
};

const KIND_OPTIONS: readonly { value: ReviewSentiment; label: string; defaultRating: number }[] = [
  { value: 'positive', label: 'Оң отклик', defaultRating: 5 },
  { value: 'neutral', label: 'Бейтарап', defaultRating: 3 },
  { value: 'negative', label: 'Теріс отклик', defaultRating: 1 },
];

function sentimentLabel(sentiment: ReviewSentiment) {
  if (sentiment === 'positive') return 'Оң';
  if (sentiment === 'negative') return 'Теріс';
  return 'Бейтарап';
}

export function ProfileReviews({ person, own, viewerId, viewerBlocked, reviews, people }: ProfileReviewsProps) {
  const { t, locale } = useLanguage();
  const { mutate } = useBirge();
  const existing = reviews.find(item => item.authorId === viewerId);

  const [kind, setKind] = useState<ReviewSentiment>(existing?.kind ?? 'positive');
  const [rating, setRating] = useState<number>(existing?.rating ?? 5);
  const [body, setBody] = useState<string>(existing?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    setKind(existing?.kind ?? 'positive');
    setRating(existing?.rating ?? 5);
    setBody(existing?.body ?? '');
    setError('');
    setSavedNotice('');
  }, [person.id, existing?.id, existing?.updatedAt]);

  function chooseKind(next: ReviewSentiment, defaultRating: number) {
    setKind(next);
    setRating(defaultRating);
    setSavedNotice('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || own || viewerBlocked) return;
    const clean = body.trim();
    if (clean.length < 3) {
      setError('Пікір мәтіні кемінде 3 таңбадан тұруы керек.');
      return;
    }
    setBusy(true);
    setError('');
    setSavedNotice('');
    try {
      await mutate({
        action: 'submitReview',
        data: { targetUserId: person.id, kind, rating, body: clean },
      });
      setSavedNotice('Пікір сақталды — сенім индексі қайта есептелді.');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Пікірді сақтау мүмкін болмады.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || !existing) return;
    setBusy(true);
    setError('');
    setSavedNotice('');
    try {
      await mutate({ action: 'deleteReview', data: { targetUserId: person.id } });
      setKind('positive');
      setRating(5);
      setBody('');
      setSavedNotice('Пікіріңіз жойылды — сенім индексі жаңартылды.');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Пікірді жою мүмкін болмады.');
    } finally {
      setBusy(false);
    }
  }

  const authorLookup = new Map(people.map(member => [member.id, member]));

  return (
    <section className="card panel profile-reviews" aria-labelledby="profile-reviews-heading">
      <div className="social-heading">
        <div>
          <h2 id="profile-reviews-heading">{t('Пікірлер мен откликтар')}</h2>
          <p>{t('ML-модель әр пікірдің мәтіні мен бағасын талдап, профильдегі сенім пайызын жаңартады.')}</p>
        </div>
        <span className="social-tag">{t('{count} пікір', { count: reviews.length })}</span>
      </div>

      {!own && !viewerBlocked && (
        <form className="review-form" onSubmit={submit}>
          <div className="review-kind-group" role="group" aria-label={t('Отклик түрі')}>
            {KIND_OPTIONS.map(option => (
              <button
                key={option.value}
                type="button"
                className={`button review-kind-btn ${kind === option.value ? 'primary' : 'soft'} kind-${option.value}`}
                aria-pressed={kind === option.value}
                disabled={busy}
                onClick={() => chooseKind(option.value, option.defaultRating)}
              >
                {option.value === 'positive' ? <ThumbsUp size={16} /> : option.value === 'negative' ? <ThumbsDown size={16} /> : <Minus size={16} />}
                {t(option.label)}
              </button>
            ))}
          </div>

          <div className="review-rating-row" role="group" aria-label={t('Баға')}>
            <span className="review-rating-label">{t('Баға')}:</span>
            <div className="review-stars">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  className={`review-star-btn ${star <= rating ? 'active' : ''}`}
                  aria-label={`${star}/5`}
                  aria-pressed={star === rating}
                  disabled={busy}
                  onClick={() => { setRating(star); setSavedNotice(''); }}
                >
                  <Star size={18} fill={star <= rating ? 'currentColor' : 'none'} />
                </button>
              ))}
              <small className="review-rating-value">{rating}/5</small>
            </div>
          </div>

          <label className="review-textarea-label">
            <span className="social-sr-only">{t('Пікір мәтіні')}</span>
            <textarea
              rows={3}
              maxLength={1000}
              disabled={busy}
              value={body}
              onChange={event => { setBody(event.target.value); setSavedNotice(''); }}
              placeholder={t('Бұл адаммен жұмыс істеу немесе қарым-қатынас тәжірибеңізді жазыңыз…')}
            />
          </label>

          {error && <p className="social-error" role="alert">{t(error)}</p>}
          {savedNotice && <p className="profile-saved" role="status">{t(savedNotice)}</p>}

          <div className="quick">
            <button className="button primary" type="submit" disabled={busy}>
              <MessageSquarePlus size={18} />
              {busy ? t('Сақталуда…') : existing ? t('Пікірді жаңарту') : t('Пікір қалдыру')}
            </button>
            {existing && (
              <button className="button soft" type="button" disabled={busy} onClick={() => void remove()}>
                <Trash2 size={17} />
                {t('Пікірді жою')}
              </button>
            )}
          </div>
        </form>
      )}

      {reviews.length === 0 ? (
        <p className="review-empty">
          {own
            ? t('Профиліңізге әзірге пікір жазылмаған. Басқа қолданушылар пікір қалдырғанда сенім пайызы жаңарады.')
            : t('Әзірге пікір жоқ. Алғашқы откликті қалдырыңыз — ML-скор бірден жаңарады.')}
        </p>
      ) : (
        <ul className="review-list">
          {reviews.map(review => {
            const author = authorLookup.get(review.authorId);
            const authorName = author?.name ?? t('Пайдаланушы');
            const authorHandle = author?.handle ?? '';
            const href = review.authorId === viewerId ? '/profile' : `/profile?user=${encodeURIComponent(review.authorId)}`;
            return (
              <li key={review.id} className="review-item">
                <div className="review-item-head">
                  <Link className="review-author" href={href}>
                    {author && <Avatar person={author} />}
                    <div>
                      <strong>{authorName}</strong>
                      {authorHandle && <small>{authorHandle}</small>}
                    </div>
                  </Link>
                  <div className="review-badges">
                    <span className={`review-pill sentiment-${review.kind}`}>
                      {t(sentimentLabel(review.kind))} · {review.rating}/5
                    </span>
                    <span className={`review-pill ml-pill sentiment-${review.mlSentiment}`} title={t('ML мәтін талдауы')}>
                      <Sparkles size={12} />
                      {t('ML: {label}', { label: t(sentimentLabel(review.mlSentiment)) })}
                    </span>
                  </div>
                </div>
                <p className="review-body">{review.body}</p>
                <small className="review-date">
                  <time dateTime={review.updatedAt}>{new Date(review.updatedAt).toLocaleString(locale)}</time>
                </small>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
