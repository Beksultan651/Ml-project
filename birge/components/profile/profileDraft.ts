import type { UserProfile } from '@/lib/types';

export type ProfileDraft = Pick<UserProfile, 'name' | 'handle' | 'city' | 'bio' | 'avatar'>;
export const emptyDraft: ProfileDraft = { name: '', handle: '', city: '', bio: '', avatar: '' };
