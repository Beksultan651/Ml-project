import { useLanguage } from '@/components/LanguageProvider';
import Link from 'next/link';
import type { Snapshot } from '@/lib/types';
import { moderationDate } from './moderation';

type RegistrationGroup = NonNullable<Snapshot['moderation']>['suspicious'][number];

export function SuspiciousAccounts({ groups }: { groups: RegistrationGroup[] }) {
  const { t, locale } = useLanguage();
  return <section className="admin-section registration-review" aria-label={t("Күдікті тіркелулер")}>
    <p>{t("Бір IP-мекенжайдан үш аккаунт ашылғанда осы тізімге түседі. Бір желіні отбасы, жатақхана немесе оқу орны ортақ пайдалана алады. Шара қолданар алдында аккаунттардың әрекетін қарап шығыңыз.")}</p>
    {groups.length === 0 ? <div className="card admin-empty"><h2>{t("Тіркелу шегіне жеткен желі жоқ")}</h2></div> :
      <ul className="card admin-list admin-log">{groups.map(group =>
        <li className="admin-log-row" key={group.ipTag}>
          <div className="admin-record-heading"><strong>{t('Желі {tag}', { tag: group.ipTag })}</strong>
            <time dateTime={group.lastSeen}>{t('Соңғы әрекет · {date}', { date: moderationDate(group.lastSeen, locale) })}</time></div>
          <div className="admin-detail-meta"><span>{t('Тіркелген аккаунттар · {count}', { count: group.signupCount.toLocaleString(locale) })}</span><span>{t('Шектен асқан әрекеттер · {count}', { count: group.deniedCount.toLocaleString(locale) })}</span></div>
          <ul className="registration-accounts">{group.accounts.map(account =>
            <li key={account.id}><Link className="social-text-link" href={'/admin/users?target=' + encodeURIComponent(account.id)}>{account.name} · {account.handle}</Link></li>
          )}</ul>
        </li>
      )}</ul>}
  </section>;
}
