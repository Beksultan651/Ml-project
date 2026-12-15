import { cookies } from 'next/headers';
import { getLocalStore } from '@/lib/data';
import { siteRequest } from '@/lib/server/site-origin';
import { LocalError, record } from '@/lib/server/validation';

export async function POST(request: Request) {
  if (!siteRequest(name => request.headers.get(name))) return new Response(null, { status: 403 });
  const token = (await cookies()).get('birge_session')?.value;
  if (!token) return new Response(null, { status: 401 });
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return new Response(null, { status: 415 });

  try {
    const { feature, reason } = record(await request.json());
    getLocalStore().submitUsageFeedback(token, feature, reason);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof SyntaxError) return new Response(null, { status: 400 });
    if (error instanceof LocalError) return new Response(null, { status: error.status });
    throw error;
  }
}
