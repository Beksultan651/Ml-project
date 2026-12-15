import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useBirge } from '@/components/AppProvider';
import type { UserProfile } from '@/lib/types';
import { emptyDraft, type ProfileDraft } from './profileDraft';

export function useProfileActions(requestedUser: string | null) {
  const { data, mutate } = useBirge();
  const router = useRouter();
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readingAvatar, setReadingAvatar] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const avatarVersion = useRef(0);

  useEffect(() => {
    if (!editing && returnFocus.current) { editButton.current?.focus(); returnFocus.current = false; }
  }, [editing]);
  useEffect(() => { setEditing(false); setError(''); setSaved(false); avatarVersion.current += 1; setReadingAvatar(false); }, [requestedUser]);
  useEffect(() => {
    if (data?.profile.blocked) { setEditing(false); avatarVersion.current += 1; setReadingAvatar(false); }
  }, [data?.profile.blocked]);

  function close() { avatarVersion.current += 1; setReadingAvatar(false); returnFocus.current = true; setEditing(false); setError(''); }
  function edit() {
    if (!data || data.profile.blocked) return;
    const { name, handle, city, bio, avatar } = data.profile;
    setDraft({ name, handle, city, bio, avatar }); setError(''); setSaved(false); setEditing(true);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || readingAvatar || !data || data.profile.blocked) return;
    const clean = { ...draft, name: draft.name.trim(), handle: draft.handle.trim(), city: draft.city.trim(), bio: draft.bio.trim() };
    if (clean.name.length < 2 || !clean.city) { setError('Аты-жөніңіз кемінде 2 таңбадан тұруы керек. Қалаңызды да толтырыңыз.'); return; }
    if (!/^@?[a-zA-Z0-9_.]{3,30}$/.test(clean.handle)) { setError('@аты 3–30 латын әрпінен, саннан, нүктеден немесе төменгі сызықтан тұруы керек.'); return; }
    setBusy(true); setError('');
    try { await mutate({ action: 'profile', data: clean }); close(); setSaved(true); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Профиль сақталмады. Қайта көріңіз.'); }
    finally { setBusy(false); }
  }
  function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    const version = ++avatarVersion.current;
    setError(''); setReadingAvatar(false);
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) { setError('PNG, JPEG, WebP немесе GIF суретін таңдаңыз.'); return; }
    if (file.size > 2 * 1024 * 1024 || !file.size) { setError('Сурет бос болмауы және 2 МБ-тан аспауы керек.'); return; }
    setReadingAvatar(true);
    const reader = new FileReader();
    reader.onload = () => {
      if (version !== avatarVersion.current) return;
      setReadingAvatar(false);
      const avatar = reader.result;
      if (typeof avatar === 'string') setDraft(previous => ({ ...previous, avatar }));
      else setError('Суретті оқу мүмкін болмады.');
    };
    reader.onerror = () => { if (version === avatarVersion.current) { setReadingAvatar(false); setError('Суретті оқу мүмкін болмады. Басқа суретті таңдаңыз.'); } };
    reader.readAsDataURL(file);
  }
  async function follow(person: UserProfile) {
    if ((person.blocked && !person.followed) || data?.profile.blocked) return;
    setBusy(true); setError('');
    try { await mutate({ action: 'follow', data: { id: person.id, enabled: !person.followed } }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Жазылуды өзгерту мүмкін болмады.'); }
    finally { setBusy(false); }
  }
  async function message(id: string) {
    if (data?.profile.blocked || data?.people.find(person => person.id === id)?.blocked) return;
    setBusy(true); setError('');
    try {
      const result = await mutate({ action: 'conversation', data: { members: [id] } });
      if (!result.id) throw new Error('Чат ашылмады. Қайта көріңіз.');
      router.push(`/chats?conversation=${encodeURIComponent(result.id)}`);
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Чатты ашу мүмкін болмады.'); }
    finally { setBusy(false); }
  }

  return { draft, setDraft, editing, error, saved, busy, readingAvatar, editButton, close, edit, submit, chooseAvatar, follow, message };
}

export type ProfileActions = ReturnType<typeof useProfileActions>;
