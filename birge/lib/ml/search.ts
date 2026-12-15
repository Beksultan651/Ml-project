import type { Listing } from '../types.ts';

type Searchable = Pick<Listing, 'id' | 'title' | 'description' | 'city'>;
const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) ?? [];

// One insertion, deletion, substitution, or swap of neighbouring letters.
function nearWord(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** Fit BM25 document frequencies on the caller's eligible listings. No query history is stored. */
export function searchScores(rows: readonly Searchable[], input: string): Map<string, number> {
  const scores = new Map<string, number>();
  const query = normalize(input.trim());
  if (!query || !rows.length) return scores;
  const terms = [...new Set(words(query))];
  if (query.length > 180 || terms.length > 12) {
    for (const row of rows) {
      if (normalize([row.title, row.description, row.city].join(' ')).includes(query)) scores.set(row.id, 1);
    }
    return scores;
  }
  const frequency = new Map<string, number>();
  const docs = rows.map(row => {
    const title = normalize(row.title);
    const text = normalize([row.title, row.description, row.city].join(' '));
    const tokens = words(text);
    const counts = new Map<string, number>();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    for (const token of counts.keys()) frequency.set(token, (frequency.get(token) ?? 0) + 1);
    return { id: row.id, title, text, counts, length: tokens.length };
  });
  const averageLength = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length || 1;
  const vocabulary = [...frequency.keys()];
  const alternatives = terms.map(term => {
    if (frequency.has(term)) return [term];
    if (term.length < 5 || term.length > 32 || /\p{N}/u.test(term)) return [];
    return vocabulary.filter(word => nearWord(term, word));
  });
  for (const doc of docs) {
    const literal = doc.text.includes(query);
    let score = 0;
    let matched = 0;
    for (const [i, variants] of alternatives.entries()) {
      let best = 0;
      for (const word of variants) {
        const tf = doc.counts.get(word);
        if (!tf) continue;
        const df = frequency.get(word)!;
        const idf = Math.log1p((docs.length - df + 0.5) / (df + 0.5));
        const bm25 = idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * doc.length / averageLength));
        best = Math.max(best, bm25 * (word === terms[i] ? 1 : 0.55) * (doc.title.includes(word) ? 2 : 1));
      }
      if (best > 0) { score += best; matched++; }
    }
    if (literal || (terms.length > 0 && matched === terms.length && !/[+#]/.test(query))) {
      scores.set(doc.id, score + (literal ? 1 : 0) + (doc.title.includes(query) ? 2 : 0));
    }
  }
  return scores;
}
