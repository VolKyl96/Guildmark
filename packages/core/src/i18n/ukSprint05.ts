import type { EN_SPRINT05_MESSAGES } from "./enSprint05";

export type Sprint05Key = keyof typeof EN_SPRINT05_MESSAGES;

export const UK_SPRINT05_MESSAGES: Record<Sprint05Key, string> = {
  "town.nebelsteg": "Небельштег",
  "town.kronburg.desc": "Місто на скельній терасі й млиновому струмку",
  "town.nebelsteg.desc": "Річковий порт на трьох островах, мостах і швидких протоках",
  "lobby.town": "Місто Хроніки",
  "district.island_citadel": "Купецький Острів",
  "district.craft_spit": "Реміснича Коса",
  "district.harbor_wharves": "Причали Туманного Броду",
  "district.river_meadows": "Зарічні Луки",
  "caravan.return_cargo": "Зворотний дар: +{units} {good}",
  "caravan.overseas_stock": "Заморська скриня",
  "caravan.overseas_empty": "У заморській скрині Дому ще немає рідкісних дарів.",
  "inspector.signature_ware": "Фірмова марка: {ware}",
  "encounter.rubric": "Пригода на околицях",
  "encounter.member": "Рідня в дорозі: {name}",
  "encounter.expires": "Час на рішення: {minutes} хв",
};
