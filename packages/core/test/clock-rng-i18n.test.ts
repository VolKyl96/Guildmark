import { describe, expect, it } from "vitest";
import {
  ambientLightAt,
  byId,
  bySex,
  dayOf,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  EN_MESSAGES,
  formatClockHHMM,
  hiddenRoll,
  houseTitle,
  MINUTES_PER_DAY,
  roll,
  seasonOf,
  stripHousePrefix,
  t,
  timeOfDayLabel,
  UK_MESSAGES,
  yearOf,
  type I18nKey,
} from "../src/index";

describe("world clock & continuous lighting", () => {
  it("computes days, seasons, years, and HH:MM labels deterministically", () => {
    expect(dayOf(0)).toBe(1);
    expect(dayOf(360)).toBe(1);
    expect(formatClockHHMM(360)).toBe("06:00");
    expect(dayOf(MINUTES_PER_DAY)).toBe(2);
    expect(seasonOf(0)).toBe("spring");
    expect(seasonOf(DAYS_PER_SEASON * MINUTES_PER_DAY)).toBe("summer");
    expect(seasonOf(DAYS_PER_SEASON * 2 * MINUTES_PER_DAY)).toBe("autumn");
    expect(seasonOf(DAYS_PER_SEASON * 3 * MINUTES_PER_DAY)).toBe("winter");
    expect(yearOf(0)).toBe(1);
    expect(yearOf(DAYS_PER_YEAR * MINUTES_PER_DAY)).toBe(2);
    expect(timeOfDayLabel(360, "uk")).toContain("06:00");
    expect(timeOfDayLabel(1200, "en")).toContain("20:00");
  });

  it("maintains strict continuity of ambientLightAt across all 1440 minutes and midnight boundary", () => {
    const atMidnightStart = ambientLightAt(0);
    const atMidnightEnd = ambientLightAt(MINUTES_PER_DAY);
    expect(atMidnightStart).toEqual(atMidnightEnd);

    // Check continuity across every 1-minute step of the full 24h cycle (including 1439 -> 0)
    for (let m = 0; m < MINUTES_PER_DAY; m++) {
      const a = ambientLightAt(m);
      const b = ambientLightAt((m + 1) % MINUTES_PER_DAY);
      expect(Math.abs(a.darkness - b.darkness)).toBeLessThan(0.02);
      expect(Math.abs(a.windowGlow - b.windowGlow)).toBeLessThan(0.025);
      expect(Math.abs(a.lanternGlow - b.lanternGlow)).toBeLessThan(0.025);
      expect(a.windowGlow).toBeGreaterThanOrEqual(0);
      expect(a.windowGlow).toBeLessThanOrEqual(1);
      expect(a.lanternGlow).toBeGreaterThanOrEqual(0);
      expect(a.lanternGlow).toBeLessThanOrEqual(1);
    }

    // Midday has zero glow; deep night has full window & lantern glow
    expect(ambientLightAt(12 * 60).windowGlow).toBe(0);
    expect(ambientLightAt(12 * 60).tintHex).toBe(0xffffff);
    expect(ambientLightAt(23 * 60).windowGlow).toBe(1);
    expect(ambientLightAt(23 * 60).lanternGlow).toBe(1);
    expect(ambientLightAt(19 * 60).windowGlow).toBeGreaterThan(0.2);
  });
});

describe("deterministic PRNG & hiddenRoll", () => {
  it("stays strictly deterministic and uniform across 10,000 invocations in [0, 1)", () => {
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const key = `kronburg:tick:${i}`;
      const r1 = roll(key);
      const r2 = roll(key);
      expect(r1).toBe(r2);
      expect(r1).toBeGreaterThanOrEqual(0);
      expect(r1).toBeLessThan(1);
      sum += r1;
    }
    const mean = sum / 10_000;
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });

  it("isolates hiddenRoll across secrets so secret rolls cannot be guessed from public scope", () => {
    let diffCount = 0;
    for (let i = 0; i < 1_000; i++) {
      const scope = `year:${i}:disaster`;
      const pub = roll(scope);
      const h1 = hiddenRoll(0xdeadbeef, scope);
      const h2 = hiddenRoll(0xdeadbeee, scope); // 1-bit flip in secret
      expect(h1).toBe(hiddenRoll(0xdeadbeef, scope));
      expect(h1).not.toBe(pub);
      if (Math.abs(h1 - h2) > 0.01) diffCount++;
    }
    expect(diffCount).toBeGreaterThan(950);
  });

  it("sorts canonically by UTF-16 code units via byId", () => {
    const items = [{ id: "z_plot" }, { id: "A_plot" }, { id: "a_plot" }, { id: "B_plot" }];
    const sorted = [...items].sort(byId).map((x) => x.id);
    expect(sorted).toEqual(["A_plot", "B_plot", "a_plot", "z_plot"]);
  });
});

describe("EN/UK i18n & uk-inflect invariants", () => {
  it("guarantees complete, non-empty Ukrainian and English dictionaries", () => {
    const enKeys = Object.keys(EN_MESSAGES) as I18nKey[];
    const ukKeys = Object.keys(UK_MESSAGES) as I18nKey[];
    expect([...ukKeys].sort(byId)).toEqual([...enKeys].sort(byId));

    const placeholders = (s: string) => [...s.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort();
    for (const key of enKeys) {
      expect(EN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(UK_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(placeholders(UK_MESSAGES[key]), key).toEqual(placeholders(EN_MESSAGES[key]));
    }
    expect(t("hud.year", "uk", { year: 1412 })).toBe("Рік 1412");
    expect(t("hud.year", "en", { year: 1412 })).toBe("Year 1412");
  });

  it("inflects by sex and prevents duplicate house prefixes ('Дім Дім X')", () => {
    expect(bySex("m", "Майстер", "Майстриня")).toBe("Майстер");
    expect(bySex("f", "Майстер", "Майстриня")).toBe("Майстриня");

    expect(stripHousePrefix("Дім Дім Ворон")).toBe("Ворон");
    expect(stripHousePrefix("Рід Коваль")).toBe("Коваль");
    expect(stripHousePrefix("House of House Falke")).toBe("Falke");

    expect(houseTitle("Коваль", "uk")).toBe("Дім Коваль");
    expect(houseTitle("Дім Коваль", "uk")).toBe("Дім Коваль");
    expect(houseTitle("Дім Дім Коваль", "uk")).toBe("Дім Коваль");
    expect(houseTitle("House Коваль", "en")).toBe("House Коваль");
  });
});
