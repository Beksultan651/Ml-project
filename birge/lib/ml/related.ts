import type { Listing } from '../types.ts';

type Source = Pick<Listing, 'id' | 'ownerId' | 'title' | 'description' | 'status' | 'moderation'>;
type Options = { limit?: number; excludeOwnerId?: string };
type Document = { title: Set<string>; weights: Map<string, number>; norm: number };

const stopWords = new Set((
  'мен үшін және керек бірге бар осы өте жақсы жаңа тегін беремін іздеймін немесе болады біз сіз әрі шағын ' +
  'для или как мне наш это при есть ищу нужен продам отдам бесплатно новый новая новое хорошем состоянии ' +
  'the and with for from need looking this that free new good condition available want have offer selling'
).split(' '));

// Common marketplace vocabulary lets different languages share some features.
// The rest of the vocabulary comes directly from the visible listings.
const concepts: [RegExp, string][] = [
  [/^(кітапхана|библиотек|librar)/u, 'library'],
  [/^(кіта[пб]|книг|книж|books?$)/u, 'book'],
  [/^(оқулық|учебник|textbooks?$)/u, 'textbook'],
  [/^(велосипед|велобайк|bicycles?$|bikes?$)/u, 'bicycle'],
  [/^(ноутбук|лэптоп|laptops?$)/u, 'laptop'],
  [/^(компьютер|computers?$)/u, 'computer'],
  [/^(сөмке|рюкзак|backpacks?$)/u, 'bag'],
  [/^(калькулятор|calculators?$)/u, 'calculator'],
  [/^(математик|maths?$|mathematics$)/u, 'math'],
  [/^(алгебр|algebra$)/u, 'algebra'],
  [/^(геометри|geometr)/u, 'geometry'],
  [/^(ағылшын|английск|english$)/u, 'english'],
  [/^(мектеп|школ|schools?$)/u, 'school'],
  [/^(сабақ|сабағ|урок|lessons?$)/u, 'lesson'],
  [/^(жөндеу|ремонт|repair)/u, 'repair'],
  [/^(жеткізу|доставк|deliver)/u, 'delivery'],
  [/^(қолжазба|рукопис|manuscript)/u, 'manuscript'],
  [/^(ерікті|волонтер|volunteer)/u, 'volunteer'],
];

function publicText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
    .replace(/(?:https?:\/\/|www\.)\S+|[\p{L}\d._%+-]*@[\p{L}\d._-]+/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function terms(text: string): string[] {
  const words = text.match(/\p{L}{3,}/gu) ?? [];
  return words.filter(word => !stopWords.has(word)).map(word =>
    concepts.find(([pattern]) => pattern.test(word))?.[1] ?? word);
}

function document(title: string, description: string): Document {
  const headline = terms(title);
  const weights = new Map<string, number>();
  for (const term of [...headline, ...headline, ...terms(description)]) {
    weights.set(term, (weights.get(term) ?? 0) + 1);
  }
  return { title: new Set(headline), weights, norm: 0 };
}

function similarity(a: Document, b: Document) {
  let dot = 0, matches = 0, titleMatch = false;
  for (const [term, weight] of a.weights) {
    const other = b.weights.get(term);
    if (!other) continue;
    dot += weight * other;
    matches++;
    if (a.title.has(term) && b.title.has(term)) titleMatch = true;
  }
  if (matches < 2 && !titleMatch) return 0;
  return dot / (a.norm * b.norm);
}

/** Rank by TF-IDF cosine similarity to the closest seed, using only the public board. */
export function relatedListings<T extends Source>(
  listings: readonly T[], seedIds: readonly string[], { limit = 3, excludeOwnerId }: Options = {},
): T[] {
  if (!seedIds.length || limit <= 0) return [];
  const wanted = new Set(seedIds);
  const seenIds = new Set<string>();
  const corpus = new Map<string, Document>();
  const seeds = new Set<Document>();
  const candidates = new Map<Document, T>();
  const frequencies = new Map<string, number>();
  for (const listing of listings) {
    if (listing.status !== 'active' || listing.moderation !== 'visible' || seenIds.has(listing.id)) continue;
    seenIds.add(listing.id);
    const title = publicText(listing.title), description = publicText(listing.description);
    const signature = title + '\n' + description;
    let doc = corpus.get(signature);
    if (!doc) {
      doc = document(title, description);
      corpus.set(signature, doc);
      for (const term of doc.weights.keys()) frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
    }
    if (wanted.has(listing.id)) seeds.add(doc);
    if (listing.ownerId !== excludeOwnerId && !candidates.has(doc)) candidates.set(doc, listing);
  }
  if (!seeds.size) return [];
  for (const doc of corpus.values()) {
    for (const [term, count] of doc.weights) {
      const idf = 1 + Math.log((corpus.size + 1) / (frequencies.get(term)! + 1));
      const weight = (1 + Math.log(count)) * idf;
      doc.weights.set(term, weight);
      doc.norm += weight * weight;
    }
    doc.norm = Math.sqrt(doc.norm);
  }
  const ranked: { listing: T; score: number }[] = [];
  for (const [doc, listing] of candidates) {
    if (seeds.has(doc)) continue;
    let best = 0;
    for (const seed of seeds) best = Math.max(best, similarity(seed, doc));
    if (best >= 0.15) ranked.push({ listing, score: best });
  }
  ranked.sort((a, b) => b.score - a.score || a.listing.id.localeCompare(b.listing.id, 'en'));
  return ranked.slice(0, limit).map(({ listing }) => listing);
}
