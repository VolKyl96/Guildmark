export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const MINUTES_PER_DAY = MINUTES_PER_HOUR * HOURS_PER_DAY; // 1440
export const DAY_START_MINUTE = 6 * MINUTES_PER_HOUR; // 06:00 (360)
export const WORK_START_MINUTE = 7 * MINUTES_PER_HOUR; // 07:00 (420)
export const WORK_END_MINUTE = 19 * MINUTES_PER_HOUR; // 19:00 (1140)
export const NIGHT_START_MINUTE = 22 * MINUTES_PER_HOUR; // 22:00 (1320)

export const DAYS_PER_SEASON = 3;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length; // 12
export const BASE_CHRONICLE_YEAR = 1412;

export type DayPhase = "night" | "dawn" | "morning" | "midday" | "afternoon" | "dusk";

export interface AmbientLightState {
  /** 24-bit RGB multiply tint (0xffffff in clear daylight, 0x141b29 in deep night). */
  readonly tintHex: number;
  /** CSS hex representation of tintHex (e.g. "#141b29"). */
  readonly tintCss: string;
  /** Overall darkness factor in [0, 1] (0 at midday, ~0.76 at night). */
  readonly darkness: number;
  /** Warm interior candle/hearth window glow intensity in [0, 1]. */
  readonly windowGlow: number;
  /** Moving lantern/torch glow intensity in [0, 1]. */
  readonly lanternGlow: number;
  /** Semantic phase of the day. */
  readonly phase: DayPhase;
}

export function minuteOfDay(worldMinute: number): number {
  const mod = worldMinute % MINUTES_PER_DAY;
  return mod < 0 ? mod + MINUTES_PER_DAY : mod;
}

export function dayOf(worldMinute: number): number {
  const safe = Math.max(0, worldMinute);
  return Math.floor(safe / MINUTES_PER_DAY) + 1;
}

export function seasonOf(worldMinute: number): Season {
  const dayZero = dayOf(worldMinute) - 1;
  const seasonIdx = Math.floor(dayZero / DAYS_PER_SEASON) % SEASONS.length;
  return SEASONS[seasonIdx];
}

export function yearOf(worldMinute: number): number {
  const dayZero = dayOf(worldMinute) - 1;
  return Math.floor(dayZero / DAYS_PER_YEAR) + 1;
}

export function chronicleYearOf(worldMinute: number): number {
  return BASE_CHRONICLE_YEAR + yearOf(worldMinute) - 1;
}

export function phaseOfDay(minOfDayRaw: number): DayPhase {
  const m = minuteOfDay(minOfDayRaw);
  if (m >= 300 && m < 420) return "dawn"; // 05:00 - 07:00
  if (m >= 420 && m < 690) return "morning"; // 07:00 - 11:30
  if (m >= 690 && m < 900) return "midday"; // 11:30 - 15:00
  if (m >= 900 && m < 1080) return "afternoon"; // 15:00 - 18:00
  if (m >= 1080 && m < 1290) return "dusk"; // 18:00 - 21:30
  return "night"; // 21:30 - 05:00
}

export function isNightMinute(worldMinute: number): boolean {
  const m = minuteOfDay(worldMinute);
  return m >= NIGHT_START_MINUTE || m < DAY_START_MINUTE;
}

export function isWorkshopShiftMinute(worldMinute: number): boolean {
  const m = minuteOfDay(worldMinute);
  return m >= WORK_START_MINUTE && m < WORK_END_MINUTE;
}

export function formatClockHHMM(worldMinute: number): string {
  const m = Math.floor(minuteOfDay(worldMinute));
  const hh = Math.floor(m / MINUTES_PER_HOUR);
  const mm = m % MINUTES_PER_HOUR;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function timeOfDayLabel(worldMinute: number, locale: "uk" | "en" = "uk"): string {
  const phase = phaseOfDay(worldMinute);
  const hhmm = formatClockHHMM(worldMinute);
  const phaseLabels: Record<DayPhase, { uk: string; en: string }> = {
    dawn: { uk: "Світанок", en: "Dawn" },
    morning: { uk: "Ранок", en: "Morning" },
    midday: { uk: "Полудень", en: "Midday" },
    afternoon: { uk: "Пополудні", en: "Afternoon" },
    dusk: { uk: "Сутінки", en: "Dusk" },
    night: { uk: "Ніч", en: "Night" },
  };
  return `${phaseLabels[phase][locale]} · ${hhmm}`;
}

function clamp01(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(hexA: number, hexB: number, t: number): number {
  const u = clamp01(t);
  const rA = (hexA >> 16) & 0xff;
  const gA = (hexA >> 8) & 0xff;
  const bA = hexA & 0xff;

  const rB = (hexB >> 16) & 0xff;
  const gB = (hexB >> 8) & 0xff;
  const bB = hexB & 0xff;

  const r = Math.round(lerp(rA, rB, u));
  const g = Math.round(lerp(gA, gB, u));
  const b = Math.round(lerp(bA, bB, u));
  return (r << 16) | (g << 8) | b;
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, "0")}`;
}

const COLOR_NIGHT = 0x141b29; // Deep Flemish nocturnal indigo-charcoal
const COLOR_DAWN = 0xdba982; // Soft rose-amber morning mist
const COLOR_DAY = 0xffffff; // Neutral daylight
const COLOR_DUSK_AMBER = 0xd69660; // Golden-hour sunset amber

/**
 * Continuous 24-hour lighting curve.
 * Periodic over [0, 1440) with exact C1 continuity across midnight (0 === 1440).
 * - Night:    21:30 (1290) -> 05:00 (300)
 * - Dawn:     05:00 (300)  -> 07:00 (420)
 * - Daylight: 07:00 (420)  -> 18:00 (1080)
 * - Dusk:     18:00 (1080) -> 21:30 (1290)
 */
export function ambientLightAt(rawMinuteOfDay: number): AmbientLightState {
  const m = minuteOfDay(rawMinuteOfDay);
  const phase = phaseOfDay(m);

  let tintHex = COLOR_NIGHT;
  let darkness = 0.76;
  let windowGlow = 1.0;
  let lanternGlow = 1.0;

  if (m >= 420 && m < 1080) {
    // Full daylight 07:00..18:00
    tintHex = COLOR_DAY;
    darkness = 0;
    windowGlow = 0;
    lanternGlow = 0;
  } else if (m >= 300 && m < 420) {
    // Dawn 05:00..07:00 (split at 06:00 = 360)
    if (m < 360) {
      const k = smoothstep(300, 360, m);
      tintHex = lerpRgb(COLOR_NIGHT, COLOR_DAWN, k);
      darkness = lerp(0.76, 0.28, k);
      windowGlow = lerp(1.0, 0.42, k);
      lanternGlow = lerp(1.0, 0.35, k);
    } else {
      const k = smoothstep(360, 420, m);
      tintHex = lerpRgb(COLOR_DAWN, COLOR_DAY, k);
      darkness = lerp(0.28, 0, k);
      windowGlow = lerp(0.42, 0, k);
      lanternGlow = lerp(0.35, 0, k);
    }
  } else if (m >= 1080 && m < 1290) {
    // Dusk 18:00..21:30 (split at 19:30 = 1170)
    if (m < 1170) {
      const k = smoothstep(1080, 1170, m);
      tintHex = lerpRgb(COLOR_DAY, COLOR_DUSK_AMBER, k);
      darkness = lerp(0, 0.32, k);
      windowGlow = lerp(0, 0.68, k);
      lanternGlow = lerp(0, 0.55, k);
    } else {
      const k = smoothstep(1170, 1290, m);
      tintHex = lerpRgb(COLOR_DUSK_AMBER, COLOR_NIGHT, k);
      darkness = lerp(0.32, 0.76, k);
      windowGlow = lerp(0.68, 1.0, k);
      lanternGlow = lerp(0.55, 1.0, k);
    }
  }

  return {
    tintHex,
    tintCss: hexToCss(tintHex),
    darkness,
    windowGlow,
    lanternGlow,
    phase,
  };
}
