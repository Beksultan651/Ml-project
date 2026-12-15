'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { saveHandover } from '@/app/owner/developers/actions';
import { handoverLimit, type DeveloperHandover, type HandoverResult } from '@/lib/developer-handover';
import { locales, type Language } from '@/lib/i18n/language';

const copy = {
  kk: {
    label: 'Қай жерден жалғастыру керек', none: 'Ескертпе жазылмаған.', add: 'Ескертпе қосу', edit: 'Ескертпені өзгерту',
    field: 'Жоба иесінің ескертпесі', save: 'Сақтау', saving: 'Сақталуда…', saved: 'Сақталды.', updated: 'Жаңартылған уақыты',
    conflict: 'Ескертпе басқа терезеде өзгертілді. Соңғы нұсқасын ашып, түзету енгізіңіз.', load: 'Соңғы нұсқаны ашу',
    invalid: 'Ескертпе 400 таңбадан аспауы керек.', unavailable: 'Автор деректері жүктелмеді. Бетті жаңартыңыз.',
    origin: 'Бұл әрекетті Birge сайтынан орындаңыз.', error: 'Сақтау мүмкін болмады. Қайталап көріңіз.',
    outdated: 'Birge жаңартылды. Жазған мәтініңізді көшіріп, бетті жаңартыңыз.',
  },
  ru: {
    label: 'С чего продолжить', none: 'Заметки пока нет.', add: 'Добавить заметку', edit: 'Изменить заметку',
    field: 'Заметка владельца проекта', save: 'Сохранить', saving: 'Сохранение…', saved: 'Сохранено.', updated: 'Обновлено',
    conflict: 'Заметка изменилась в другом окне. Откройте последнюю версию перед редактированием.', load: 'Открыть последнюю версию',
    invalid: 'В заметке должно быть не более 400 символов.', unavailable: 'Данные автора недоступны. Обновите страницу.',
    origin: 'Выполните это действие на сайте Birge.', error: 'Не удалось сохранить. Попробуйте ещё раз.',
    outdated: 'Birge обновился. Скопируйте текст заметки и обновите страницу.',
  },
  en: {
    label: 'Where to resume', none: 'No handover note yet.', add: 'Add note', edit: 'Edit note',
    field: 'Project owner’s note', save: 'Save', saving: 'Saving…', saved: 'Saved.', updated: 'Updated',
    conflict: 'Another window updated this note. Open the latest version before editing.', load: 'Open latest version',
    invalid: 'Keep the note within 400 characters.', unavailable: 'Author data is unavailable. Reload the page.',
    origin: 'Open Birge to perform this action.', error: 'The note could not be saved. Try again.',
    outdated: 'Birge has been updated. Copy your note and reload the page.',
  },
};

export default function DeveloperHandover({ authorKey, language, initial }: {
  authorKey: string; language: Language; initial: DeveloperHandover;
}) {
  const t = copy[language];
  const id = useId();
  const [current, setCurrent] = useState(initial);
  const [draft, setDraft] = useState(initial.text);
  const [feedback, setFeedback] = useState<HandoverResult['status'] | 'error' | 'outdated' | ''>('');
  const [pending, start] = useTransition();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    start(async () => {
      try {
        const result = await saveHandover(authorKey, current.revision, draft);
        setFeedback(result.status);
        if ('note' in result) setCurrent(result.note);
        if (result.status === 'saved') setDraft(result.note.text);
      } catch (error) { setFeedback(unstable_isUnrecognizedActionError(error) ? 'outdated' : 'error'); }
    });
  }
  const formatted = current.updatedAt && new Intl.DateTimeFormat(locales[language], {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty',
  }).format(new Date(current.updatedAt));
  return <section className="admin-decision" aria-labelledby={id}>
    <strong id={id}>{t.label}</strong>
    <p className={current.text ? 'admin-text' : 'muted'}>{current.text || t.none}</p>
    {current.updatedAt && <small>{t.updated} · <time dateTime={current.updatedAt}>{formatted}</time></small>}
    <details className="admin-tools">
      <summary>{current.text ? t.edit : t.add}</summary>
      <form className="admin-action-form" onSubmit={submit}>
        <label>{t.field}<textarea value={draft} maxLength={handoverLimit} rows={3} disabled={pending || feedback === 'conflict'}
          onChange={e => { setDraft(e.target.value); setFeedback(''); }} /></label>
        {feedback && <small role="status">{t[feedback]}</small>}
        {feedback === 'conflict'
          ? <button className="button soft" type="button" onClick={() => { setDraft(current.text); setFeedback(''); }}>{t.load}</button>
          : <button className="button primary" type="submit" disabled={pending || draft === current.text}>{pending ? t.saving : t.save}</button>}
      </form>
    </details>
  </section>;
}
