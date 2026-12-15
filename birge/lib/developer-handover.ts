export const handoverLimit = 400;
export type DeveloperHandover = { text: string; revision: number; updatedAt: string | null };
export const emptyHandover: DeveloperHandover = { text: '', revision: 0, updatedAt: null };

export type HandoverResult =
  | { status: 'saved' | 'conflict'; note: DeveloperHandover }
  | { status: 'invalid' | 'unavailable' | 'origin' };
