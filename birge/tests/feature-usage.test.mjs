import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { LocalStore } from '../lib/data.ts';
import { migrateDatabase } from '../lib/server/schema.ts';
import { featureUsageReport, recordFeatureActivity, recordFeatureFeedback, usageDay } from '../lib/server/feature-usage.ts';
import { featureIds } from '../lib/feature-usage.ts';

test('the live action path records only committed activity and offers aggregated owner-only feedback', t => {
  const before = process.env.BIRGE_ADMIN_PHONE;
  process.env.BIRGE_ADMIN_PHONE = '+77001000001';
  const store = new LocalStore(':memory:');
  t.after(() => {
    store.close();
    if (before === undefined) delete process.env.BIRGE_ADMIN_PHONE;
    else process.env.BIRGE_ADMIN_PHONE = before;
  });
  const owner = store.loginVerifiedPhone('+77001000001', '192.0.2.1');
  const member = store.loginVerifiedPhone('+77001000002', '192.0.2.2');
  const moderator = store.loginVerifiedPhone('+77001000003', '192.0.2.3');
  store.provisionAdmin(store.snapshot(moderator.userId).profile.handle);
  for (const token of [undefined, member.token, moderator.token]) assert.throws(() => store.ownerUsage(token, 7), { status: 403 });
  for (const token of [owner.token, moderator.token]) assert.throws(() => store.submitUsageFeedback(token, 'board', 'helpful'), { status: 403 });
  assert.throws(() => store.submitUsageFeedback(undefined, 'board', 'helpful'), { status: 401 });
  assert.throws(() => store.submitUsageFeedback(member.token, 'board', 'private comment'), { status: 400 });
  assert.throws(() => store.submitUsageFeedback(member.token, '/people?handle=private', 'helpful'), { status: 400 });
  assert.throws(() => store.ownerUsage(owner.token, 5), { status: 400 });
  store.visitSection(owner.token, '/board');
  store.visitSection(moderator.token, '/board');
  store.visitSection(member.token, '/board');
  store.visitSection(member.token, '/board');
  store.visitSection(member.token, '/create/task');
  store.visitSection(owner.token, '/chats');
  const chatResult = store.act(owner.userId, { action: 'conversation', data: { members: [member.userId] } });
  store.act(owner.userId, { action: 'message', data: { conversationId: chatResult.id, body: 'Сәлем!' } });
  assert.throws(() => store.act(member.userId, { action: 'createListing', data: {} }));
  const save = { action: 'favorite', data: { id: 'demo-listing-1', enabled: true } };
  store.act(member.userId, save);
  store.act(member.userId, save);
  store.submitUsageFeedback(member.token, 'board', 'helpful');
  store.submitUsageFeedback(member.token, 'board', 'unclear');
  store.submitUsageFeedback(member.token, 'board', 'unclear');
  const report = store.ownerUsage(owner.token, 7);
  assert.equal(report.activeUsers, 3);
  assert.equal(report.totalUsers, 9);
  assert.deepEqual(report.features.map(row => row.id), featureIds);
  const [board, publish, chats] = report.features;
  assert.deepEqual([board.users, board.visitors, board.actors, board.visitorsWithAction, board.visits, board.actions], [3,3,1,1,3,1]);
  assert.deepEqual([publish.visitors, publish.actors], [1,0]);
  assert.deepEqual([chats.users, chats.visitors, chats.actors, chats.visitorsWithAction, chats.visits, chats.actions], [1,1,1,1,1,2]);
  assert.equal(board.reasons.unclear, 1);
  assert.equal(board.reasons.helpful, 0);
  assert.ok(!JSON.stringify(report).includes(member.userId));
  store.logout(member.token);
  assert.throws(() => store.submitUsageFeedback(member.token, 'chats', 'technical'), { status: 401 });
});

function dbWithMembers(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateDatabase(db);
  const add = db.prepare("INSERT INTO users(id,name,handle,city,bio,created_at) VALUES(?,?,?,'','',?)");
  for (const id of ['a','b','c','d']) add.run(id,id,'@'+id,new Date().toISOString());
  return db;
}

test('reaffirming an older answer updates its date once and counts activity without implying feature use', t => {
  const db = dbWithMembers(t);
  const earlier = new Date(Date.now() - 12 * 86_400_000);
  db.prepare('INSERT INTO feature_feedback VALUES(?,?,?,?)').run('a','chats','not-needed',usageDay(earlier));
  assert.equal(featureUsageReport(db, 7).features.find(row => row.id === 'chats').reasons['not-needed'], 0);
  recordFeatureFeedback(db, 'a','chats','not-needed');
  recordFeatureFeedback(db, 'a','chats','not-needed');
  const report = featureUsageReport(db, 7);
  const chat = report.features.find(row => row.id === 'chats');
  assert.equal(report.activeUsers, 1);
  assert.equal(report.totalUsers, 10);
  assert.deepEqual([chat.users,chat.actors,chat.visitors,chat.actions,chat.reasons['not-needed']], [0,0,0,0,1]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM feature_usage_days').get().n, 1);
  assert.equal(db.prepare('SELECT day FROM feature_feedback').get().day, usageDay(new Date()));
});

test('calendar windows deduplicate people, include actions from other entry points, include demo users, and expire old rows', t => {
  const db = dbWithMembers(t);
  const visit = (day, person, kind, code) => recordFeatureActivity(db, person, kind, code, new Date(day));
  const last = new Date('2050-03-31T19:02:00.000Z');
  assert.equal(usageDay(last), '2050-04-01');
  visit('2050-02-25T12:00:00Z', 'a', 'page', '/board');
  db.prepare("INSERT INTO feature_feedback VALUES('a','chats','unclear','2050-02-25')").run();
  visit('2050-03-12T12:00:00Z', 'c', 'page', '/chats'); // 30-day window only
  visit('2050-03-28T12:00:00Z', 'b', 'action', 'conversation'); // action with no page observation
  visit('2050-03-29T12:00:00Z', 'c', 'page', '/'); // active with no feature use in 7 days
  visit('2050-03-31T18:58:00Z', 'a', 'page', '/chats');
  visit('2050-03-31T18:59:00Z', 'a', 'page', '/chats');
  visit('2050-03-31T19:00:00Z', 'a', 'page', '/chats');
  visit('2050-03-31T19:01:00Z', 'a', 'action', 'message');
  visit('2050-03-31T19:01:05Z', 'd', 'page', '/chats'); // visit only
  visit('2050-03-31T19:01:06Z', 'demo-aya', 'page', '/board'); // demo profile included
  const report = featureUsageReport(db, 7, last);
  assert.deepEqual([report.fromDay, report.toDay, report.activeUsers], ['2050-03-26','2050-04-01',5]);
  assert.equal(report.totalUsers, Number(db.prepare('SELECT COUNT(*) AS n FROM users WHERE deleted=0').get().n));
  assert.equal(report.features.find(f => f.id === 'board').users, 1);
  const chat = report.features.find(f => f.id === 'chats');
  assert.deepEqual([chat.users,chat.repeatUsers,chat.visitors,chat.actors,chat.visitorsWithAction,chat.visits,chat.actions], [3,1,2,2,1,4,2]);
  assert.equal(featureUsageReport(db, 30, last).features.find(f => f.id === 'chats').users, 4);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM feature_usage_days WHERE day='2050-02-25'").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM feature_usage_days WHERE user_id='demo-aya'").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM feature_feedback").get().n, 0);
});

test('migrating existing installations starts a clean measurement period and v17 backfills missed chat usage', t => {
  const db = dbWithMembers(t);
  db.exec(`DROP TABLE usage_tracking; DROP TABLE feature_feedback; DROP TABLE feature_usage_days;
    INSERT INTO account_activity(user_id,kind,code,at) VALUES('a','page','/board','2025-01-01T00:00:00.000Z');
    PRAGMA user_version = 9`);
  migrateDatabase(db);
  const empty = featureUsageReport(db, 30);
  assert.equal(empty.activeUsers, 0);
  assert.ok(empty.features.every(f => !f.users && !f.visitors && !f.actions));
  assert.ok(Date.now() - Date.parse(empty.trackingStartedAt) < 10_000);
  migrateDatabase(db);
  assert.equal(featureUsageReport(db, 30).trackingStartedAt, empty.trackingStartedAt);

  // Simulate upgrading from v16 with missed admin /chats + conversation + message activity
  db.prepare("UPDATE users SET role='admin' WHERE id='a'").run();
  const recent = new Date(Date.now() + 1000).toISOString();
  db.prepare("INSERT INTO account_activity(user_id,kind,code,at) VALUES('a','page','/chats',?),('a','action','conversation',?),('a','action','message',?)").run(recent, recent, recent);
  db.exec('PRAGMA user_version = 16');
  migrateDatabase(db);
  const upgraded = featureUsageReport(db, 7);
  const chats = upgraded.features.find(f => f.id === 'chats');
  assert.deepEqual([chats.users, chats.visitors, chats.actors, chats.visits, chats.actions], [1, 1, 1, 1, 2]);
});
