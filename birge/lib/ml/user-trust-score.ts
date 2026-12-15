import { reviewSentimentExamples, type ReviewSentiment, type ReviewSentimentExample } from './review-sentiment-examples.ts';

export type { ReviewSentiment };
export type TrustLevel = 'high' | 'medium' | 'low';

export type ReviewSentimentPrediction = {
  label: ReviewSentiment;
  score: number; // -1..+1 continuous polarity from ML probabilities (pPositive - pNegative)
  confidence: number; // 0..1
};

export type ReviewSignal = {
  rating: number;
  kind: ReviewSentiment;
  text: string;
  mlSentiment?: ReviewSentiment;
  mlScore?: number;
};

export type UserTrustSignals = {
  reviews: readonly ReviewSignal[];
  completedListings: number;
  activeListings: number;
  followers: number;
  openReports: number;
  resolvedReports: number;
  accountRisk: number; // 0..6 from Random Forest
  blocked: boolean;
};

export type UserTrustScore = {
  percent: number; // 0..100 integer
  level: TrustLevel;
  reviewCount: number;
  positiveReviews: number;
  neutralReviews: number;
  negativeReviews: number;
  averageRating: number;
  mlSentimentPercent: number; // 0..100 predicted positive sentiment ratio
};

const SENTIMENTS: readonly ReviewSentiment[] = ['positive', 'neutral', 'negative'];

const STOP_WORDS = new Set((
  'бұл мен мені маған менің және ол бір үшін да де та те бірақ менде оның ' +
  'это как что про для его мой мне на по из но при или это всё все был была было были ' +
  'the and for with this that their them was were are is to of in on it at my me we'
).split(' '));

const NEGATION_CUES = new Set([
  'не', 'нет', 'ни', 'без', 'никак', 'никогда',
  'емес', 'жоқ', 'еш', 'мүлде',
  'not', 'no', 'never', "don't", "didn't", "doesn't", "wasn't", "isn't", "can't", "won't", 'without',
]);

type SentimentModel = {
  weights: Map<string, [number, number, number]>;
};

function clean(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').replaceAll('’', "'");
}

function extractFeatures(text: string): Map<string, number> {
  const rawWords = clean(text).match(/[\p{L}']{2,}/gu) ?? [];
  const terms = new Map<string, number>();
  const kept: string[] = [];

  for (let i = 0; i < rawWords.length; i++) {
    const word = rawWords[i];
    const prev = i > 0 ? rawWords[i - 1] : '';
    const next = i + 1 < rawWords.length ? rawWords[i + 1] : '';
    if (STOP_WORDS.has(word)) continue;

    // Detect prefix negation (ru/en: "не рекомендую", "not reliable") or suffix negation (kk: "көмектескен жоқ", "сенімді емес")
    const negated = NEGATION_CUES.has(prev) || NEGATION_CUES.has(next);
    const token = negated && !NEGATION_CUES.has(word) ? `NOT_${word}` : word;
    terms.set(token, (terms.get(token) ?? 0) + 1);
    if (word.length >= 5 && !NEGATION_CUES.has(word)) {
      const stem = (negated ? 'NOT_~' : '~') + word.slice(0, 5);
      terms.set(stem, (terms.get(stem) ?? 0) + 0.7);
    }
    kept.push(token);
  }

  for (let i = 1; i < kept.length; i++) {
    const bigram = `${kept[i - 1]} ${kept[i]}`;
    terms.set(bigram, (terms.get(bigram) ?? 0) + 1.2);
  }
  return terms;
}

/** Train a class-balanced log-likelihood sentiment model on labelled kk/ru/en review examples. */
export function trainReviewSentimentModel(examples: readonly ReviewSentimentExample[] = reviewSentimentExamples): SentimentModel {
  const classCounts: [number, number, number] = [0, 0, 0];
  const termCounts = new Map<string, [number, number, number]>();

  for (const example of examples) {
    const idx = SENTIMENTS.indexOf(example.sentiment);
    if (idx < 0) continue;
    const features = extractFeatures(example.text);
    if (!features.size) continue;
    classCounts[idx] += 1;
    for (const term of features.keys()) {
      const row = termCounts.get(term) ?? [0, 0, 0];
      row[idx] += 1;
      termCounts.set(term, row);
    }
  }

  const total = classCounts[0] + classCounts[1] + classCounts[2];
  const averageClassSize = total / 3;
  const weights = new Map<string, [number, number, number]>();

  for (const [term, counts] of termCounts.entries()) {
    const balanced: [number, number, number] = [
      counts[0] * averageClassSize / Math.max(1, classCounts[0]),
      counts[1] * averageClassSize / Math.max(1, classCounts[1]),
      counts[2] * averageClassSize / Math.max(1, classCounts[2]),
    ];
    const avg = (balanced[0] + balanced[1] + balanced[2]) / 3;
    weights.set(term, [
      Math.log((balanced[0] + 0.5) / (avg + 0.5)),
      Math.log((balanced[1] + 0.5) / (avg + 0.5)),
      Math.log((balanced[2] + 0.5) / (avg + 0.5)),
    ]);
  }
  return { weights };
}

const defaultSentimentModel = trainReviewSentimentModel();

// Strong negation phrases that flip a positive word into negative even if unseen in training.
const NEGATED_POSITIVE_RE = /(?:^|[^\p{L}])(?:не\s+(?:рекоменд\p{L}*|совету\p{L}*|помог\p{L}*|отвеч\p{L}*|ответил\p{L}*|приш\p{L}*|приех\p{L}*|выполн\p{L}*|понрав\p{L}*|соответств\p{L}*|стоит|довол\p{L}*)|көмектескен\s+жоқ|көмектеспеді|жауап\s+бермеді|жауап\s+берген\s+жоқ|келмеді|орындамады|ұнамады|ұсынбаймын|сенімді\s+емес|сенуге\s+болмайды|not\s+(?:recommend\w*|reliable|helpful|good|honest|polite|safe)|didn'?t\s+(?:help|show|reply|respond|deliver|finish)|never\s+(?:replied|responded|showed|helped))/iu;

/** Predict review sentiment and continuous polarity (-1..+1) from free text in kk/ru/en. */
export function classifyReviewSentiment(input: string, model: SentimentModel = defaultSentimentModel): ReviewSentimentPrediction {
  const trimmed = input.trim();
  if (!trimmed) return { label: 'neutral', score: 0, confidence: 0 };

  const scores: [number, number, number] = [0, 0, 0];
  const features = extractFeatures(trimmed);
  let matched = 0;

  for (const [term, weight] of features.entries()) {
    const row = model.weights.get(term);
    if (!row) continue;
    matched += 1;
    scores[0] += weight * row[0];
    scores[1] += weight * row[1];
    scores[2] += weight * row[2];
  }

  if (NEGATED_POSITIVE_RE.test(clean(trimmed))) {
    scores[2] += 1.8;
    scores[0] -= 1.0;
    matched += 1;
  }

  if (!matched) return { label: 'neutral', score: 0, confidence: 0.25 };

  // Softmax with temperature scaling so probabilities stay calibrated.
  const temperature = 1.6;
  const maxScore = Math.max(scores[0], scores[1], scores[2]);
  const exps = scores.map(s => Math.exp((s - maxScore) / temperature));
  const sum = exps[0] + exps[1] + exps[2];
  const probs: [number, number, number] = [exps[0] / sum, exps[1] / sum, exps[2] / sum];

  const polarity = Number(Math.max(-1, Math.min(1, probs[0] - probs[2])).toFixed(4));
  let label: ReviewSentiment = 'neutral';
  if (polarity >= 0.18 && probs[0] >= probs[1]) label = 'positive';
  else if (polarity <= -0.18 && probs[2] >= probs[1]) label = 'negative';

  const confidence = Number(Math.max(...probs).toFixed(4));
  return { label, score: polarity, confidence };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/**
 * Predict a user's dynamic trust/reliability score in % (0..100) using:
 * - ML review text sentiment (kk/ru/en log-likelihood classifier),
 * - explicit review ratings (1..5) and response types (positive/neutral/negative),
 * - empirical Bayes smoothing so every new review shifts the score proportionally,
 * - marketplace reliability signals (completed listings, followers, reports, Random Forest risk).
 */
export function predictUserTrustScore(signals: UserTrustSignals): UserTrustScore {
  const reviews = signals.reviews;
  let positiveReviews = 0;
  let neutralReviews = 0;
  let negativeReviews = 0;
  let ratingSum = 0;
  let combinedPolaritySum = 0;
  let mlPositiveProbSum = 0;

  for (const review of reviews) {
    const rating = clamp(Math.round(review.rating), 1, 5);
    ratingSum += rating;

    const mlScore = typeof review.mlScore === 'number' && Number.isFinite(review.mlScore)
      ? clamp(review.mlScore, -1, 1)
      : classifyReviewSentiment(review.text).score;

    const ratingNorm = (rating - 3) / 2; // -1..+1
    const kindNorm = review.kind === 'positive' ? 1 : review.kind === 'negative' ? -1 : 0;

    // Combine ML text sentiment (45%), numeric rating (35%), and response type (20%).
    const effectivePolarity = 0.45 * mlScore + 0.35 * ratingNorm + 0.20 * kindNorm;
    combinedPolaritySum += effectivePolarity;
    mlPositiveProbSum += (mlScore + 1) / 2;

    if (review.kind === 'positive') positiveReviews += 1;
    else if (review.kind === 'negative') negativeReviews += 1;
    else neutralReviews += 1;
  }

  const reviewCount = reviews.length;
  // Bayesian prior shrinkage prevents 1 review from jumping immediately to 100% or 0%,
  // while still producing a clear, responsive change on every new review/response.
  const priorWeight = 2.0;
  const smoothedReviewSignal = combinedPolaritySum / (reviewCount + priorWeight);

  // Logistic regression scoring model (log-odds of reliability).
  let z = 0.40; // ~60% neutral baseline for a clean new profile
  z += 2.75 * smoothedReviewSignal;
  z += Math.min(0.45, Math.max(0, signals.completedListings) * 0.12);
  z += Math.min(0.20, Math.max(0, signals.activeListings) * 0.05);
  z += Math.min(0.20, Math.log1p(Math.max(0, signals.followers)) * 0.08);
  z -= Math.min(1.60, Math.max(0, signals.openReports) * 0.35);
  z -= Math.min(2.20, Math.max(0, signals.resolvedReports) * 0.70);
  z -= Math.min(1.50, Math.max(0, signals.accountRisk) * 0.28);
  if (signals.blocked) z -= 2.50;

  const percent = clamp(Math.round(sigmoid(z) * 100), 0, 100);
  const level: TrustLevel = percent >= 75 ? 'high' : percent >= 45 ? 'medium' : 'low';
  const averageRating = reviewCount ? Number((ratingSum / reviewCount).toFixed(1)) : 0;
  const mlSentimentPercent = reviewCount ? clamp(Math.round((mlPositiveProbSum / reviewCount) * 100), 0, 100) : 50;

  return {
    percent,
    level,
    reviewCount,
    positiveReviews,
    neutralReviews,
    negativeReviews,
    averageRating,
    mlSentimentPercent,
  };
}
