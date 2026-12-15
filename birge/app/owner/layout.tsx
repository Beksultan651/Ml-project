'use client';

import type { ReactNode } from 'react';
import { useBirge } from '@/components/AppProvider';

export default function OwnerLayout({ children }: { children: ReactNode }) {
  return useBirge().data?.analyticsOwner ? children : null;
}
