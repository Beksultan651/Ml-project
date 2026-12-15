'use server';

import { cookies, headers } from 'next/headers';
import { getLocalStore, LocalError } from '@/lib/data';
import { siteRequest } from '@/lib/server/site-origin';
import type { Action, AuthCommand, SiteResult } from '@/lib/types';

export async function localAction(command?: Action | AuthCommand): Promise<SiteResult | { error: string }> {
  try {
    const h = await headers();
    if (!siteRequest(name => h.get(name))) return { error: 'Сұрауды Birge сайтынан жіберіңіз.' };
    const jar = await cookies();
    const token = jar.get('birge_session')?.value;
    const store = getLocalStore();
    const signedOut = { snapshot: null, auth: { authenticated: false } };
    if (command && (!command.data || typeof command.data !== 'object' || Array.isArray(command.data))) return { error: 'Сұрау пішімі дұрыс емес.' };
    if (command?.action === 'logout') {
      store.logout(token);
      jar.delete('birge_session');
      return signedOut;
    }
    const session = store.authSession(token);
    if (!session?.authenticated) {
      if (token) jar.delete('birge_session');
      return command ? { error: 'Жалғастыру үшін телефон нөмірі мен құпиясөз арқылы кіріңіз.' } : signedOut;
    }
    const auth = { authenticated: true };
    return command ? { ...store.act(session.userId, command), auth } : { snapshot: store.snapshot(session.userId), auth };
  } catch (failure) {
    return { error: failure instanceof LocalError ? failure.message : 'Деректерді сақтау мүмкін болмады. Қайта көріңіз.' };
  }
}
