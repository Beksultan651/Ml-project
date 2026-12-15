import { cookies } from 'next/headers';
import { getLocalStore } from '@/lib/data';
import { isActivitySection } from '@/lib/activity-sections';
import { siteRequest } from '@/lib/server/site-origin';

export async function POST(request: Request) {
  if (!siteRequest(name => request.headers.get(name))) return new Response(null, { status: 403 });
  const section = request.headers.get('x-activity-section');
  if (!isActivitySection(section)) return new Response(null, { status: 400 });
  const token = (await cookies()).get('birge_session')?.value;
  if (token) getLocalStore().visitSection(token, section);
  return new Response(null, { status: 204 });
}
