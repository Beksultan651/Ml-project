import assert from 'node:assert/strict';
import test from 'node:test';
import { relatedListings } from '../lib/ml/related.ts';

function item(id, title, description, extra = {}) {
  return { id, ownerId: id, title, description, moderation: 'visible', status: 'active', ...extra };
}
function ids(rows) { return rows.map(row => row.id); }

test('connects a specific topic across Kazakh, Russian and English', () => {
  const rows = [
    item('kk', 'Велосипедті жөндеу', 'Тежегішті ауыстырамын'),
    item('ru', 'Ремонт велосипеда', 'Меняю колодки'),
    item('en', 'Bicycle repairs', 'Brakes and tires'),
    item('other', 'Ағылшын сабағы', 'Әдеби шығармаларды оқимыз'),
  ];
  for (const seed of ['kk', 'ru', 'en']) {
    assert.deepEqual(ids(relatedListings(rows, [seed])).sort(), ['en', 'kk', 'ru'].filter(id => id !== seed));
  }
});

test('ranks shared distinctive terms over frequent terms in the fitted collection', () => {
  const rows = [
    item('seed', 'Ceramics studio', 'Glazes and kilns'),
    item('distinctive', 'Kilns and glazes', 'Ceramics studio'),
    item('generic', 'Weekend studio', 'Large shared space'),
    item('filler1', 'Dance studio', 'Local ballet group'),
    item('filler2', 'Photography studio', 'Darkroom supplies'),
    item('filler3', 'Studio lighting', 'Flash and continuous bulbs'),
  ];
  assert.deepEqual(ids(relatedListings(rows, ['seed'], { limit: 1 })), ['distinctive']);
});

test('fitting IDF on a different visible corpus changes the ranking', () => {
  const base = [item('seed', 'Amber quartz', ''), item('a', 'Amber', ''), item('q', 'Quartz', '')];
  const withTopic = topic => base.concat(['silver', 'wood', 'steel'].map(word => item(word, word + ' ' + topic, '')));
  assert.deepEqual(ids(relatedListings(withTopic('quartz'), ['seed'], { limit: 1 })), ['a']);
  assert.deepEqual(ids(relatedListings(withTopic('amber'), ['seed'], { limit: 1 })), ['q']);
});

test('removes seed copies, duplicate results, repeated IDs and unavailable listings', () => {
  const rows = [
    item('one', 'Algebra textbook', 'Practice equations'),
    item('copy', 'Algebra Textbook!', 'Practice equations.'),
    item('two', 'Algebra books', 'Examples for class'),
    item('two', 'Algebra books', 'A repeated ID'),
    item('dupe', 'ALGEBRA books.', 'Examples for class!'),
    item('removed', 'Algebra workbook', 'Practice equations', { moderation: 'removed' }),
    item('done', 'Algebra classes', 'Practice equations', { status: 'completed' }),
  ];
  assert.deepEqual(ids(relatedListings(rows, ['one'])), ['two']);
  assert.deepEqual(relatedListings(rows, ['removed', 'done', 'missing']), []);
});

test('uses any available seed and honors the candidate owner exclusion and limit', () => {
  const rows = [
    item('bike', 'Bicycle courier', 'Delivery'),
    item('math', 'Linear algebra', 'Matrices'),
    item('first', 'Велосипед курьеру', 'Доставка по вечерам'),
    item('second', 'Практическая алгебра', 'Матрицы'),
    item('mine', 'Algebra equations', 'Matrices', { ownerId: 'viewer' }),
  ];
  assert.deepEqual(ids(relatedListings(rows, ['bike', 'math'], { excludeOwnerId: 'viewer' })).sort(), ['first', 'second']);
  assert.deepEqual(relatedListings(rows, [], { limit: 3 }), []);
});

test('abstains with no topical evidence and ignores shared contact details', () => {
  const contact = 'demo@example.invalid @demo_handle https://example.invalid/listing +7 700 000 00 00';
  const rows = [item('1', 'Мектеп', contact + ' new бірге'), item('2', 'Ноутбук', contact + ' new бірге')];
  assert.deepEqual(relatedListings(rows, ['1']), []);
  assert.deepEqual(relatedListings([item('1', '', ''), item('2', 'and', 'для')], ['1']), []);
});
