import { createHash } from 'node:crypto';
import { spamExamples } from './spam-examples.ts';

function features(text: string): Set<string> {
  const words = (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => word.length > 2)
    .map(word => word.slice(0, 6));
  const terms = new Set(words);
  for (let i = 1; i < words.length; i++) terms.add(words[i - 1] + ' ' + words[i]);
  return terms;
}

// Multinomial naive Bayes with binary term counts and Laplace smoothing.
// The two classes have equal numbers of labelled documents, hence equal priors.
function train() {
  const counts = new Map<string, [number, number]>();
  const totals = [0, 0];
  for (const pair of spamExamples) {
    pair.forEach((text, label) => {
      for (const term of features(text)) {
        const entry = counts.get(term) ?? [0, 0];
        entry[label]++;
        totals[label]++;
        counts.set(term, entry);
      }
    });
  }
  const weights = new Map<string, number>();
  for (const [term, [ordinary, spam]] of counts) {
    const pSpam = (spam + 1) / (totals[1] + counts.size);
    const pOrdinary = (ordinary + 1) / (totals[0] + counts.size);
    weights.set(term, Math.log(pSpam / pOrdinary));
  }
  return weights;
}

const weights = train();
const defaultCutoff = 3.5;

export function classifyListingText(text: string, cutoff = defaultCutoff): 'review' | 'abstain' {
  let logOdds = 0, matchingWords = 0;
  for (const term of features(text)) {
    const weight = weights.get(term);
    if (weight === undefined) continue;
    logOdds += weight;
    if (!term.includes(' ') && weight > 0.4) matchingWords++;
  }
  return matchingWords >= 3 && logOdds >= cutoff ? 'review' : 'abstain';
}

const configuredCutoff = Number(process.env.BIRGE_SPAM_REVIEW_LOG_ODDS);
const cutoff = Number.isFinite(configuredCutoff) && configuredCutoff > 0 ? configuredCutoff : defaultCutoff;
const cached = new Map<string, boolean>();

// Keep only a bounded set of content hashes across admin refreshes.
export function spamReviewRevision(title: string, description: string): string | undefined {
  const revision = createHash('sha256').update(JSON.stringify([title, description])).digest('hex');
  let flagged = cached.get(revision);
  if (flagged === undefined) {
    flagged = classifyListingText(title + '\n' + description, cutoff) === 'review';
    if (cached.size >= 2048) cached.delete(cached.keys().next().value!);
    cached.set(revision, flagged);
  }
  return flagged ? revision : undefined;
}
