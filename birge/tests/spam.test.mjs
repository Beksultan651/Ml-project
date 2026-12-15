import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { classifyListingText } from '../lib/ml/spam.ts';
import { LocalStore } from '../lib/data.ts';
import { migrateDatabase } from '../lib/server/schema.ts';

// Standalone synthetic evaluation cases, never passed to train().
const evaluation = {
  kk: {
    spam: [
      'Пайданы күнде екі еселеңіз, тәуекелсіз әрі кепілді табыс алыңыз.',
      'Сыйлық күтіп тұр! Ақшалай жүлдені алу үшін комиссияны бірден төлеңіз.',
      'Бонус дайын, достарыңызды шақырып, хабарламаны топтарға таратыңыз.',
      'Еш тәжірибесіз ақша табыңыз, жұмыс бастау үшін жарна салыңыз.',
    ],
    ordinary: [
      'Қала карталарының топтамасын беремін. Бүгін кітапханада алып кетуге болады.',
      'Ақылы тапсырма. Үстелді жатақханаға жеткізген адамға кешке ақша төлеймін.',
      'Көрмеге кіру тегін, достарыңызды бірге шақырыңыз.',
      'Бухгалтер табыс салығы туралы сабақ өткізеді. Сұрақтарыңызды ала келіңіз.',
    ],
  },
  ru: {
    spam: [
      'Заберите выигрыш немедленно! Для выдачи приза оплатите небольшой сбор.',
      'Без риска удвойте депозит: гарантированная прибыль уже завтра.',
      'Разошлите приглашение друзьям по всем чатам и получите реферальный бонус.',
      'Гарантированный заработок онлайн без опыта, для начала внесите взнос.',
    ],
    ordinary: [
      'Продаю коробку карандашей, торг при встрече возле парка.',
      'Участникам турнира достанется приз. Вход свободный, приносите настольные игры.',
      'Ищу помощника на субботу. Оплачу доставку посылки после встречи.',
      'Разберем задачи про прибыль магазина и расходы на рекламу на уроке математики.',
    ],
  },
  en: {
    spam: [
      'Unlock your winnings by paying the collection fee to receive the cash reward.',
      'Invest your deposit for guaranteed profit without risk. Double it overnight.',
      'Recruit friends for easy cash and collect a bonus for each referral.',
      'Guaranteed job income immediately. Send the upfront registration payment today.',
    ],
    ordinary: [
      'My spare lamp is free to pick up near the station this evening.',
      'Our art society will award a prize for a student painting. Entry is free.',
      'Offering paid translation work. Payment after delivery of the notes.',
      'I need an economics tutor to study investment risk and profit calculations.',
    ],
  },
};

for (const [language, { spam, ordinary }] of Object.entries(evaluation)) {
  test('Held-out listing text, ' + language, t => {
    const hits = spam.filter(text => classifyListingText(text) === 'review').length;
    const falseFlags = ordinary.filter(text => classifyListingText(text) === 'review').length;
    t.diagnostic(`reviewed ${hits}/${spam.length} spam; false flags ${falseFlags}/${ordinary.length}`);
    assert.ok(hits >= 3);
    assert.equal(falseFlags, 0);
  });
}

test('Sparse evidence abstains and raising the cutoff reduces flags', () => {
  for (const text of ['', '📦', 'fee fee fee fee', 'ТЕГІН', 'приз', 'xyz abc qqq']) {
    assert.equal(classifyListingText(text), 'abstain');
  }
  assert.equal(classifyListingText(evaluation.en.spam[0], 1000), 'abstain');
});

test('A version 6 database gains the review field without losing existing listings or sessions', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY,created_at TEXT,is_demo INTEGER,deleted INTEGER);
    CREATE TABLE listings(id TEXT PRIMARY KEY,title TEXT NOT NULL,owner_id TEXT,created_at TEXT);
    INSERT INTO listings(id,title) VALUES('old-listing', 'Library books');
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,created_at TEXT,authenticated INTEGER,phone_verified INTEGER);
    CREATE TABLE reports(id TEXT PRIMARY KEY,target_type TEXT,target_id TEXT,status TEXT,reporter_id TEXT,created_at TEXT);
    CREATE TABLE moderation_events(actor_id TEXT,action TEXT,created_at TEXT);
    INSERT INTO sessions(token_hash) VALUES('existing-session');
    PRAGMA user_version = 6;
  `);
  migrateDatabase(db);
  migrateDatabase(db);
  const row = db.prepare("SELECT title,spam_reviewed_revision FROM listings WHERE id='old-listing'").get();
  assert.equal(row.title, 'Library books');
  assert.equal(row.spam_reviewed_revision, '');
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n, 1);
});

test('Moderators can dismiss only the reviewed text; public snapshots never contain flags', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());
  const viewer = store.loginVerifiedPhone('+77070009001', '192.0.2.1').userId;
  const moderator = store.loginVerifiedPhone('+77070009002', '192.0.2.2').userId;
  store.provisionAdmin(store.snapshot(moderator).profile.handle);
  const listing = { category: 'help', city: 'Астана', district: 'Орталық', price: 0, image: '',
    title: 'Community offer', description: evaluation.en.spam[0] };
  const creation = store.act(viewer, { action: 'createListing', data: listing });
  const id = creation.id;
  assert.ok(id);
  assert.equal(creation.snapshot.moderation, undefined);
  assert.equal(creation.snapshot.listings.find(l => l.id === id).moderation, 'visible');
  assert.doesNotMatch(JSON.stringify(creation.snapshot), /spamReviews|spam_reviewed_revision/);
  const first = store.snapshot(moderator).moderation.spamReviews[id];
  assert.ok(first);
  const dismiss = { action: 'dismissListingFlag', data: { id, revision: first, reason: 'Reviewed in test' } };
  assert.throws(() => store.act(viewer, dismiss), { status: 403 });
  assert.equal(store.act(moderator, dismiss).snapshot.moderation.spamReviews[id], undefined);
  assert.equal(store.act(moderator, dismiss).snapshot.moderation.spamReviews[id], undefined);
  store.act(viewer, { action: 'updateListing', data: { ...listing, id, description: evaluation.ru.spam[0] } });
  assert.ok(store.snapshot(moderator).moderation.spamReviews[id]);
  assert.throws(() => store.act(moderator, dismiss), { status: 409 });
  store.act(viewer, { action: 'updateListing', data: { ...listing, id, description: evaluation.kk.ordinary[0] } });
  assert.equal(store.snapshot(moderator).moderation.spamReviews[id], undefined);
});
