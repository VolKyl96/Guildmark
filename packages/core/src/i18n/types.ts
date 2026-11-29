export type Locale = "uk" | "en";
export type Sex = "m" | "f";

export interface Msg {
  readonly uk: string;
  readonly en: string;
}

export function m(uk: string, en: string): Msg {
  return { uk, en };
}

export function resolveMsg(msg: Msg, locale: Locale): string {
  return locale === "uk" ? msg.uk : msg.en;
}
