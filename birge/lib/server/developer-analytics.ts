import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export const historyLimit = 200;

export type DeveloperCommit = { hash: string; committedAt: string; subject: string };
export type DeveloperHistory = {
  available: boolean;
  partial: boolean;
  count: number;
  authors: { key: string; label: string; commits: DeveloperCommit[] }[];
};

function publicText(value: string, max: number) {
  return value
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/(?:mailto:)?[^\s<>()[\],;:@]+@[^\s<>()[\],;:@]+/giu, '…')
    .replace(/(?:https?:\/\/|ssh:\/\/|git:\/\/)[^\s<>]+/gi, '…')
    .replace(/(?<![\p{L}\d])(?:\+?7|8)[ ().-]*(?:\d[ ().-]*){9}\d(?!\d)/gu, '…')
    .replace(/\b(?:password|passwd|secret|token|api[_-]?key|authorization)\s*[:=]\s*(?:bearer\s+)?(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '…')
    .replace(/\b(?:bearer\s+[\w.~/-]{12,}|\d{6,12}:[\w-]{28,})/gi, '…')
    .replace(/\b(?:github_pat_|gh[pousr]_|sk-|AKIA)[\w-]{10,}/gi, '…')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function readDeveloperHistory(directory = process.cwd()): Promise<DeveloperHistory> {
  const empty = { available: true, partial: false, count: 0, authors: [] };
  const git = async (...args: string[]) => (await execute('git', ['--no-pager', ...args], {
    cwd: directory, encoding: 'utf8', timeout: 4000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  })).stdout;
  try {
    // Git otherwise walks up into an unrelated enclosing checkout.
    await access(join(directory, '.git'));
    const shallow = (await git('rev-parse', '--is-shallow-repository')).trim() === 'true';
    let log: string;
    try {
      log = await git('log', 'HEAD', '--no-color', '--no-decorate', '--no-notes', '--no-show-signature',
        '-z', '-n', String(historyLimit + 1), '--format=%h%x00%cI%x00%an%x00%s', '--');
    } catch (error) {
      try { await git('rev-parse', '--quiet', '--verify', 'HEAD'); }
      catch (headError) { if ((headError as { code?: unknown }).code === 1) return empty; }
      throw error;
    }
    const fields = log.split('\0');
    const authors = new Map<string, DeveloperHistory['authors'][number]>();
    let count = 0;
    for (let i = 0; i + 3 < fields.length && count < historyLimit; i += 4) {
      const [hash, committedAt, name, subject] = fields.slice(i, i + 4);
      if (!/^[a-f\d]{4,64}$/i.test(hash) || Number.isNaN(Date.parse(committedAt))) continue;
      const author = authors.get(name) ?? {
        key: createHash('sha256').update(name).digest('hex'), label: publicText(name, 72), commits: [],
      };
      author.commits.push({ hash, committedAt, subject: publicText(subject, 220) });
      authors.set(name, author);
      count++;
    }
    const contributors = Array.from(authors.values());
    const newestFirst = (a: DeveloperCommit, b: DeveloperCommit) => Date.parse(b.committedAt) - Date.parse(a.committedAt);
    for (const contributor of contributors) contributor.commits.sort(newestFirst);
    contributors.sort((a, b) => newestFirst(a.commits[0], b.commits[0]));
    return { available: true, partial: shallow || fields.length > historyLimit * 4 + 1, count, authors: contributors };
  } catch {
    return { ...empty, available: false };
  }
}
