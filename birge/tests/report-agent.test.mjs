import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStore } from '../lib/data.ts';

function setup(store) {
  const login = n => store.loginVerifiedPhone('+770700003' + n, '192.0.2.' + n).userId;
  const admin = login(10), reporter = login(11), owner = login(12), second = login(13);
  store.provisionAdmin(store.snapshot(admin).profile.handle);
  const file = (user, reason, details) => store.act(user, { action: 'report', data: { targetType: 'user', targetId: owner, reason, details } }).id;
  const reports = who => store.snapshot(who).reports;
  return { admin, reporter, owner, second, file, reports };
}

test('vague report requests details once; only the author may reply; a concrete threat alerts moderators', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());
  const { admin, reporter, owner, second, file, reports } = setup(store);
  const id = file(reporter, 'Басқа себеп', '');
  const noticeCount = who => store.snapshot(who).notifications.length;
  const n = noticeCount(reporter);
  assert.equal(file(reporter, 'Басқа себеп', ''), id);
  assert.equal(noticeCount(reporter), n);
  assert.ok(store.snapshot(reporter).notifications.some(x => x.href.endsWith('#report-' + id)));
  assert.equal(reports(reporter)[0].needsDetails, true);
  assert.equal(reports(reporter)[0].triage, undefined);
  assert.equal(reports(admin)[0].triage.action, 'needs_details');
  const clarify = { action: 'clarifyReport', data: { id, details: 'Someone threatened physical violence against me after pickup' } };
  assert.throws(() => store.act(second, clarify), {status: 404});
  store.act(reporter, clarify);
  const urgent = reports(admin)[0];
  assert.equal(urgent.triage.priority, 'urgent');
  assert.equal(urgent.triage.action, 'escalated');
  assert.equal(urgent.clarification, clarify.data.details);
  assert.equal(reports(reporter)[0].needsDetails, false);
  assert.equal(reports(owner).length, 0);
  assert.equal(store.snapshot(owner).profile.blocked, false);
  const count = noticeCount(admin);
  store.act(reporter, clarify);
  assert.equal(noticeCount(admin), count);
  assert.throws(() => store.act(reporter, { ...clarify, data: {id, details:'Another response'} }), {status: 409});
});

test('ordinary duplicates link to an open report only in the admin view; urgent reports escalate individually', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());
  const { admin, reporter, second, file, reports } = setup(store);
  const reason = 'Спам немесе жарнама', details = 'Every morning identical adverts flood the community feed';
  const first = file(reporter, reason, details);
  const duplicate = file(second, reason, details);
  const byId = id => reports(admin).find(r => r.id === id);
  assert.equal(byId(first).triage.action, 'queued');
  assert.equal(byId(duplicate).triage.relatedId, first);
  assert.equal(byId(duplicate).status, 'open');
  assert.ok(!JSON.stringify(reports(second)).includes(first));
  for (const id of [first, duplicate]) store.act(admin,{action:'resolveReport',data:{id,status:'resolved',resolution:'Reviewed by moderator'}});
  const a=file(reporter,'Алаяқтық','They took my deposit and sent a fake receipt');
  const b=file(second,'Алаяқтық','They took my deposit and sent a fake receipt');
  for(const id of [a,b]) assert.equal(byId(id).triage.action,'escalated');
});

test('upgrading a previous store processes existing open reports once and preserves moderator decisions', () => {
  const dir=mkdtempSync(join(tmpdir(), 'birge-triage-'));
  const filePath=join(dir,'test.sqlite');
  let store=new LocalStore(filePath);
  try {
    const {admin,reporter,second,file}=setup(store);
    const old=file(reporter,'Басқа себеп','');
    const closed=file(second,'Басқа себеп','');
    store.act(admin,{action:'resolveReport',data:{id:closed,status:'dismissed',resolution:'Previously reviewed'}});
    store.close();
    const db=new DatabaseSync(filePath);
    db.exec('DROP TABLE account_activity; DROP TABLE report_triage; DELETE FROM notifications; PRAGMA user_version=7');
    db.close();
    store=new LocalStore(filePath);
    const review=store.snapshot(admin).reports;
    assert.equal(review.find(x=>x.id===old).triage.action,'needs_details');
    assert.equal(review.find(x=>x.id===closed).resolution,'Previously reviewed');
    assert.equal(review.find(x=>x.id===closed).triage,undefined);
    const count=store.snapshot(reporter).notifications.length;
    assert.equal(count,1);
    store.close(); store=new LocalStore(filePath);
    assert.equal(store.snapshot(reporter).notifications.length,count);
  } finally { store.close(); rmSync(dir,{recursive:true,force:true}); }
});
