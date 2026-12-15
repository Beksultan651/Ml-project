'use client';
import { unstable_isUnrecognizedActionError, usePathname, useRouter } from 'next/navigation';
import { SectionVisit } from './analytics/SectionVisit';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Action, ActionResult, AuthCommand, AuthState, SiteResult, Snapshot } from '@/lib/types';
import AuthScreen from './auth/AuthScreen';
import { bugReportPath } from '@/lib/bug-reports';

type SiteAction = (command?: Action | AuthCommand) => Promise<SiteResult | { error: string }>;
type App = {
  data: Snapshot | null; auth: AuthState | null; loading: boolean; error: string; outdated: boolean;
  refresh: () => Promise<void>; mutate: (command: Action) => Promise<ActionResult>;
  authenticate: (command: AuthCommand) => Promise<void>;
};
const AppContext = createContext<App | null>(null);
const updatedMessage = 'Birge жаңартылды. Жалғастыру үшін бетті жаңартыңыз.';

export function AppProvider({ children, action }: { children: ReactNode; action: SiteAction }) {
  const router = useRouter();
  const isBugReportPage = usePathname() === bugReportPath;
  const [data, setData] = useState<Snapshot | null>(null);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const actionRef = useRef(action);
  actionRef.current = action;
  const revision = useRef(0), pending = useRef(0), reading = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const initial = useRef<Promise<SiteResult> | null>(null);
  const receivedResponse = useRef(false);
  const outdated = useRef(false);

  const request = useCallback(async (command?: Action | AuthCommand) => {
    if (outdated.current) throw new Error(updatedMessage);
    let result: Awaited<ReturnType<SiteAction>>;
    try { result = await actionRef.current(command); }
    catch (failure) {
      if (unstable_isUnrecognizedActionError(failure)) {
        outdated.current = true;
        setError(updatedMessage);
        // Only the initial read can reload automatically. Later requests may have an unsaved draft.
        if (!receivedResponse.current && !command) {
          try {
            const key = 'birge.lastMissingAction';
            if (sessionStorage.getItem(key) !== failure.message) {
              sessionStorage.setItem(key, failure.message);
              window.location.reload();
            }
          } catch { /* A manual reload is available when tab storage is disabled. */ }
        }
        throw new Error(updatedMessage);
      }
      throw new Error(failure instanceof TypeError
        ? 'Серверге қосылу мүмкін болмады. Интернетті тексеріңіз.'
        : 'Сұрау орындалмады. Қайталап көріңіз.');
    }
    receivedResponse.current = true;
    if ('error' in result) throw new Error(result.error);
    return result;
  }, []);

  const accept = useCallback((result: SiteResult) => {
    setAuth(result.auth); setData(result.auth.authenticated ? result.snapshot : null);
    if (!outdated.current) setError('');
  }, []);

  const load = useCallback(() => request(), [request]);

  const mutate = useCallback((command: Action) => {
    pending.current++; revision.current++;
    const work = queue.current.catch(() => {}).then(async () => {
      try {
        const result = await request(command);
        accept(result);
        if (!result.auth.authenticated || !result.snapshot) throw new Error('Жалғастыру үшін аккаунтыңызға қайта кіріңіз.');
        return { snapshot: result.snapshot, ...(result.id ? { id: result.id } : {}) };
      } finally { pending.current--; }
    });
    queue.current = work;
    return work;
  }, [request, accept]);

  const authenticate = useCallback((command?: AuthCommand) => {
    pending.current++; revision.current++;
    const work = queue.current.catch(() => {}).then(async () => {
      try {
        const result = await request(command);
        if (!command && (!result.auth.authenticated || !result.snapshot)) {
          throw new Error('Кіру сеансы ашылмады. Cookie сақтауға рұқсат беріп, қайта кіріңіз.');
        }
        accept(result);
      } finally { pending.current--; }
    });
    queue.current = work;
    return work;
  }, [request, accept]);

  const refresh = useCallback(async () => {
    if (reading.current || pending.current || outdated.current) return;
    reading.current = true;
    const version = revision.current;
    try {
      const result = await load();
      if (version === revision.current) accept(result);
    } catch (failure) {
      if (version === revision.current) setError(failure instanceof Error ? failure.message : 'Деректер жүктелмеді.');
    } finally { reading.current = false; setLoading(false); }
  }, [load, accept]);

  useEffect(() => {
    let active = true;
    reading.current = true;
    initial.current ??= load();
    const version = revision.current;
    void initial.current.then(result => {
      if (active && version === revision.current) accept(result);
    }).catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Деректер жүктелмеді.'); })
      .finally(() => { reading.current = false; if (active) setLoading(false); });
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const poll = setInterval(visible, 4000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; clearInterval(poll); window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible); };
  }, [load, refresh, accept]);

  const retry = useCallback(async () => {
    if (outdated.current) window.location.reload();
    else await refresh();
  }, [refresh]);

  const needsReload = error === updatedMessage;
  return <AppContext.Provider value={{ data, auth, loading, error, outdated: needsReload, refresh: retry, mutate, authenticate }}>
    {auth?.authenticated && data && <SectionVisit userId={data.profile.id} />}
    {(auth?.authenticated && data) || isBugReportPage ? children :
      <AuthScreen loading={loading && !auth} connectionError={error} outdated={needsReload} refresh={retry} onVerified={async () => { await authenticate(); router.refresh(); }} />}
  </AppContext.Provider>;
}

export function useBirge() {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppProvider is required');
  return app;
}
