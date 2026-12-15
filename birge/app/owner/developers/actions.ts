'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { getLocalStore } from '@/lib/data';
import { handoverLimit, type HandoverResult } from '@/lib/developer-handover';
import { readDeveloperHistory } from '@/lib/server/developer-analytics';
import { requireAnalyticsOwner } from '@/lib/server/owner-access';
import { siteRequest } from '@/lib/server/site-origin';

export async function saveHandover(key: string, revision: number, text: string): Promise<HandoverResult> {
  const h = await headers();
  if (!siteRequest(name => h.get(name))) return { status: 'origin' };
  await requireAnalyticsOwner();
  if (typeof key !== 'string' || !/^[a-f\d]{64}$/.test(key) || typeof text !== 'string' || text.length > handoverLimit
    || !Number.isSafeInteger(revision) || revision < 0) return { status: 'invalid' };
  const history = await readDeveloperHistory();
  if (!history.available || !history.authors.some(author => author.key === key)) return { status: 'unavailable' };
  const token = (await cookies()).get('birge_session')?.value;
  const result = getLocalStore().saveDeveloperHandover(token, key, revision, text);
  if (result.status === 'saved') revalidatePath('/owner/developers');
  return result;
}
