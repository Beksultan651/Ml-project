import { useLanguage } from '@/components/LanguageProvider';
import Link from 'next/link';
import { Pencil } from 'lucide-react';
import type { Listing, UserProfile } from '@/lib/types';
import { AdminAction } from './AdminAction';
import { AdminProfileEditor } from './AdminProfileEditor';
import type { ModerationAction } from './moderation';

export function ListingActions({ listing, act }: { listing: Listing; act: ModerationAction }) {
  const { t } = useLanguage();
  const removed = listing.moderation === 'removed';
  return <div className="admin-actions">
    <Link className="button soft" href={`/create?edit=${encodeURIComponent(listing.id)}&from=admin`}><Pencil size={17} />{t("Өңдеу")}</Link>
    <AdminAction key={`${listing.id}-${listing.status}`} label={listing.status === 'active' ? t("Аяқталды деп белгілеу") : t("Қайта ашу")} explanation={t("Хабарландырудың күйі өзгертіледі. Авторы сақталады.")} confirmation={t("Жарияланым күйін өзгертуді растаймын.")}
      onConfirm={() => act({ action: 'listingStatus', data: { id: listing.id, status: listing.status === 'active' ? 'completed' : 'active' } }, 'Жарияланым күйі өзгертілді.')} />
    <AdminAction key={`${listing.id}-${listing.moderation}`} label={removed ? t("Жасыру белгісін алу") : t("Уақытша жасыру")} dangerous={!removed}
      explanation={removed ? t("Жасыру белгісі алынады. Автор бұғатталған не жойылған болса, жарияланым жасырын қалады.") : t("Жарияланым жалпы тізімнен жасырылады. Кейін осы панельден қалпына келтіруге болады.")}
      onConfirm={reason => act({ action: 'moderateListing', data: { id: listing.id, removed: !removed, reason } }, removed ? 'Жасыру белгісі алынды.' : 'Жарияланым жасырылды.')} />
    <AdminAction key={'delete-' + listing.id} label={t("Біржола жою")} dangerous explanation={t("«{title}» біржола жойылады. Қалпына келтіру мүмкін болмайды.", { title: listing.title })} confirmation={t("Жарияланымды біржола жоюды растаймын.")}
      onConfirm={() => act({ action: 'deleteListing', data: { id: listing.id } }, 'Жарияланым біржола жойылды.')} />
  </div>;
}

export function UserActions({ person, own, act }: { person: UserProfile; own: boolean; act: ModerationAction }) {
  const { t } = useLanguage();
  if (person.deleted) return <AdminAction key={'restore-' + person.id} label={t("Аккаунтты қалпына келтіру")} explanation={t("Пайдаланушы байланыстырылған нөміріне код алып, қайта кіре алады. Бұрынғы бұғаттау мен жасыру ережелері сақталады.")}
    onConfirm={reason => act({ action: 'restoreUser', data: { id: person.id, reason } }, 'Аккаунт қалпына келтірілді.')} />;
  return <div className="admin-actions">
    <AdminProfileEditor key={person.id} person={person} onSave={(profile, reason) => act({ action: 'adminProfile', data: { ...profile, id: person.id, reason } }, 'Пайдаланушы профилі сақталды.')} />
    {!own && person.role !== 'admin' && <>
      <AdminAction key={`${person.id}-${person.blocked}`} label={person.blocked ? t("Бұғатты алу") : t("Бұғаттау")} dangerous={!person.blocked} explanation={person.blocked ? t("Аккаунттың жариялау, жазылу және хабарлама жіберу мүмкіндіктері қайта қосылады.") : t("Пайдаланушы жариялай алмайды, жазыла алмайды және хабарлама жібере алмайды.")}
        onConfirm={reason => act({ action: 'blockUser', data: { id: person.id, blocked: !person.blocked, reason } }, person.blocked ? 'Бұғат алынды.' : 'Аккаунт бұғатталды.')} />
      <AdminAction key={'delete-' + person.id} label={t("Аккаунтты жою")} dangerous withReason explanation={t("Кіру сеанстары жабылып, профиль мен жарияланымдар жасырылады. Чаттар мен шағымдар сақталады; аккаунтты кейін қалпына келтіруге болады.")} confirmation={t("{name} ({handle}) аккаунтын жоюды растаймын.", { name: person.name, handle: person.handle })}
        onConfirm={reason => act({ action: 'deleteUser', data: { id: person.id, reason } }, 'Аккаунт жойылды. Қалпына келтіруге болады.')} />
    </>}
    {!own && !person.isDemo && <AdminAction key={`${person.id}-${person.role}`} label={person.role === 'admin' ? t("Әкімші құқығын алу") : t("Әкімші тағайындау")} dangerous={person.role === 'admin'} disabled={person.blocked}
      explanation={person.role === 'admin' ? t("Пайдаланушының қарапайым аккаунты сақталады.") : t("Пайдаланушы жарияланымдар мен аккаунттарды басқару құқығын алады.")} confirmation={t("{name} ({handle}) үшін әкімші құқығын өзгертуді растаймын.", { name: person.name, handle: person.handle })}
      onConfirm={() => act({ action: 'adminRole', data: { id: person.id, role: person.role === 'admin' ? 'user' : 'admin' } }, 'Әкімші құқығы өзгертілді.')} />}
    {own && <small>{t("Өз аккаунтыңызды жоюға және өз әкімші құқығыңызды алуға болмайды.")}</small>}
    {!own && person.role === 'admin' && <small>{t("Бұғаттау немесе жою үшін алдымен әкімші құқығын алыңыз.")}</small>}
    {person.isDemo && <small>{t("Үлгі профильге әкімші құқығы берілмейді.")}</small>}
    {person.blocked && !person.isDemo && <small>{t("Әкімші тағайындау үшін алдымен бұғатты алыңыз.")}</small>}
  </div>;
}
