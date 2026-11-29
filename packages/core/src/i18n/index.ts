import { EN_MESSAGES, type I18nKey } from "./en";
import { UK_MESSAGES } from "./uk";
import type { Locale } from "./types";

export * from "./types";
export * from "./uk-inflect";
export { EN_MESSAGES, UK_MESSAGES, type I18nKey };

export function t(
  key: I18nKey,
  locale: Locale = "uk",
  params?: Readonly<Record<string, string | number>>
): string {
  const table = locale === "uk" ? UK_MESSAGES : EN_MESSAGES;
  const raw = Object.hasOwn(table, key) ? table[key] : EN_MESSAGES[key];
  if (!params) return raw;
  return raw.replace(/\{([A-Za-z0-9_]+)\}/g, (full, name: string) => {
    if (Object.hasOwn(params, name)) {
      return String(params[name]);
    }
    return full;
  });
}
