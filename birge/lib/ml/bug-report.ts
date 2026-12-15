import artifact from './bug-report-model.json' with { type: 'json' };
import type { BugReportCategory } from '../bug-reports.ts';

const features: Record<string, number[]> = artifact.features;
const casefold: Record<string, string> = artifact.casefold;
const labels = artifact.labels as BugReportCategory[];

export function classifyBugReport(text: string): BugReportCategory | null {
  const normalized = Array.from(text.normalize('NFKC'), character => casefold[character] ?? character).join('');
  const tokens = normalized.match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  const counts = new Map<string, number>();
  for (const [index, token] of tokens.entries()) {
    const following = tokens[index + 1];
    const terms = following === undefined ? [token] : [token, token + ' ' + following];
    for (const term of terms) {
      if (Object.hasOwn(features, term)) counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  if (!counts.size) return null;

  // Reproduce sklearn's L2-normalized TF-IDF vector and multinomial linear scores.
  const weightedFeatures = [...counts].map(([term, count]) => ({
    values: features[term], weight: count * features[term][0],
  }));
  const norm = Math.sqrt(weightedFeatures.reduce((total, feature) => total + feature.weight ** 2, 0));
  const scores = artifact.intercepts.map((intercept, index) => weightedFeatures.reduce(
    (score, { values, weight }) => score + values[index + 1] * weight / norm,
    intercept,
  ));

  return labels[scores.indexOf(Math.max(...scores))];
}
