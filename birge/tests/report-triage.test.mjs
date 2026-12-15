import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyReport } from '../lib/ml/report-triage.ts';
import { reportHoldout } from '../lib/ml/report-holdout.ts';

// Fixed fictional evaluation set. None of the evaluated texts is a training report.
for (const [language, groups] of Object.entries(reportHoldout)) {
  test('report routing on separate synthetic samples, ' + language, t => {
    let routed = 0;
    for (const [expected, messages] of Object.entries(groups)) {
      for (const text of messages) {
        const decision = classifyReport(text);
        if (decision.confident) {
          assert.equal(decision.topic, expected, text);
          routed++;
        } else {
          assert.equal(decision.topic, 'other');
          if (expected !== 'other') t.diagnostic('Abstained: ' + text);
        }
      }
    }
    t.diagnostic(`${routed}/8 actionable reports routed, two neutral reports tested`);
    assert.ok(routed >= 6, language);
  });
}

test('ignores denied allegations, generic and oversized input', () => {
  for (const text of [
    '', '!!!', 'Посмотрите', 'Что-то произошло', 'Hello', '...'.repeat(820),
    'Он не угрожал меня ударить', 'Ешкім мені қорқытқан жоқ', 'It was not a scam',
    '“I will hurt you” is only an example', 'Слово «мошенник» дано для примера',
  ]) assert.deepEqual(classifyReport(text), { topic: 'other', confident: false }, text);
});

test('routes real reported quotes and separates a denial from another allegation', () => {
  for (const [text, topic] of [
    ['Пользователь угрожает: «Я тебя побью»', 'threat'],
    ['Бұл спам емес, бірақ ол жалған төлем сілтемесін жіберіп ақшаны алды', 'fraud'],
    ['It is not fraud, but the author keeps sending duplicate adverts and spamming my chat', 'spam'],
  ]) assert.deepEqual(classifyReport(text), { topic, confident: true }, text);
});
