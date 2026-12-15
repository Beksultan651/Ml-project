'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { isActivitySection } from '@/lib/activity-sections';

export function SectionVisit({ userId }: { userId: string }) {
  const path = usePathname();
  useEffect(() => {
    if (!isActivitySection(path)) return;
    const send = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', send);
      void fetch('/api/activity', { method: 'POST', headers: { 'x-activity-section': path }, keepalive: true }).catch(() => {});
    };
    document.addEventListener('visibilitychange', send);
    send();
    return () => document.removeEventListener('visibilitychange', send);
  }, [path, userId]);
  return null;
}
