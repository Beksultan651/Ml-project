import { ImagePlus, Save } from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import { Avatar } from '@/components/Avatar';
import type { ProfileActions } from './useProfileActions';

export function ProfileEditForm({ actions }: { actions: ProfileActions }) {
  const { t } = useLanguage();
  const { draft, setDraft, submit, chooseAvatar, busy, readingAvatar, error, close } = actions;
  return <form className="draft profile-form" onSubmit={submit}>
    <h2>{t('Профильді өңдеу')}</h2>
    <div className="social-avatar-editor"><Avatar person={draft} large /><div><label className="social-upload"><ImagePlus size={18} />{t('Сурет таңдау')}<input aria-label={t('Профиль суретін таңдау')} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={chooseAvatar} disabled={busy || readingAvatar} /></label><small>{t('PNG, JPEG, WebP, GIF · 2 МБ дейін')}</small>{draft.avatar && <button className="social-text-button" type="button" disabled={busy || readingAvatar} onClick={() => setDraft(previous => ({ ...previous, avatar: '' }))}>{t('Суретті алып тастау')}</button>}</div></div>
    {readingAvatar && <p role="status">{t('Сурет жүктелуде…')}</p>}
    <label>{t('Аты-жөнің')}<input autoFocus autoComplete="name" required minLength={2} maxLength={60} value={draft.name} disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
    <label>{t('@атың')}<input required maxLength={31} pattern="@?[a-zA-Z0-9_.]{3,30}" spellCheck={false} aria-describedby="handle-hint" value={draft.handle} disabled={busy} onChange={event => setDraft({ ...draft, handle: event.target.value })} /></label>
    <small id="handle-hint">{t('3–30 латын әрпі, сан, нүкте немесе төменгі сызық.')}</small>
    <label>{t('Қалаң')}<input autoComplete="address-level2" required maxLength={60} value={draft.city} disabled={busy} onChange={event => setDraft({ ...draft, city: event.target.value })} /></label>
    <label>{t('Өзім туралы')}<textarea rows={5} maxLength={500} value={draft.bio} disabled={busy} onChange={event => setDraft({ ...draft, bio: event.target.value })} /></label>
    {error && <p className="social-error" role="alert">{t(error)}</p>}
    <div className="quick"><button className="button primary" type="submit" disabled={busy || readingAvatar}><Save size={19} />{busy ? t('Сақталуда…') : t('Сақтау')}</button><button className="button soft" type="button" disabled={busy} onClick={close}>{t('Бас тарту')}</button></div>
  </form>;
}
