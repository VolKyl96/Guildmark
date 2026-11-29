import type { Locale, Sex } from "./types";

/**
 * Selects gender-inflected word/phrase according to character sex.
 */
export function bySex(sex: Sex, maleForm: string, femaleForm: string): string {
  return sex === "f" ? femaleForm : maleForm;
}

const HOUSE_PREFIX_RE = /^(?:дім\s+|рід\s+|house\s+of\s+|house\s+)+/iu;

/**
 * Strips any repeated leading house/dynasty prefixes ("Дім ", "Рід ", "House ", "House of ")
 * so calling `houseTitle` on an already-prefixed string never produces "Дім Дім X".
 */
export function stripHousePrefix(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  const stripped = trimmed.replace(HOUSE_PREFIX_RE, "").trim();
  return stripped.length > 0 ? stripped : trimmed;
}

/**
 * Formats a canonical dynasty title ("Дім Коваль" in UK, "House Коваль" in EN)
 * without duplicating house prefixes.
 */
export function houseTitle(rawName: string, locale: Locale): string {
  const base = stripHousePrefix(rawName);
  if (!base) {
    return locale === "uk" ? "Дім Безіменний" : "House Nameless";
  }
  return locale === "uk" ? `Дім ${base}` : `House ${base}`;
}
