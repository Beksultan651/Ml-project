import type { Category } from '../types.ts';
import { categoryExamples } from './category-examples.ts';

type Vector = Map<string, number>;
type Example = { category: Category; vector: Vector };

// Character fragments tolerate endings such as кітапхана/кітапханада or приют/приюту.
function features(text: string): Vector {
  const result: Vector = new Map();
  const words = text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').match(/\p{L}{3,}/gu) ?? [];
  for (const word of new Set(words)) {
    result.set(word, 1.5);
    const padded = '^' + word + '$';
    for (let i = 0; i + 4 <= padded.length; i++) {
      result.set('#' + padded.slice(i, i + 4), 0.55);
    }
  }
  return result;
}

function normalize(vector: Vector, idf: Map<string, number>, unknownWeight: number): Vector {
  let squaredLength = 0;
  for (const [feature, count] of vector) {
    const weight = count * (idf.get(feature) ?? unknownWeight);
    vector.set(feature, weight);
    squaredLength += weight ** 2;
  }
  for (const [feature, weight] of vector) vector.set(feature, weight / Math.sqrt(squaredLength));
  return vector;
}

function train() {
  const examples: Example[] = [];
  const idf = new Map<string, number>();
  for (const category of Object.keys(categoryExamples) as Category[]) {
    for (const sentence of categoryExamples[category]) {
      const vector = features(sentence);
      examples.push({ category, vector });
      for (const key of vector.keys()) idf.set(key, (idf.get(key) ?? 0) + 1);
    }
  }
  const documents = examples.length;
  for (const [key, frequency] of idf) idf.set(key, 1 + Math.log((documents + 1) / (frequency + 1)));
  const unknownWeight = 1 + Math.log(documents + 1);
  for (const sample of examples) normalize(sample.vector, idf, unknownWeight);
  return { examples, idf, unknownWeight };
}

// Fit once when the listing form first needs the classifier. All examples are local.
let model: ReturnType<typeof train> | undefined;

export function suggestCategory(title: string, description: string): Category | null {
  const text = [title.slice(0, 120), description.slice(0, 4000)].join(' ');
  if (new Set(text.toLowerCase().match(/\p{L}{3,}/gu)).size < 2) return null;
  model ??= train();
  const query = normalize(features(text), model.idf, model.unknownWeight);
  const neighbours = new Map<Category, number[]>();
  for (const example of model.examples) {
    let similarity = 0;
    for (const [feature, weight] of example.vector) similarity += weight * (query.get(feature) ?? 0);
    const scores = neighbours.get(example.category) ?? [];
    scores.push(similarity);
    neighbours.set(example.category, scores);
  }
  // Aggregate the closest two labelled neighbours per category; cosine distances
  // are evidence for ranking, not calibrated probabilities.
  const ranked = Array.from(neighbours, ([category, scores]) => {
    scores.sort((a, b) => b - a);
    return { category, score: 0.8 * scores[0] + 0.2 * scores[1] };
  }).sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  return first.score >= 0.13 && first.score - second.score >= 0.04 ? first.category : null;
}
