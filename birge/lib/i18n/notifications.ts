import type { Notice } from '../types';
import { reportReasons } from '../listings';

type Translate = (source: string, values?: Record<string, string | number>) => string;

const routes = {
  profile: /^\/profile$/,
  follow: /^\/profile\?user=[^&#]+$/,
  reportDecision: /^\/profile\?reports=1(?:#report-[\w-]+)?$/,
  reportInbox: /^\/admin\/reports\?target=[^&#]+$/,
  listing: /^\/board\?listing=[^&#]+$/,
};

const phrases: ReadonlyArray<[keyof typeof routes, string, string, string]> = [
  ['reportDecision', '«{label}» туралы шағымға қосымша мәлімет керек.', 'Нужны подробности по вашей жалобе на «{label}».', 'More details are needed for your report about “{label}”.'],
  ['reportInbox', 'Шұғыл шағым: {label}', 'Срочная жалоба: {label}', 'Urgent report: {label}'],
  ['reportInbox', 'Шағымға мәлімет қосылды: {label}', 'Поступило уточнение по жалобе: {label}', 'New details for report: {label}'],
  ['follow', '{name} сізге жазылды.', 'Новый подписчик: {name}.', '{name} started following you.'],
  ['profile', 'Әкімші профиліңіздің мәліметтерін өзгертті. Себебі: {reason}', 'Администратор изменил ваш профиль. Причина: {reason}', 'An administrator updated your profile. Reason: {reason}'],
  ['profile', 'Әкімші «{title}» хабарландыруыңызды өңдеді.', 'Администратор изменил ваше объявление «{title}».', 'An administrator edited your listing “{title}”.'],
  ['profile', 'Әкімші: «{title}» хабарландыруы белсенді деп белгіленді.', 'Администратор отметил объявление «{title}» как активное.', 'An administrator marked “{title}” as active.'],
  ['profile', 'Әкімші: «{title}» хабарландыруы аяқталған деп белгіленді.', 'Администратор отметил объявление «{title}» как завершённое.', 'An administrator marked “{title}” as completed.'],
  ['profile', 'Әкімші «{title}» хабарландыруыңызды біржола жойды.', 'Администратор безвозвратно удалил ваше объявление «{title}».', 'An administrator permanently deleted your listing “{title}”.'],
  ['reportInbox', 'Жаңа шағым: {label}. Себебі: {reason}', 'Новая жалоба на «{label}». Причина: {reason}', 'New report about “{label}”. Reason: {reason}'],
  ['reportDecision', '«{label}» туралы шағымыңыз қаралды. {resolution}', 'Ваша жалоба на «{label}» рассмотрена. {resolution}', 'Your report about “{label}” has been reviewed. {resolution}'],
  ['reportDecision', '«{label}» туралы шағымыңыз қабылданбады. {resolution}', 'Ваша жалоба на «{label}» отклонена. {resolution}', 'Your report about “{label}” was dismissed. {resolution}'],
  ['profile', '«{title}» хабарландыруы жасырылды. Себебі: {reason}', 'Объявление «{title}» скрыто. Причина: {reason}', 'The listing “{title}” was hidden. Reason: {reason}'],
  ['listing', '«{title}» хабарландыруы қалпына келтірілді. Себебі: {reason}', 'Объявление «{title}» восстановлено. Причина: {reason}', 'The listing “{title}” was restored. Reason: {reason}'],
  ['profile', 'Профиліңіз бұғатталды. Себебі: {reason}', 'Ваш профиль заблокирован. Причина: {reason}', 'Your profile was blocked. Reason: {reason}'],
  ['profile', 'Профиліңіз бұғаттан шығарылды. Себебі: {reason}', 'Ваш профиль разблокирован. Причина: {reason}', 'Your profile was unblocked. Reason: {reason}'],
  ['profile', 'Аккаунтыңыз жойылды. Себебі: {reason}', 'Ваш аккаунт удалён. Причина: {reason}', 'Your account was deleted. Reason: {reason}'],
  ['profile', 'Аккаунтыңыз қалпына келтірілді. Себебі: {reason}', 'Ваш аккаунт восстановлен. Причина: {reason}', 'Your account was restored. Reason: {reason}'],
  ['profile', 'Әкімші құқығы берілді.', 'Права администратора предоставлены.', 'Admin rights granted.'],
  ['profile', 'Әкімші құқығы алынды.', 'Права администратора отозваны.', 'Admin rights revoked.'],
  ['profile', '{name} профиліңізге пікір қалдырды ({rating}/5).', '{name} оставил(а) отзыв в вашем профиле ({rating}/5).', '{name} left a review on your profile ({rating}/5).'],
];

export const notificationMessages: Record<string, readonly [string, string]> = Object.fromEntries(
  phrases.map(([, source, ru, en]) => [source, [ru, en] as const]),
);

// Stored notifications predate localization. Match only the original fixed text for each route.
// For two fields, keep the original message if a field contains the separator itself.
const rules = phrases.map(([route, source]) => ({
  route, source, parts: source.split(/\{([a-z]+)\}/),
}));

function matchFields(text: string, parts: string[]) {
  if (parts.length === 1) return text === parts[0] ? {} : null;
  const first = parts[0], last = parts[parts.length - 1];
  if (!text.startsWith(first) || !text.endsWith(last) || text.length <= first.length + last.length) return null;

  const body = text.slice(first.length, text.length - last.length);
  if (parts.length === 3) return { [parts[1]]: body };
  const separator = parts[2], at = body.indexOf(separator);
  if (at < 1 || at !== body.lastIndexOf(separator) || at + separator.length === body.length) return null;
  return { [parts[1]]: body.slice(0, at), [parts[3]]: body.slice(at + separator.length) };
}

export function localizeNotice({ text, href }: Pick<Notice, 'text' | 'href'>, t: Translate): string {
  let result: string | undefined;
  for (const { route, source, parts } of rules) {
    if (!routes[route].test(href)) continue;
    const fields = matchFields(text, parts);
    if (!fields) continue;
    if (result !== undefined) return text;
    if (route === 'reportInbox' && fields.reason && reportReasons.includes(fields.reason)) fields.reason = t(fields.reason);
    result = t(source, fields);
  }
  return result ?? text;
}
