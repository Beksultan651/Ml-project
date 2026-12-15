import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalStore } from '../lib/data.ts';
import { DatabaseSync } from 'node:sqlite';
import { migrateDatabase } from '../lib/server/schema.ts';
import { activityAccounts } from '../lib/server/activity.ts';

function setup(t) {
  const before = process.env.BIRGE_ADMIN_PHONE;
  const ownerNumber = '+77000000001';
  process.env.BIRGE_ADMIN_PHONE = ownerNumber;
  const store = new LocalStore(':memory:');
  t.after(() => {
    store.close();
    if (before === undefined) delete process.env.BIRGE_ADMIN_PHONE;
    else process.env.BIRGE_ADMIN_PHONE = before;
  });
  const owner = store.loginVerifiedPhone(ownerNumber, '192.0.2.1');
  const member = store.loginVerifiedPhone('+77000000002', '192.0.2.2');
  const admin = store.loginVerifiedPhone('+77000000003', '192.0.2.3');
  store.provisionAdmin(store.snapshot(admin.userId).profile.handle);
  return { store, owner, member, admin };
}

test('activity is owner-only, contains only durable actions and generic section names', t => {
  const { store, owner, member, admin } = setup(t);
  for (const token of [undefined, 'x', member.token, admin.token])
    assert.throws(() => store.ownerActivity(token, 'user'), { status: 403 });
  assert.equal(store.snapshot(admin.userId).analyticsOwner, undefined);
  assert.equal(store.snapshot(owner.userId).analyticsOwner, true);
  const actor = () => store.ownerActivity(owner.token, 'user').find(p => p.id === member.userId);
  store.visitSection(member.token, '/create');
  store.visitSection(member.token, '/create');
  store.visitSection(member.token, '/admin');
  store.visitSection(member.token, '/board?phone=private');
  assert.deepEqual(actor().events.filter(e => e.kind === 'page').map(e => e.code), ['/create']);
  assert.throws(() => store.act(member.userId, { action: 'createListing', data: {} }));
  assert.equal(actor().events[0].code, '/create');
  const note = 'Private report information that must never appear in analytics.';
  store.act(member.userId, { action: 'report', data: { targetType: 'user', targetId: admin.userId, reason: 'Басқа себеп', details: note } });
  assert.equal(actor().openReports, 1);
  assert.equal(actor().events[0].code, 'report');
  assert.ok(!JSON.stringify(actor()).includes(note));
  assert.ok(!JSON.stringify(actor()).includes('77000000002'));
  assert.equal(store.ownerActivity(owner.token, 'user').length, 1);
  store.logout(member.token);
  assert.equal(actor().events[0].code, 'logout');
  store.visitSection(member.token, '/chats');
  assert.equal(actor().events[0].code, 'logout');
  store.logout(owner.token);
  assert.throws(() => store.ownerActivity(owner.token, 'admin'), { status: 403 });
});

test('navigation has a separate bounded history and does not displace the last completed action', t => {
  const { store, owner, member } = setup(t);
  for (let i = 0; i < 25; i++) store.visitSection(member.token, i % 2 ? '/people' : '/board');
  const [person] = store.ownerActivity(owner.token, 'user');
  assert.equal(person.events.filter(e => e.kind === 'page').length, 20);
  assert.equal(person.events.find(e => e.kind === 'action').code, 'login');
});

test('v8 upgrade recovers only attributable actions for real accounts, with no invented visits', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateDatabase(db);
  db.exec(`
    DROP TABLE account_activity;
    PRAGMA user_version=8;
    INSERT INTO users(id,name,handle,city,bio,created_at) VALUES('member','Old user','@legacy','','','2026-09-01T08:00:00Z');
    INSERT INTO users(id,name,handle,city,bio,created_at,role) VALUES('mod','Moderator','@mod','','','2026-09-01T08:00:00Z','admin');
    INSERT INTO listings(id,owner_id,category,title,description,city,district,price,created_at,updated_at)
      VALUES('old','member','study','Private title','Private description','','',0,'2026-09-03T08:00:00Z','2026-09-09T08:00:00Z');
    INSERT INTO moderation_events VALUES('e1','mod','updateListing','old','Private reason','2026-09-09T08:00:00Z');
  `);
  migrateDatabase(db);
  migrateDatabase(db);
  const [member] = activityAccounts(db, 'user', 1);
  const [mod] = activityAccounts(db, 'admin', 1);
  assert.equal(member.events[0].code, 'createListing');
  assert.equal(mod.events[0].code, 'updateListing');
  assert.ok(!member.events.some(e => e.kind === 'page'));
  assert.ok(!JSON.stringify([member, mod]).includes('Private'));
});
