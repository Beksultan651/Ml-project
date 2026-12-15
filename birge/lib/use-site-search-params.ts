import { useSearchParams } from 'next/navigation';

const empty = new URLSearchParams();

export function useSiteSearchParams() {
  return useSearchParams() ?? empty;
}
