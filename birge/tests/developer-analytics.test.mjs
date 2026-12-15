import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { historyLimit, readDeveloperHistory } from '../lib/server/developer-analytics.ts';
import { LocalStore } from '../lib/data.ts';

function repository(t) {
  const root = mkdtempSync(join(tmpdir(), 'birge-history-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (args, env = {}) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, GIT_AUTHOR_NAME: 'test contributor', GIT_AUTHOR_EMAIL: 'private@example.invalid',
      GIT_COMMITTER_NAME: 'test contributor', GIT_COMMITTER_EMAIL: 'private@example.invalid', ...env },
  }).trim();
  git(['init', '--quiet']);
  const commit = (subject, name, date) => git(['-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '-m', subject], {
    GIT_AUTHOR_NAME: name, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date,
  });
  return { root, git, commit };
}

test('shows recorded work by author, newest first, and keeps private metadata out', async t => {
  const { root, commit, git } = repository(t);
  commit('Initial setup', 'Mira', '2026-11-21T10:00:00Z');
  commit('Review b@example.invalid, +7 (707) 111-22-33, token=testValue', 'D. author@example.invalid', '2026-11-22T10:00:00Z');
  commit('Finish listing view', 'Mira', '2026-11-23T10:00:00Z');
  const r = await readDeveloperHistory(root);
  assert.deepEqual([r.available, r.partial, r.count], [true, false, 3]);
  assert.deepEqual(r.authors.map(a => [a.label, a.commits.length]), [['Mira', 2], ['D. …', 1]]);
  assert.equal(r.authors[0].commits[0].hash, git(['rev-parse', '--short', 'HEAD']));
  assert.equal(r.authors[0].commits[0].subject, 'Finish listing view');
  assert.doesNotMatch(JSON.stringify(r), /@|example\.invalid|111-22-33|testValue/);
  assert.match(r.authors[0].key, /^[a-f\d]{64}$/);
  commit('Follow-up', 'Mira', '2026-11-24T10:00:00Z');
  assert.equal((await readDeveloperHistory(root)).authors[0].key, r.authors[0].key);
});

test('distinguishes a new repository from a deployment without its own Git history', async t => {
  const { root } = repository(t);
  assert.deepEqual(await readDeveloperHistory(root), { available: true, partial: false, count: 0, authors: [] });
  const nested = join(root, 'deployed-app');
  mkdirSync(nested);
  assert.deepEqual(await readDeveloperHistory(nested), { available: false, partial: false, count: 0, authors: [] });
});

test('marks a limited history sample only after the displayed range is exceeded', async t => {
  const { root, git, commit } = repository(t);
  const seed = Array.from({ length: historyLimit }, (_, i) =>
    'commit refs/heads/history\ncommitter Test <dev@example.invalid> ' + (1700000000 + i) + ' +0000\ndata 5\nsetup\n\n'
  ).join('');
  execFileSync('git', ['fast-import', '--quiet'], { cwd: root, input: seed, windowsHide: true });
  git(['symbolic-ref', 'HEAD', 'refs/heads/history']);
  assert.equal((await readDeveloperHistory(root)).partial, false);
  commit('New endpoint', 'Test', '2026-11-23T10:00:00Z');
  const result = await readDeveloperHistory(root);
  assert.equal(result.partial, true);
  assert.equal(result.count, historyLimit);
  assert.equal(result.authors[0].commits[0].subject, 'New endpoint');
});

test('private handovers survive reopen and reject stale updates, including after clearing', t => {
  const directory = mkdtempSync(join(tmpdir(), 'birge-handovers-'));
  const oldPhone = process.env.BIRGE_ADMIN_PHONE;
  process.env.BIRGE_ADMIN_PHONE = '+77001110001';
  const path = join(directory, 'test.sqlite');
  let store = new LocalStore(path);
  t.after(() => {
    store.close();
    if (oldPhone === undefined) delete process.env.BIRGE_ADMIN_PHONE;
    else process.env.BIRGE_ADMIN_PHONE = oldPhone;
    rmSync(directory, { recursive: true, force: true });
  });
  const owner = store.loginVerifiedPhone('+77001110001', '192.0.2.10');
  const other = store.loginVerifiedPhone('+77001110002', '192.0.2.11');
  const key = 'a'.repeat(64);
  const otherKey = 'b'.repeat(64);
  assert.deepEqual(store.developerHandovers(owner.token), {});
  for (const token of [undefined, other.token]) {
    assert.throws(() => store.developerHandovers(token), { status: 403 });
    assert.throws(() => store.saveDeveloperHandover(token, key, 0, 'private'), { status: 403 });
  }
  store.provisionAdmin(store.snapshot(other.userId).profile.handle);
  assert.throws(() => store.developerHandovers(other.token), { status: 403 });
  assert.equal(store.saveDeveloperHandover(owner.token, 'unknown', 0, '').status, 'invalid');
  assert.equal(store.saveDeveloperHandover(owner.token, key, 0, 'X'.repeat(401)).status, 'invalid');
  const result = store.saveDeveloperHandover(owner.token, key, 0, '  Test acknowledgements privately.  ');
  assert.equal(result.status, 'saved');
  assert.equal(result.note.revision, 1);
  assert.equal(result.note.text, 'Test acknowledgements privately.');
  assert.ok(Number.isFinite(Date.parse(result.note.updatedAt)));
  assert.equal(store.developerHandovers(owner.token)[otherKey], undefined);
  assert.doesNotMatch(JSON.stringify(store.snapshot(owner.userId)), /acknowledgements privately/);
  store.close();
  store = new LocalStore(path);
  assert.deepEqual(store.developerHandovers(owner.token)[key], result.note);
  assert.deepEqual(store.saveDeveloperHandover(owner.token, key, 0, 'Stale draft'), { status: 'conflict', note: result.note });
  assert.deepEqual(store.saveDeveloperHandover(owner.token, key, 1, result.note.text), result);
  const cleared = store.saveDeveloperHandover(owner.token, key, 1, '');
  assert.equal(cleared.note.text, '');
  assert.equal(cleared.note.revision, 2);
  assert.equal(store.saveDeveloperHandover(owner.token, key, 0, 'Older draft').status, 'conflict');
  store.logout(owner.token);
  assert.throws(() => store.saveDeveloperHandover(owner.token, key, 2, 'Expired'), { status: 403 });
});
