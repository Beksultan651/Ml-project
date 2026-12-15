import { classifyReviewSentiment, predictUserTrustScore } from '../lib/ml/user-trust-score.ts';

const sampleTexts = [
  { lang: 'kk', expected: 'positive', text: 'Өте жауапты адам, уақытында келіп көмектесті, көп рахмет!' },
  { lang: 'ru', expected: 'positive', text: 'Надёжный и вежливый сосед, быстро ответил и выручил, рекомендую!' },
  { lang: 'en', expected: 'positive', text: 'Very punctual and honest helper, smooth exchange, highly recommend!' },
  { lang: 'kk', expected: 'neutral', text: 'Қалыпты өтті, аздап кешікті бірақ бәрі орындалды.' },
  { lang: 'ru', expected: 'neutral', text: 'В целом всё нормально, обычная сделка без особенностей.' },
  { lang: 'kk', expected: 'negative', text: 'Алдап кетті, алдын ала ақша алып жауап бермей қойды.' },
  { lang: 'ru', expected: 'negative', text: 'Очень грубый, опоздал на час и не рекомендую с ним связываться.' },
  { lang: 'en', expected: 'negative', text: 'Completely unreliable, ghosted me and did not show up at all.' },
];

console.log('=== 1. SENTIMENT ANALYSIS EXAMPLES ===');
for (const item of sampleTexts) {
  const pred = classifyReviewSentiment(item.text);
  console.log(JSON.stringify({ ...item, predicted: pred.label, polarity: pred.score, confidence: pred.confidence }));
}

console.log('\n=== 2. DYNAMIC TRUST SCORE PROGRESSION ===');
const scenarios = [
  {
    name: 'Новый профиль (0 отзывов)',
    signals: { reviews: [], completedListings: 0, activeListings: 1, followers: 0, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false },
  },
  {
    name: '+1 положительный отзыв (kk, 5★)',
    signals: {
      reviews: [{ rating: 5, kind: 'positive', text: 'Өте жауапты адам, уақытында келіп көмектесті, көп рахмет!' }],
      completedListings: 1, activeListings: 1, followers: 2, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
    },
  },
  {
    name: '+3 положительных отзыва (kk/ru/en, 5★)',
    signals: {
      reviews: [
        { rating: 5, kind: 'positive', text: 'Өте жауапты адам, уақытында келіп көмектесті, көп рахмет!' },
        { rating: 5, kind: 'positive', text: 'Надёжный и вежливый сосед, быстро ответил и выручил, рекомендую!' },
        { rating: 5, kind: 'positive', text: 'Very punctual and honest helper, smooth exchange, highly recommend!' },
      ],
      completedListings: 3, activeListings: 2, followers: 8, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
    },
  },
  {
    name: 'Смешанные отзывы (2 полож. + 1 отриц.)',
    signals: {
      reviews: [
        { rating: 5, kind: 'positive', text: 'Өте жауапты адам, уақытында келіп көмектесті, көп рахмет!' },
        { rating: 5, kind: 'positive', text: 'Надёжный и вежливый сосед, быстро ответил и выручил, рекомендую!' },
        { rating: 1, kind: 'negative', text: 'Очень грубый, опоздал на час и не рекомендую с ним связываться.' },
      ],
      completedListings: 2, activeListings: 1, followers: 4, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
    },
  },
  {
    name: '2 негативных отзыва + 1 открытая жалоба',
    signals: {
      reviews: [
        { rating: 1, kind: 'negative', text: 'Алдап кетті, алдын ала ақша алып жауап бермей қойды.' },
        { rating: 1, kind: 'negative', text: 'Очень грубый, опоздал на час и не рекомендую с ним связываться.' },
      ],
      completedListings: 0, activeListings: 1, followers: 0, openReports: 1, resolvedReports: 0, accountRisk: 2, blocked: false,
    },
  },
  {
    name: 'Противоречие: оценка 5★, но негативный текст (ML ловит текст!)',
    signals: {
      reviews: [
        { rating: 5, kind: 'positive', text: 'Алдап кетті, жауап бермеді, өте нашар, ұсынбаймын!' },
      ],
      completedListings: 0, activeListings: 1, followers: 0, openReports: 0, resolvedReports: 0, accountRisk: 0, blocked: false,
    },
  },
];

for (const scenario of scenarios) {
  const result = predictUserTrustScore(scenario.signals);
  console.log(JSON.stringify({ name: scenario.name, ...result }));
}
