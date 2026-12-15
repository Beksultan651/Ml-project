import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyReviewSentiment, predictUserTrustScore } from '../lib/ml/user-trust-score.ts';
import { LocalStore } from '../lib/data.ts';

test('ML sentiment classifier recognises positive, negative and negated reviews in kk/ru/en', () => {
  const posKk = classifyReviewSentiment('Өте жауапты адам, уақытында келіп көмектесті, рахмет!');
  const negKk = classifyReviewSentiment('Алдап кетті, жауап бермеді, уәдесін орындамады.');
  const posRu = classifyReviewSentiment('Надёжный и вежливый пользователь, всё быстро и качественно, рекомендую!');
  const negRu = classifyReviewSentiment('Очень грубый, опоздал и не рекомендую никому.');
  const posEn = classifyReviewSentiment('Very reliable and helpful neighbor, fast response, highly recommend!');
  const negEn = classifyReviewSentiment('Completely unreliable, ghosted me and did not show up.');

  assert.equal(posKk.label, 'positive');
  assert.ok(posKk.score > 0.2);
  assert.equal(negKk.label, 'negative');
  assert.ok(negKk.score < -0.2);

  assert.equal(posRu.label, 'positive');
  assert.ok(posRu.score > 0.2);
  assert.equal(negRu.label, 'negative');
  assert.ok(negRu.score < -0.2);

  assert.equal(posEn.label, 'positive');
  assert.ok(posEn.score > 0.2);
  assert.equal(negEn.label, 'negative');
  assert.ok(negEn.score < -0.2);
});

test('predictUserTrustScore dynamically shifts percentage based on reviews, ML text sentiment and risk', () => {
  const base = predictUserTrustScore({
    reviews: [],
    completedListings: 0,
    activeListings: 1,
    followers: 0,
    openReports: 0,
    resolvedReports: 0,
    accountRisk: 0,
    blocked: false,
  });
  assert.ok(base.percent >= 55 && base.percent <= 68, `unexpected baseline ${base.percent}`);
  assert.equal(base.level, 'medium');

  const withPositive = predictUserTrustScore({
    reviews: [
      { rating: 5, kind: 'positive', text: 'Өте жауапты, уақытында көмектесті, рахмет!' },
      { rating: 5, kind: 'positive', text: 'Отличный и надёжный человек, рекомендую!' },
    ],
    completedListings: 1,
    activeListings: 1,
    followers: 3,
    openReports: 0,
    resolvedReports: 0,
    accountRisk: 0,
    blocked: false,
  });
  assert.ok(withPositive.percent > base.percent + 15);
  assert.equal(withPositive.level, 'high');

  const withNegative = predictUserTrustScore({
    reviews: [
      { rating: 1, kind: 'negative', text: 'Алдап кетті, жауап бермеді, өте нашар!' },
      { rating: 1, kind: 'negative', text: 'Обманул и пропал, не рекомендую!' },
    ],
    completedListings: 0,
    activeListings: 1,
    followers: 0,
    openReports: 1,
    resolvedReports: 0,
    accountRisk: 2,
    blocked: false,
  });
  assert.ok(withNegative.percent < 35);
  assert.equal(withNegative.level, 'low');

  // Even with the same numeric rating, ML sentiment from review text changes the score.
  const sameRatingPosText = predictUserTrustScore({
    reviews: [{ rating: 3, kind: 'neutral', text: 'Өте жауапты, тамаша көмектесті, рахмет!' }],
    completedListings: 0, activeListings: 0, followers: 0, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
  });
  const sameRatingNegText = predictUserTrustScore({
    reviews: [{ rating: 3, kind: 'neutral', text: 'Алдады, өте дөрекі және жауап бермеді!' }],
    completedListings: 0, activeListings: 0, followers: 0, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
  });
  assert.ok(sameRatingPosText.percent > sameRatingNegText.percent);
});

test('LocalStore stores reviews and updates profile trustScore dynamically on submit, edit, and delete', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());

  const target = store.loginVerifiedPhone('+77070000401', '192.0.2.41').userId;
  const reviewerA = store.loginVerifiedPhone('+77070000402', '192.0.2.42').userId;
  const reviewerB = store.loginVerifiedPhone('+77070000403', '192.0.2.43').userId;

  const getTarget = viewer => store.snapshot(viewer).people.find(p => p.id === target);
  const initialPercent = getTarget(reviewerA).trustScore.percent;

  // Cannot review own profile
  assert.throws(
    () => store.act(target, { action: 'submitReview', data: { targetUserId: target, kind: 'positive', rating: 5, body: 'Өзіме жақсы пікір' } }),
    { status: 400 },
  );

  // Positive reviews raise trustScore %
  store.act(reviewerA, {
    action: 'submitReview',
    data: { targetUserId: target, kind: 'positive', rating: 5, body: 'Өте жауапты адам, уақытында көмектесті, рахмет!' },
  });
  const afterOnePositive = getTarget(reviewerA).trustScore;
  assert.equal(afterOnePositive.reviewCount, 1);
  assert.equal(afterOnePositive.positiveReviews, 1);
  assert.ok(afterOnePositive.percent > initialPercent);
  assert.ok(store.snapshot(target).notifications.some(n => n.text.includes('5/5')));

  store.act(reviewerB, {
    action: 'submitReview',
    data: { targetUserId: target, kind: 'positive', rating: 5, body: 'Надёжный человек, быстро отвечает, рекомендую!' },
  });
  const afterTwoPositive = getTarget(reviewerA).trustScore;
  assert.equal(afterTwoPositive.reviewCount, 2);
  assert.ok(afterTwoPositive.percent > afterOnePositive.percent);

  // Changing a review to negative drops trustScore %
  store.act(reviewerA, {
    action: 'submitReview',
    data: { targetUserId: target, kind: 'negative', rating: 1, body: 'Алдап кетті, жауап бермеді, өте нашар!' },
  });
  const afterFlip = getTarget(reviewerA).trustScore;
  assert.equal(afterFlip.reviewCount, 2);
  assert.equal(afterFlip.positiveReviews, 1);
  assert.equal(afterFlip.negativeReviews, 1);
  assert.ok(afterFlip.percent < afterTwoPositive.percent);

  // Deleting reviews brings score back to baseline
  store.act(reviewerA, { action: 'deleteReview', data: { targetUserId: target } });
  store.act(reviewerB, { action: 'deleteReview', data: { targetUserId: target } });
  const afterDelete = getTarget(reviewerA).trustScore;
  assert.equal(afterDelete.reviewCount, 0);
  assert.equal(afterDelete.percent, initialPercent);
});
