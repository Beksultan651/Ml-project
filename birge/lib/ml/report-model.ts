export const reportTopics = ['threat', 'fraud', 'spam', 'abuse', 'other'] as const;
export type ReportTopic = typeof reportTopics[number];
export type TrainingExample = { text: string; topic: ReportTopic };
export type ReportClassification = { topic: ReportTopic; confident: boolean };
export type ReportModel = {
  version: 1;
  examplesByTopic: Record<ReportTopic, number>;
  // Each row follows reportTopics order. Version 1 fixes the tokenizer and this order.
  weights: Record<string, number[]>;
};

const stop = new Set(('бұл мен мені маған менің және ол деп еді бір үшін она он мне меня это как что про для его мой мне ' +
  'they he she the and for with this that their them said sent they my me was who').split(' '));

function clean(text: string) {
  return text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').replaceAll('’', "'");
}

function features(text: string) {
  const words = (text.match(/\p{L}{2,}/gu) ?? []).filter(word => !stop.has(word));
  const terms = new Map<string, number>();
  for (const [i, word] of words.entries()) {
    terms.set(word, 1);
    if (word.length >= 5) terms.set('~' + word.slice(0, 5), 0.7);
    if (i > 0) terms.set(words[i - 1] + ' ' + word, 1.25);
  }
  return terms;
}

/** Fit class-balanced feature log-likelihood weights to explicitly labelled reports. */
export function trainReportModel(examples: readonly TrainingExample[]): ReportModel {
  const examplesByTopic = { threat: 0, fraud: 0, spam: 0, abuse: 0, other: 0 };
  const counts = new Map<string, number[]>();
  const seen = new Map<string, ReportTopic>();
  for (const [i, example] of examples.entries()) {
    if (!example || !reportTopics.includes(example.topic) ||
        typeof example.text !== 'string' || example.text.length > 2400) {
      throw new Error(`Invalid labelled report at row ${i + 1}.`);
    }
    const text = clean(example.text);
    const terms = features(text);
    if (!terms.size) throw new Error(`No usable words at row ${i + 1}.`);
    const key = (text.match(/\p{L}+/gu) ?? []).join(' ');
    const previous = seen.get(key);
    if (previous && previous !== example.topic) throw new Error(`Conflicting labels at row ${i + 1}.`);
    if (previous) continue;
    seen.set(key, example.topic);
    examplesByTopic[example.topic]++;
    const index = reportTopics.indexOf(example.topic);
    for (const term of terms.keys()) {
      const row = counts.get(term) ?? reportTopics.map(() => 0);
      row[index]++;
      counts.set(term, row);
    }
  }
  if (reportTopics.some(topic => !examplesByTopic[topic])) throw new Error('Each report topic needs labelled examples.');

  const sizes = reportTopics.map(topic => examplesByTopic[topic]);
  const averageSize = seen.size / sizes.length;
  const weights = Object.fromEntries([...counts.keys()].sort().map(term => {
    const normalized = counts.get(term)!.map((count, i) => count * averageSize / sizes[i]);
    const average = normalized.reduce((sum, count) => sum + count, 0) / sizes.length;
    const row = normalized.map(count => Number(Math.log((count + 0.5) / (average + 0.5)).toFixed(6)));
    return [term, row];
  }));
  return { version: 1, examplesByTopic, weights };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Reject incompatible or corrupt checkpoints before making predictions. */
export function readReportModel(value: unknown): ReportModel {
  if (!record(value) || value.version !== 1 || !record(value.examplesByTopic) || !record(value.weights)) {
    throw new Error('Unsupported report model format.');
  }
  const counts = value.examplesByTopic;
  if (!reportTopics.every(topic => typeof counts[topic] === 'number' && Number.isSafeInteger(counts[topic]) && Number(counts[topic]) > 0)) {
    throw new Error('Invalid report model class counts.');
  }
  const rows = Object.entries(value.weights);
  if (!rows.length || rows.some(([term, row]) => !term || !Array.isArray(row) ||
      row.length !== reportTopics.length || !row.every(weight => typeof weight === 'number' && Number.isFinite(weight)))) {
    throw new Error('Invalid report model weights.');
  }
  return value as ReportModel;
}

// Negations are narrow so that "did not send the item" remains evidence.
const denials = [
  /(?:^|[^\p{L}])(?:не\s+(?:было|угрожа\p{L}*|оскорбля\p{L}*|мошенни\p{L}*|спам\p{L}*)|никаких|для\s+примера)(?!\p{L})/u,
  /(?:^|[^\p{L}])(?:қорқытқан\s+жоқ|қорқытпады|алаяқтық\s+(?:емес|жоқ)|балағаттаған\s+жоқ|спам\s+(?:емес|жоқ)|мысал\s+ретінде)(?!\p{L})/u,
  /\b(?:not\s+(?:a\s+)?|did\s+not\s+|didn't\s+|never\s+|no\s+)(?:threat\w*|scam\w*|spam\w*|abus\w*|fraud\w*|insult\w*)\b/u,
  /\b(?:just|only)\s+an?\s+example\b|\b(?:threats?|spam|fraud|abuse)\s+(?:didn't|did\s+not)\s+(?:happen|occur)\b/u,
];

export function predictReport(input: string, model: ReportModel): ReportClassification {
  const unknown: ReportClassification = { topic: 'other', confident: false };
  if (!input.trim() || input.length > 2400) return unknown;
  const clauses = clean(input).split(/[.!?;\n]+|\s+(?:но|бірақ|but)\s+/u)
    .filter(part => !denials.some(pattern => pattern.test(part)));
  const scores = reportTopics.map(() => 0);
  for (const [term, weight] of features(clauses.join(' '))) {
    if (!Object.hasOwn(model.weights, term)) continue;
    model.weights[term].forEach((value, i) => { scores[i] += weight * value; });
  }
  const [first, second] = reportTopics.map((topic, i) => ({ topic, score: scores[i] })).sort((a, b) => b.score - a.score);
  if (first.topic === 'other' || first.score < 1.7 || first.score - second.score < 1.25) return unknown;
  return { topic: first.topic, confident: true };
}
