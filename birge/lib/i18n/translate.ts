import type { Language } from './language';
import { adminMessages } from './admin';
import { activityMessages } from './activity';
import { usageMessages } from './usage-labels';
import { marketMessages } from './market';
import { socialMessages } from './social';
import { coreMessages } from './core';
import { notificationMessages } from './notifications';
import { serverMessages, translateValidationError } from './server-messages';

const messages: Record<string, readonly [string, string]> = {
  ...activityMessages, ...serverMessages, ...notificationMessages, ...adminMessages, ...marketMessages, ...socialMessages, ...coreMessages, ...usageMessages,
};
export type Translate = (source: string, values?: Record<string, string | number>) => string;
export function translator(language: Language): Translate {
  const t: Translate = (source, values) => {
    let text = source;
    if (language !== 'kk') {
      if (Object.hasOwn(messages, source)) text = messages[source][language === 'ru' ? 0 : 1];
      else if (!values) return translateValidationError(source, t) ?? source;
    }
    return values ? text.replace(/\{(\w+)\}/g, (match, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : match) : text;
  };
  return t;
}
