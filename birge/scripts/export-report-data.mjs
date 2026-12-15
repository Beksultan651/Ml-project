import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyReport } from '../lib/ml/report-triage.ts';
import { reportExamples } from '../lib/ml/report-triage-examples.ts';
import { reportHoldout } from '../lib/ml/report-holdout.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDirectory = resolve(root, 'ml', 'data');
const topics = Object.keys(reportExamples);

function csvCell(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function csv(rows, columns) {
  return [columns, ...rows.map(row => columns.map(column => row[column]))]
    .map(row => row.map(csvCell).join(',')).join('\n') + '\n';
}

const trainingRows = topics.flatMap(topic => reportExamples[topic].map((text, index) => ({
  split: 'train',
  text,
  label: topic,
  language: index < 7 ? 'kk' : index < 14 ? 'ru' : index < 21 ? 'en' : 'mixed',
  source: 'fictional_manual_examples',
})));
const holdoutRows = Object.entries(reportHoldout).flatMap(([language, groups]) =>
  Object.entries(groups).flatMap(([label, texts]) => texts.map(text => ({
    split: 'test',
    text,
    label,
    language,
    source: 'fictional_independent_holdout',
  }))));
const holdoutPredictions = holdoutRows.map(row => {
  const prediction = classifyReport(row.text);
  return {
    text: row.text,
    label: row.label,
    language: row.language,
    prediction: prediction.topic,
    confident: prediction.confident,
  };
});

await mkdir(dataDirectory, { recursive: true });
await writeFile(resolve(dataDirectory, 'report_examples.csv'),
  csv([...trainingRows, ...holdoutRows], ['split', 'text', 'label', 'language', 'source']), 'utf8');
await writeFile(resolve(dataDirectory, 'production_predictions.csv'),
  csv(holdoutPredictions, ['text', 'label', 'language', 'prediction', 'confident']), 'utf8');
console.log(`Exported ${trainingRows.length} training and ${holdoutRows.length} held-out synthetic examples.`);
