import type { UserProfile } from '@/lib/types';

export function Avatar({ person, large = false }: { person: Pick<UserProfile, 'name' | 'avatar'>; large?: boolean }) {
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'B';
  return <span className={`social-avatar${large ? ' social-avatar-large' : ''}`} aria-hidden="true">
    {person.avatar ? <img src={person.avatar} alt="" /> : initials}
  </span>;
}
