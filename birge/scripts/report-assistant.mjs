import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseReportExamples } from '../lib/ml/report-triage-examples.ts';
import { reportHoldout } from '../lib/ml/report-holdout.ts';
import {
  predictReport,
  readReportModel,
  reportTopics,
  trainReportModel,
} from '../lib/ml/report-model.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const command = args.shift();

function option(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}.`);
  args.splice(index, 2);
  return value;
}

function holdoutRows() {
  return Object.entries(reportHoldout).flatMap(([language, groups]) =>
    Object.entries(groups).flatMap(([topic, texts]) =>
      texts.map(text => ({ language, topic, text }))));
}

function predictRows(model) {
  return holdoutRows().map(row => ({ ...row, result: predictReport(row.text, model) }));
}

function metrics(model) {
  const rows = predictRows(model);
  const matrix = reportTopics.map(actual => reportTopics.map(predicted =>
    rows.filter(row => row.topic === actual &&
      (row.result.confident ? row.result.topic : 'other') === predicted).length));
  const languages = Object.fromEntries([...new Set(rows.map(row => row.language))].map(language => {
    const subset = rows.filter(row => row.language === language);
    const correct = subset.filter(row => row.topic === (row.result.confident ? row.result.topic : 'other')).length;
    return [language, { correct, total: subset.length, accuracy: correct / subset.length }];
  }));
  const correct = rows.filter(row => row.topic === (row.result.confident ? row.result.topic : 'other')).length;
  const confident = rows.filter(row => row.result.confident).length;
  return {
    samples: rows.length,
    correct,
    accuracy: correct / rows.length,
    confident,
    coverage: confident / rows.length,
    perLanguage: languages,
    labels: reportTopics,
    confusionMatrix: matrix,
  };
}

async function loadModel(filename) {
  const modelPath = resolve(root, filename);
  return readReportModel(JSON.parse(await readFile(modelPath, 'utf8')));
}

try {
  if (command === 'train') {
    const extraFile = option('--examples', undefined);
    const outputFile = option('--out', 'lib/ml/report-model.json');
    let examples = [...baseReportExamples];
    if (extraFile) {
      const additional = JSON.parse(await readFile(resolve(process.cwd(), extraFile), 'utf8'));
      if (!Array.isArray(additional)) throw new Error('The additional examples file must contain a JSON array.');
      examples = [...examples, ...additional];
    }
    const model = trainReportModel(examples);
    const outputPath = resolve(root, outputFile);
    await writeFile(outputPath, JSON.stringify(model, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ output: outputPath, examplesByTopic: model.examplesByTopic }, null, 2));
  } else if (command === 'evaluate') {
    const model = await loadModel(option('--model', 'lib/ml/report-model.json'));
    console.log(JSON.stringify(metrics(model), null, 2));
  } else if (command === 'predict') {
    const model = await loadModel(option('--model', 'lib/ml/report-model.json'));
    const text = args.filter(value => !value.startsWith('--')).join(' ').trim();
    if (!text) throw new Error('Pass report text after the options.');
    console.log(JSON.stringify(predictReport(text, model), null, 2));
  } else {
    throw new Error('Usage: node scripts/report-assistant.mjs <train|evaluate|predict> [options]');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
