/** Only fixed section names may enter the activity log. */
export const sectionLabels = {
  '/': 'Басты бет', '/board': 'Хабарландырулар', '/create': 'Жариялау формасы',
  '/create/task': 'Тапсырма формасы', '/chats': 'Хабарламалар', '/people': 'Адамдарды іздеу',
  '/profile': 'Профиль', '/admin': 'Басқару панелі', '/admin/reports': 'Шағымдар',
  '/admin/listings': 'Жарияланымдар', '/admin/users': 'Пайдаланушылар',
  '/admin/suspicious': 'Күдікті тіркелулер', '/admin/log': 'Әрекеттер журналы',
} as const;

export function isActivitySection(value: unknown): value is keyof typeof sectionLabels {
  return typeof value === 'string' && Object.hasOwn(sectionLabels, value);
}
