import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFilters, filterListings, filtersQuery, readFilters } from '../lib/listings.ts';

function listing(id, title, description, extra = {}) {
  return { id, title, description, city: 'Астана', ownerId: 'member', category: 'swap', status: 'active',
    createdAt: '2026-01-01', price: 0, ...extra };
}
const catalog = [
  listing('a', 'Оқу үстелі', 'Көршіме жақсы үстел беремін', { price: 100 }),
  listing('b', 'Үстел шамы', 'Жаңа бөлмеге арналған оқу үстелі мен шамы', { price: 50, createdAt: '2026-02-02' }),
  listing('c', 'Велосипед', 'Отдам городской велосипед в хорошем состоянии', { city: 'Алматы' }),
  listing('d', 'Backpack', 'Blue canvas bag', { category: 'aid' }),
];
const ids = (q, overrides, rows = catalog) => filterListings(rows, [], { ...defaultFilters, q, ...overrides }, 'member', 'kk-KZ').map(item => item.id);

test('results default to relevance for a query and newest for an empty board', () => {
  assert.equal(ids('оқу үстелі')[0], 'a');
  assert.equal(ids('')[0], 'b');
  assert.equal(ids('оқу үстелі', { sort: 'priceAsc' })[0], 'b');
  assert.equal(ids('оқу үстелі', { sort: 'newest' })[0], 'b');
  for (const sort of ['auto', 'newest', 'priceAsc', 'priceDesc']) {
    const f = { ...defaultFilters, q: 'оқу', sort };
    assert.deepEqual(readFilters(new URLSearchParams(filtersQuery(f))), f);
  }
});

test('one typo is tolerated in three languages, while filters and zero results stay meaningful', () => {
  assert.deepEqual(ids('үстлге', undefined, [listing('k', 'Үстелге қойылатын шам', 'Ақ жарық')]), ['k']);
  assert.deepEqual(ids('велосиепд'), ['c']);
  assert.deepEqual(ids('bakpack'), ['d']);
  assert.deepEqual(ids('bakpack', { category: 'study' }), []);
  assert.deepEqual(ids('космонавт'), []);
  assert.deepEqual(ids('Backpack Астана'), ['d']);
  assert.deepEqual(ids('++', undefined, [listing('cpp', 'Курс C++', ''), listing('c', 'Курс C', '')]), ['cpp']);
  assert.deepEqual(ids('C++', undefined, [listing('cpp', 'Курс C++', ''), listing('c', 'Курс C', '')]), ['cpp']);
});
