'use client';

import { useLanguage } from '@/components/LanguageProvider';
import { localizeNotice } from '@/lib/i18n/notifications';

import Link from 'next/link';
import { Bell, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useBirge } from './AppProvider';

export default function NotificationMenu({ admin, reports }: { admin: boolean; reports: number }) {
  const { t, locale } = useLanguage();
  const { data, mutate } = useBirge();
  const [noticeError, setNoticeError] = useState('');
  const notices = data?.notifications ?? [];
  const unread = notices.filter(item => !item.read).length;

  return (
    <details onToggle={event => {
      if (event.currentTarget.open && unread) void mutate({ action: 'readNotifications', data: {} })
        .then(() => setNoticeError('')).catch(failure => setNoticeError(failure.message));
    }}><summary className="circle" aria-label={t("Оқиға хабарламалары")}><Bell size={21} />{unread > 0 && <sup>{unread}</sup>}</summary>
      <div className="popup notices"><b>{t("Оқиға хабарламалары")}</b>
        {noticeError && <p role="alert">{t(noticeError)}</p>}
        {!notices.length && <p>{admin ? t('Жаңа шағымдар мен хабарламалар осында келеді.') : t('Жаңа хабарлама, жазылушы немесе шағымға жауап осында көрінеді.')}</p>}
        {admin && <Link href="/admin/reports"><ShieldCheck size={16} /> {t('Шағымдарды қарау · {count} ашық', { count: reports })}</Link>}
        {notices.map(notice => <Link key={notice.id} href={notice.href}>{localizeNotice(notice, t)}<small>{new Date(notice.createdAt).toLocaleString(locale)}</small></Link>)}
      </div>
    </details>
  );
}
