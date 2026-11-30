import { bySex, m, resolveMsg, t, type FamilyRole, type Locale, type Msg, type Sex } from "@guildmark/core";

/** Ukrainian feminine forms; the core table holds the masculine ones. */
const FEMININE: Readonly<Record<FamilyRole, Msg>> = {
  master: m("Старша Майстриня Цеху", "Master of the Yard"),
  factor: m("Купчиня-Управителька", "Factor & Caravaner"),
  envoy: m("Голос Дому", "Voice of the House"),
  warden: m("Охоронниця Двору", "Yard Warden"),
  heir: m("Учениця і Спадкоємиця", "Apprentice & Heir"),
};

export function roleTitle(role: FamilyRole, sex: Sex, locale: Locale): string {
  return bySex(sex, t(`role.${role}`, locale), resolveMsg(FEMININE[role], locale));
}
