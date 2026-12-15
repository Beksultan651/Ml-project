import { reportReasons } from '@/lib/listings';
import type { Action, ModerationEvent } from '@/lib/types';

export type ModerationAction = (command: Action, success: string) => Promise<void>;

export const reportStatuses = { open: 'Қаралуда', resolved: 'Шешілді', dismissed: 'Қабылданбады' };
export const triageTopics = { threat: 'Қоқан-лоқы', fraud: 'Алаяқтық', spam: 'Спам', abuse: 'Қорлау', other: 'Басқа себеп' };
export const triageActions = {
  escalated: 'Шұғыл тексеруге жіберілді',
  queued: 'Тексеру кезегіне қосылды',
  needs_details: 'Қосымша мәлімет сұралды',
  duplicate: 'Бұрынғы шағымға байланыстырылды',
};
export const auditActions: Record<string, string> = {
  bindPhone: 'Аккаунтқа нөмір байланыстырылды',
  provisionAdmin: 'Әкімші тағайындалды', resolveReport: 'Шағым шешілді', dismissReport: 'Шағым қабылданбады',
  dismissListingFlag: 'Спам белгісі алынды.',
  removeListing: 'Жарияланым жасырылды', restoreListing: 'Жарияланым қалпына келтірілді',
  blockUser: 'Пайдаланушы бұғатталды', unblockUser: 'Бұғат алынды', grantAdmin: 'Әкімші құқығы берілді', revokeAdmin: 'Әкімші құқығы алынды',
  updateListing: 'Жарияланым өңделді', listingStatus: 'Жарияланым күйі өзгертілді', deleteListing: 'Жарияланым біржола жойылды',
  adminProfile: 'Пайдаланушы профилі өңделді', deleteUser: 'Аккаунт жойылды', restoreUser: 'Аккаунт қалпына келтірілді',
};

export function moderationDate(value: string, locale = 'kk-KZ') {
  return new Date(value).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

type Translate = (source: string, values?: Record<string, string | number>) => string;

export function reportReason(reason: string, t: Translate) {
  return reportReasons.includes(reason) ? t(reason) : reason;
}

const listingAuditPatterns: Record<string, readonly string[]> = {
  updateListing: ['«{title}» хабарландыруы өңделді.'],
  deleteListing: ['«{title}» хабарландыруы біржола жойылды.'],
  listingStatus: ['«{title}» хабарландыруы белсенді деп белгіленді.', '«{title}» хабарландыруы аяқталған деп белгіленді.'],
};

export function auditReason({ action, reason }: ModerationEvent, t: Translate) {
  if (['provisionAdmin', 'bindPhone', 'grantAdmin', 'revokeAdmin'].includes(action)) return t(reason);

  // Older audit rows contain the listing title inside the original sentence.
  for (const template of listingAuditPatterns[action] || []) {
    const [prefix, suffix] = template.split('{title}');
    if (reason.startsWith(prefix) && reason.endsWith(suffix)) {
      return t(template, { title: reason.slice(prefix.length, -suffix.length) });
    }
  }
  return reason;
}
