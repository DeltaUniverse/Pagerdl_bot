import en from "./locales/en.json" with { type: "json" };

export type LocaleDict = typeof en;
export type MessageKey = keyof LocaleDict;

export const MESSAGES: LocaleDict = en;

/**
 * Translate/format a message key with variable substitutions.
 */
export function t(
  _lang: string | undefined,
  key: MessageKey,
  params: Record<string, string | number> = {}
): string {
  let message = MESSAGES[key] || String(key);

  for (const [paramKey, paramValue] of Object.entries(params)) {
    message = message.replace(new RegExp(`\\{${paramKey}\\}`, "g"), String(paramValue));
  }

  return message;
}
