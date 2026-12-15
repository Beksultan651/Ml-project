import { useLanguage } from '@/components/LanguageProvider';
import { ImagePlus, Pencil, Save } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { emptyDraft, type ProfileDraft } from '@/components/profile/profileDraft';
import type { UserProfile } from '@/lib/types';

export function AdminProfileEditor({ person, onSave }: { person: UserProfile; onSave: (profile: ProfileDraft, reason: string) => Promise<void> }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [reason, setReason] = useState(''), [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), version = useRef(0);
  useEffect(() => () => { version.current += 1; }, []);
  function close() { version.current += 1; setOpen(false); setReading(false); setError(''); trigger.current?.focus(); }
  function edit() { const { name, handle, city, bio, avatar } = person; setDraft({ name, handle, city, bio, avatar }); setReason(''); setError(''); setOpen(true); }
  function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    const revision = ++version.current; setError(''); setReading(false);
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) { setError('PNG, JPEG, WebP немесе GIF таңдаңыз. Сурет бос болмауы және 2 МБ-тан аспауы керек.'); return; }
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => { if (revision !== version.current) return; setReading(false); if (typeof reader.result === 'string') setDraft(previous => ({ ...previous, avatar: reader.result as string })); else setError('Сурет оқылмады.'); };
    reader.onerror = () => { if (revision === version.current) { setReading(false); setError('Сурет оқылмады. Басқа файл таңдаңыз.'); } };
    reader.readAsDataURL(file);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || reading || person.deleted) return;
    const clean = { ...draft, name: draft.name.trim(), handle: draft.handle.trim(), city: draft.city.trim(), bio: draft.bio.trim() };
    if (clean.name.length < 2 || !clean.city || !/^@?[a-zA-Z0-9_.]{3,30}$/.test(clean.handle)) { setError('Аты-жөні, @аты және қаласын дұрыс толтырыңыз.'); return; }
    if (reason.trim().length < 3) { setError('Өзгерту себебін кемінде 3 таңбамен жазыңыз.'); return; }
    setBusy(true); setError('');
    try { await onSave(clean, reason.trim()); close(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Профиль сақталмады.'); }
    finally { setBusy(false); }
  }
  return <div className={`admin-action${open ? ' expanded' : ''}`}>
    <button ref={trigger} className="button soft" type="button" aria-expanded={open} disabled={busy || person.deleted} onClick={() => open ? close() : edit()}><Pencil size={18} />{t("Профильді өңдеу")}</button>
    {open && <form className="admin-action-form draft admin-profile-form" onSubmit={submit} aria-label={t("{handle} профилін өңдеу", { handle: person.handle })}>
      <h3>{t('{name} · профильді өңдеу', { name: person.name })}</h3><p>{t("Жаңа @аты пайдаланушының профилінде көрінеді. Аккаунтқа кіру үшін расталған телефон нөмірі қолданылады.")}</p>
      <div className="social-avatar-editor"><Avatar person={draft} /><div><label className="social-upload"><ImagePlus size={18} />{t("Сурет таңдау")}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={t("Пайдаланушының профиль суреті")} disabled={busy || reading} onChange={chooseAvatar} /></label><small>{t("PNG, JPEG, WebP, GIF · 2 МБ дейін")}</small>{draft.avatar && <button className="social-text-button" type="button" disabled={busy || reading} onClick={() => setDraft(previous => ({ ...previous, avatar: '' }))}>{t("Суретті алып тастау")}</button>}</div></div>
      {reading && <p role="status">{t("Сурет дайындалуда…")}</p>}
      <label>{t("Аты-жөні")}<input autoFocus required minLength={2} maxLength={60} value={draft.name} disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <label>{t("@аты")}<input required maxLength={31} pattern="@?[a-zA-Z0-9_.]{3,30}" spellCheck={false} value={draft.handle} disabled={busy} onChange={event => setDraft({ ...draft, handle: event.target.value })} /><small>{t("3–30 латын әрпі, сан, нүкте немесе төменгі сызық.")}</small></label>
      <label>{t("Қала")}<input required maxLength={60} value={draft.city} disabled={busy} onChange={event => setDraft({ ...draft, city: event.target.value })} /></label>
      <label>{t("Өзі туралы")}<textarea rows={3} maxLength={500} value={draft.bio} disabled={busy} onChange={event => setDraft({ ...draft, bio: event.target.value })} /></label>
      <label>{t("Өзгерту себебі")}<textarea required minLength={3} maxLength={1000} rows={2} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      {error && <p className="social-error" role="alert">{t(error)}</p>}
      <div className="quick"><button className="button primary" type="submit" disabled={busy || reading}><Save size={18} />{busy ? t("Сақталуда…") : t("Өзгерістерді сақтау")}</button><button className="button soft" type="button" disabled={busy} onClick={close}>{t("Бас тарту")}</button></div>
    </form>}
  </div>;
}
