import { AnalyticsNav } from './AnalyticsNav';
import { locales, type Language } from '@/lib/i18n/language';
import type { DeveloperHistory } from '@/lib/server/developer-analytics';
import { emptyHandover, type DeveloperHandover as Handover } from '@/lib/developer-handover';
import DeveloperHandover from './DeveloperHandover';

const copy = {
  kk: {
    title: 'Әзірлеушілердің жұмысы', intro: 'Әр автордың соңғы өзгерісі мен коммит тарихы.',
    authors: 'Git авторлары', commits: 'Коммиттер', latest: 'Соңғы өзгеріс', history: 'Коммит тарихы',
    unavailable: 'Бұл серверде Git тарихы қолжетімсіз.', empty: 'Бұл репозиторийге алғашқы коммит әлі енгізілмеген.',
    limits: 'Өзгерістер Git тарихынан алынды. Қалған жұмысты жоба иесі ескертпеге жазады. Уақыт Астана уақытымен берілген.',
    partial: 'Сандар мен авторлар қолжетімді тарихтың осы бетке жүктелген бөлігі бойынша көрсетілген.',
    untitled: 'Атаусыз коммит', unknown: 'Аты көрсетілмеген автор',
  },
  ru: {
    title: 'Работа разработчиков', intro: 'Последнее изменение и история коммитов каждого автора.',
    authors: 'Авторы Git', commits: 'Коммиты', latest: 'Последнее изменение', history: 'История коммитов',
    unavailable: 'История Git недоступна на этом сервере.', empty: 'В этом репозитории пока нет коммитов.',
    limits: 'Изменения взяты из истории Git. Владелец проекта указывает оставшиеся задачи в заметках. Время указано по Астане.',
    partial: 'Авторы и счётчики отражают только ту часть доступной истории, которая загружена на страницу.',
    untitled: 'Коммит без названия', unknown: 'Автор без имени',
  },
  en: {
    title: 'Developer contributions', intro: 'The latest change and commit history for each author.',
    authors: 'Git authors', commits: 'Commits', latest: 'Latest change', history: 'Commit history',
    unavailable: 'Git history is unavailable on this server.', empty: 'This repository has no commits yet.',
    limits: 'Changes come from Git. The project owner records remaining work in handover notes. Times are shown in Astana time.',
    partial: 'Authors and counts cover the portion of available history shown on this page.',
    untitled: 'Untitled commit', unknown: 'Unnamed author',
  },
};

const translations: Record<string, { kk: string; ru: string }> = {
  'Add report form and profile actions components, enhance validation messages, and implement authentication worker': {
    kk: 'Шағым формасын, профиль әрекеттерін және кіру сервисін қосты, тексеру хабарларын жаңартты.',
    ru: 'Добавлены форма жалобы, действия в профиле и обработчик входа, обновлены сообщения проверки.',
  },
  'feat(spam): add spam classification model and examples': {
    kk: 'Спамды анықтау моделін және мысалдарды қосты.', ru: 'Добавлены модель распознавания спама и примеры.',
  },
  'feat(i18n): add social messages for Kazakh and Russian translations': {
    kk: 'Қауымдастық хабарларының қазақша және орысша аудармаларын қосты.', ru: 'Добавлены казахские и русские переводы сообщений сообщества.',
  },
  'refactor: organize Birge marketplace by feature': {
    kk: 'Birge маркетінің кодын қызметтер бойынша бөлді.', ru: 'Код маркета Birge сгруппирован по функциям.',
  },
  'feat: add TypeScript types for services, users, listings, and actions': {
    kk: 'Қызметтерге, пайдаланушыларға, хабарландыруларға және әрекеттерге TypeScript типтерін қосты.',
    ru: 'Добавлены типы TypeScript для услуг, пользователей, объявлений и действий.',
  },
  'chore: initialize project with Next.js and TypeScript configuration': {
    kk: 'Next.js пен TypeScript негізіндегі жобаны баптады.', ru: 'Настроен проект на Next.js и TypeScript.',
  },
};

export default function DeveloperAnalytics({ history, language, notes }: {
  history: DeveloperHistory; language: Language; notes: Record<string, Handover>;
}) {
  const t = copy[language];
  const datetime = new Intl.DateTimeFormat(locales[language], { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  return <section className="social-page admin-panel owner-analytics">
    <header className="admin-header"><h1>{t.title}</h1><p>{t.intro}</p></header>
    <AnalyticsNav active="developers" language={language} />
    {history.count === 0
      ? <p className="card social-empty">{history.available ? t.empty : t.unavailable}</p>
      : <>
        <div className="admin-home-metrics">
          <div><strong>{history.authors.length}</strong><span>{t.authors}</span></div>
          <div><strong>{history.count}</strong><span>{t.commits}</span></div>
        </div>
        <p className="muted">{t.limits}{history.partial && ' ' + t.partial}</p>
        {history.authors.map(author => {
          const latest = author.commits[0];
          const title = language === 'en' ? latest.subject : translations[latest.subject]?.[language] || latest.subject;
          return <article key={author.key} className="card admin-detail">
            <h2>{author.label || t.unknown}</h2>
            <div className="admin-decision">
              <small>{t.latest}</small>
              <strong>{title || t.untitled}</strong>
              <small><time dateTime={latest.committedAt}>{datetime.format(new Date(latest.committedAt))}</time> · <code>{latest.hash}</code></small>
            </div>
            <DeveloperHandover authorKey={author.key} initial={notes[author.key] || emptyHandover} language={language} />
            <details className="admin-tools">
              <summary>{t.history} ({author.commits.length})</summary>
              <ol className="admin-log">{author.commits.map(commit => <li key={commit.hash}>
                <p className="admin-text">{commit.subject || t.untitled}</p>
                <small><time dateTime={commit.committedAt}>{datetime.format(new Date(commit.committedAt))}</time> · <code>{commit.hash}</code></small>
              </li>)}</ol>
            </details>
          </article>;
        })}
      </>}
  </section>;
}
