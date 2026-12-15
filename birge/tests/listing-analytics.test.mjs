import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { LocalStore } from '../lib/data.ts';
import { isReportDay, listingAnalyticsReport, listingComplaintPage } from '../lib/server/listing-analytics.ts';
import { migrateDatabase } from '../lib/server/schema.ts';

const offer = { title: 'Community books', description: 'Books available for collection this weekend',
  category: 'swap', city: 'Астана', district: 'Есіл', price: 0, image: '' };

test('legacy report categories stay explicitly current or unknown, with bounded private pages', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateDatabase(db);
  db.exec('DROP TRIGGER capture_report_listing_category; DROP TABLE report_listing_categories; PRAGMA user_version=11');
  const at = new Date('2027-01-31T07:00:00Z');
  const person = db.prepare("INSERT INTO users(id,name,handle,city,bio,created_at) VALUES(?,?,?,'','',?)");
  person.run('reader','Reader','@reader',at.toISOString());
  const listing = 'demo-listing-1', known = db.prepare('SELECT category FROM listings WHERE id=?').get(listing).category;
  const submit = db.prepare(`INSERT INTO reports(id,target_type,target_id,target_label,target_user_id,reporter_id,reason,details,created_at,status)
    VALUES(?,'listing',?,'Original title','demo-aya','reader','Алаяқтық','Private text',?,'resolved')`);
  for (let i=1; i<=22; i++) submit.run('event'+String(i).padStart(2,'0'),listing,at.toISOString());
  submit.run('old-deleted','gone',at.toISOString());
  submit.run('outside-week',listing,'2027-01-15T00:00:00Z');
  migrateDatabase(db);
  migrateDatabase(db);
  const read = (days, filters, page=1) => listingComplaintPage(db,days,filters,page,at);
  assert.equal(read(7,{category:known}).totalRows,22);
  assert.equal(read(30,{category:known}).totalRows,23);
  const first = read(7,{listingId:listing}), second = read(7,{listingId:listing},2);
  assert.equal(first.rows.length,20);
  assert.equal(second.rows.length,2);
  assert.equal(new Set([...first.rows,...second.rows].map(row => row.id)).size,22);
  assert.ok(first.rows.every(row => row.categorySource==='current' && row.topic===null));
  assert.deepEqual(listingAnalyticsReport(db,7,'all',1,at).categories,
    [{category:known,count:22,currentCount:22},{category:'unknown',count:1,currentCount:0}]);
  db.exec("UPDATE users SET deleted=1 WHERE id IN ('reader','demo-aya')");
  const gone = read(7,{category:'unknown'}).rows[0];
  assert.deepEqual([gone.listingAvailable,gone.listingTitle,gone.categorySource,gone.authorId,gone.authorHandle,gone.reporterId,gone.reporterHandle],
    [false,'','unknown',null,null,null,null]);
  assert.equal(listingAnalyticsReport(db,7,'reported',1,at).rows.find(row => row.id==='gone').authorId,null);
});

test('owner report links publications, committed content changes and actual complaints without double counting', t => {
  const previous = process.env.BIRGE_ADMIN_PHONE;
  const ownerPhone = '+77070001201';
  process.env.BIRGE_ADMIN_PHONE = ownerPhone;
  const store = new LocalStore(':memory:');
  t.after(() => {
    store.close();
    if (previous === undefined) delete process.env.BIRGE_ADMIN_PHONE;
    else process.env.BIRGE_ADMIN_PHONE = previous;
  });
  const owner = store.loginVerifiedPhone(ownerPhone, '192.0.2.1');
  const seller = store.loginVerifiedPhone('+77070001202','192.0.2.2');
  const reader = store.loginVerifiedPhone('+77070001203','192.0.2.3');
  const mod = store.loginVerifiedPhone('+77070001204','192.0.2.4');
  store.provisionAdmin(store.snapshot(mod.userId).profile.handle);
  const report = (filter = 'all') => store.ownerListingAnalytics(owner.token, 7, filter);
  for (const token of [undefined, reader.token, mod.token]) assert.throws(() => store.ownerListingAnalytics(token, 7), { status: 403 });
  for (const token of [undefined, reader.token, mod.token]) assert.throws(() => store.ownerListingComplaints(token, 7), { status: 403 });
  for (const invalid of [{ reason:'made up' }, { category:'/people' }, { listingId:'' }, { day:'2026-02-30' }]) {
    assert.throws(() => store.ownerListingComplaints(owner.token,7,invalid), {status:400});
  }
  assert.throws(() => store.ownerListingAnalytics(owner.token, 6), { status: 400 });
  assert.throws(() => store.ownerListingAnalytics(owner.token, 7, 'bogus'), { status: 400 });
  assert.throws(() => store.ownerListingAnalytics(owner.token, 7, 'all', 0), { status: 400 });
  assert.equal(report().totalRows, 0);
  const act = (user, action, data) => store.act(user.userId, { action, data }).id;
  const first = act(seller, 'createListing', offer);
  const second = act(mod, 'createListing', offer);
  const change = { ...offer, id: first, price: 10 };
  assert.throws(() => act(reader, 'updateListing', change));
  act(seller, 'updateListing', change);
  act(seller, 'updateListing', change);
  act(seller, 'updateListing', { ...change, price: 20 });
  act(mod, 'updateListing', { ...change, price: 15 });
  act(mod, 'updateListing', { ...offer, id: second, price: 1 });
  act(mod, 'listingStatus', { id: second, status: 'completed' });
  act(mod, 'moderateListing', { id: second, removed: true, reason: 'Testing changes of moderation' });
  const complaint = { targetType: 'listing', targetId: first, reason: 'Алаяқтық', details: 'Private report body' };
  const id = act(reader, 'report', complaint);
  assert.equal(act(reader, 'report', complaint), id);
  act(mod, 'resolveReport', { id, status: 'resolved', resolution: 'Finished checking the report' });
  const custom = act(reader, 'report', { ...complaint, reason: 'Private custom reason' });
  act(reader, 'clarifyReport', { id: custom, details: 'Reporter clarification' });
  const dismissed = act(seller, 'report', { ...complaint, targetId: 'demo-listing-1' });
  act(mod, 'resolveReport', { id: dismissed, status: 'dismissed', resolution: 'No issues with this offer' });
  act(reader, 'report', { ...complaint, targetType: 'user', targetId: seller.userId });
  const result = report();
  assert.deepEqual([result.createdListings,result.creators,result.editedListings,result.ownerEdits,result.adminEdits], [2,2,2,3,1]);
  assert.deepEqual([result.reportCount,result.reportedListings,result.totalRows], [3,2,3]);
  assert.deepEqual(result.statuses, { open: 1, resolved: 1, dismissed: 1 });
  assert.deepEqual(result.reasons, [{ reason: 'Алаяқтық', count: 2 }, { reason: 'Басқа себеп', count: 1 }]);
  assert.doesNotMatch(JSON.stringify(result), /Private report body|Private custom reason/);
  const edited = result.rows.find(r => r.id === first);
  assert.deepEqual([edited.title,edited.ownerEdits,edited.adminEdits,edited.reports,edited.available,edited.createdInPeriod], [offer.title,2,1,2,true,true]);
  assert.equal(edited.authorHandle,store.snapshot(seller.userId).profile.handle);
  assert.equal(edited.authorId,seller.userId);
  assert.ok(result.rows.find(r => r.id === 'demo-listing-1').isDemo);
  assert.deepEqual(report('reported').rows.map(r => r.id).sort(), [first,'demo-listing-1'].sort());
  assert.deepEqual(report('created').rows.map(r => r.id).sort(), [first,second].sort());
  assert.equal(report('edited').reportCount, 3);
  act(seller, 'updateListing', { ...offer, id: first, title: 'Changed listing title', category:'study' });
  const detail = (filters, page) => store.ownerListingComplaints(owner.token,7,filters,page);
  assert.equal(detail({}).totalRows, 3);
  assert.equal(detail({listingId:first,category:'study'}).totalRows, 0);
  assert.equal(detail({listingId:first,category:'swap'}).totalRows, 2);
  const filtered = detail({listingId:first,reason:'Басқа себеп',category:'swap'}, 100);
  assert.equal(filtered.page, 1);
  assert.equal(filtered.rows[0].id, custom);
  const c = filtered.rows[0];
  assert.deepEqual([c.reason,c.details,c.clarification,c.status,c.topic,c.listingTitle,c.categorySource],
    ['Private custom reason','Private report body','Reporter clarification','open','other',offer.title,'submitted']);
  assert.deepEqual([c.authorId,c.reporterId,c.authorHandle,c.reporterHandle], [
    seller.userId,reader.userId,store.snapshot(seller.userId).profile.handle,store.snapshot(reader.userId).profile.handle]);
  assert.equal(report().categories.find(item => item.category === 'swap').currentCount, 0);
  act(seller, 'deleteListing', { id: first });
  assert.equal(detail({listingId:first,category:'swap'}).rows.every(r => !r.listingAvailable && r.listingTitle===''),true);
  const after = report();
  const deleted = after.rows.find(r => r.id === first);
  assert.deepEqual([deleted.title,deleted.createdAt,deleted.available,deleted.reports,deleted.ownerEdits,deleted.adminEdits],
    [null,edited.createdAt,false,2,3,1]);
  assert.equal(after.createdListings, 2);
});

test('daily changes use local calendar boundaries, previous-day baseline and actual edit tracking coverage', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateDatabase(db);
  const at = new Date('2027-02-03T07:00:00.000Z');
  db.prepare("UPDATE listing_analytics_tracking SET started_at=? WHERE id=1").run('2027-01-29T03:00:00.000Z');
  db.exec("INSERT INTO users(id,name,handle,city,bio,created_at) VALUES('u','U','@u','','','2026-01-01T00:00:00.000Z')");
  const publish = db.prepare(`INSERT INTO listings(id,owner_id,title,description,category,city,district,price,created_at,updated_at)
    VALUES(?,'u','Title','','help','','',0,?,?)`);
  const dates = ['2027-01-27T18:59:59.999Z', '2027-01-27T19:00:00.000Z', '2027-01-28T10:00:00.000Z',
    '2027-01-28T18:59:59.999Z', '2027-01-30T02:00:00.000Z', at.toISOString(), '2027-02-03T08:00:00.000Z'];
  dates.forEach((instant, i) => publish.run('offer' + i,instant,instant));
  db.exec("DELETE FROM listings WHERE id='offer3'");
  const edit = db.prepare("INSERT INTO listing_content_edits(listing_id,editor,at) VALUES('offer1','owner',?)");
  edit.run('2027-01-29T04:00:00.000Z'); edit.run('2027-01-30T04:00:00.000Z');
  for (let i=0; i<3; i++) edit.run('2027-01-31T04:00:00.000Z');
  edit.run(at.toISOString());
  const submit = db.prepare(`INSERT INTO reports(id,target_type,target_id,target_label,target_user_id,reporter_id,reason,details,status,created_at)
    VALUES(?,?,'offer1','Title','u',?,?,'','resolved',?)`);
  submit.run('baseline','listing','u','Алаяқтық',dates[0]);
  submit.run('r1','listing','u','Алаяқтық',dates[1]);
  submit.run('r2','listing','u','Басқа себеп',dates[3]);
  submit.run('notListing','user','u','Басқа себеп',dates[3]);
  submit.run('notReal','listing','demo-aya','Алаяқтық',dates[3]);
  submit.run('midnight','listing','u','Алаяқтық','2027-01-28T19:00:00.000Z');
  submit.run('today','listing','u','Алаяқтық',at.toISOString());
  submit.run('future','listing','u','Алаяқтық',dates[6]);
  const week = listingAnalyticsReport(db,7,'reported',1,at);
  const [first,partial,firstFull,rising,,,today] = week.daily;
  assert.equal(week.daily.length,7);
  assert.deepEqual([first.day,first.created,first.reports,first.change.created,first.change.reports],
    ['2027-01-28',3,2,2,1]);
  assert.deepEqual([first.edits,first.editCoverage,first.change.edits], [null,'untracked',null]);
  assert.deepEqual([partial.created,partial.change.created,partial.edits,partial.editCoverage,partial.change.edits], [0,-3,1,'partial',null]);
  assert.deepEqual([firstFull.edits,firstFull.editCoverage,firstFull.change.edits], [1,'full',null]);
  assert.equal(rising.change.edits,2);
  assert.equal(today.isToday,true);
  assert.deepEqual(today.change,{created:null,edits:null,reports:null});
  assert.deepEqual([today.created,today.edits,today.reports], [1,1,1]);
  assert.equal(week.daily.reduce((n,r) => n+r.created,0), week.createdListings);
  assert.equal(week.daily.reduce((n,r) => n+(r.edits ?? 0),0), week.ownerEdits+week.adminEdits);
  assert.equal(week.daily.reduce((n,r) => n+r.reports,0), week.reportCount);
  const month = listingAnalyticsReport(db,30,'all',1,at);
  assert.equal(month.daily.length,30);
  assert.deepEqual(month.daily.slice(-7),week.daily);
  for (const row of week.daily) {
    assert.equal(listingComplaintPage(db,7,{ day:row.day },1,at).totalRows,row.reports);
  }
  const one = listingComplaintPage(db,7,{ day:first.day,category:'help',reason:'Алаяқтық',listingId:'offer1' },2,at);
  assert.equal(one.page,1);
  assert.deepEqual(one.rows.map(r=>r.id),['r1']);
  assert.equal(listingComplaintPage(db,7,{ day:'2027-01-27' },1,at).totalRows,0);
  assert.equal(listingComplaintPage(db,7,{ day:'9999-12-31' },1,at).totalRows,0);
  for (const day of [null,'2027-2-03','2027-02-29','yesterday',['2027-01-31']]) assert.equal(isReportDay(day),false);
  assert.equal(isReportDay('2028-02-29'),true);
});

test('existing data, hard-deleted legacy targets, date boundaries and deterministic paging', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateDatabase(db);
  db.exec(`DROP TRIGGER retain_publication_count; DROP TABLE listing_analytics_tracking;
    DROP TABLE deleted_publications; DROP TABLE listing_content_edits; PRAGMA user_version=10`);
  const at = new Date('2027-03-05T11:12:13.500Z');
  db.prepare("INSERT INTO users(id,name,handle,city,bio,created_at) VALUES('writer','Name','@writer','','',?)").run(at.toISOString());
  const add = db.prepare(`INSERT INTO listings(id,owner_id,title,description,category,city,district,price,created_at,updated_at)
    VALUES(?,'writer','Public offer','','help','','',0,?,?)`);
  const start = '2027-02-26T19:00:00.000Z';
  const tooEarly = '2027-02-26T18:59:59.999Z';
  for (let i=0; i<24; i++) add.run('L'+String(i).padStart(2,'0'),start,at.toISOString());
  add.run('old',tooEarly,at.toISOString());
  add.run('already-deleted',start,start);
  db.exec("DELETE FROM listings WHERE id='already-deleted'");
  db.prepare(`INSERT INTO reports(id,target_type,target_id,target_user_id,reporter_id,target_label,reason,details,created_at)
    VALUES('r','listing','already-deleted','writer','writer','Old title','Басқа себеп','',?)`).run(at.toISOString());
  migrateDatabase(db);
  const all = (days, page=1) => listingAnalyticsReport(db,days,'all',page,at);
  const week = all(7);
  assert.equal(week.fromDay,'2027-02-27');
  assert.equal(week.createdListings,24);
  assert.equal(week.editedListings,0);
  assert.equal(week.totalRows,25);
  assert.equal(week.rows[0].id,'already-deleted');
  assert.equal(week.rows[0].createdAt,null);
  assert.equal(week.rows[0].title,null);
  assert.equal(week.rows.length,20);
  assert.deepEqual(all(7,2).rows.map(r => r.id),['L19','L20','L21','L22','L23']);
  assert.equal(all(7,999).page,2);
  assert.equal(all(30).createdListings,25);
  assert.equal(all(30).reportCount,1);
  migrateDatabase(db);
  assert.equal(all(7).trackingStartedAt, week.trackingStartedAt);
});
