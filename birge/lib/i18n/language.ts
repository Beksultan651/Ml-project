export const languages = ['kk', 'ru', 'en'] as const;
export type Language = typeof languages[number];
export const languageCookie = 'birge_language';
export const locales: Record<Language, string> = { kk: 'kk-KZ', ru: 'ru-KZ', en: 'en-GB' };

export function isLanguage(value: unknown): value is Language {
  return languages.some(language => language === value);
}

export function preferredLanguage(saved?: string, header?: string | null): Language {
  if (isLanguage(saved)) return saved;
  const preferences = (header || '').split(',').map(entry => {
    const [tag, quality] = entry.trim().toLowerCase().split(/\s*;\s*/);
    const weight = quality === undefined ? 1 : Number(quality.replace(/^q=/, ''));
    return { language: tag.split('-')[0], weight };
  }).filter(p => p.weight > 0 && p.weight <= 1).sort((a, b) => b.weight - a.weight);
  for (const { language } of preferences) if (isLanguage(language)) return language;
  return 'kk';
}
