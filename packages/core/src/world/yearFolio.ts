/**
 * Year Folio (Sprint 04 §4): a concise public chronicle page written at each year boundary.
 * Built from the finished year's world, before the new year's theme is rolled.
 */
import type { DistrictId } from "../nav/types";
import { magistratHolder } from "../politics/magistrat";
import { chronicleYearOf, SEASONS, yearOf } from "../time/clock";
import { rollSeasonDisaster } from "./disaster";
import type { DisasterKind, WorldState } from "./types";
import type { YearThemeId } from "./yearThemes";

export const MAX_YEAR_FOLIOS = 10;

export interface YearFolioDisaster {
  readonly kind: DisasterKind;
  readonly targetDistrict: DistrictId;
}

export interface YearFolio {
  readonly year: number;
  readonly theme: YearThemeId;
  readonly burgomasterDynastyId: string | null;
  readonly tribuneDynastyId: string | null;
  readonly pactsSealedCount: number;
  readonly convictionsCount: number;
  /** The four struck seasonal disasters, spring first. */
  readonly disasterSummary: readonly YearFolioDisaster[];
  readonly leadingRenownDynastyId: string | null;
}

/** Folio of the year that `world0` (the last minute of that year) closes; `yearOf` is 1-based. */
export function buildYearFolio(world0: WorldState): YearFolio {
  const y = yearOf(world0.minute);
  const inYear = (minute: number | null) => minute !== null && yearOf(minute) === y;
  const leader = [...world0.dynasties].sort((a, b) => b.renown - a.renown || (a.id < b.id ? -1 : 1))[0];
  return {
    year: chronicleYearOf(world0.minute),
    theme: world0.yearTheme,
    burgomasterDynastyId: magistratHolder(world0, "burgomaster"),
    tribuneDynastyId: magistratHolder(world0, "peoples_tribune"),
    pactsSealedCount: world0.pacts.filter((p) => inYear(p.sealedAtMinute)).length,
    convictionsCount: world0.courtCases.filter((c) => c.status === "guilty" && inYear(c.closedAtMinute)).length,
    // Every season's disaster is a pure roll of the host secret and has struck by year end.
    disasterSummary: SEASONS.map((_, i) => {
      const d = rollSeasonDisaster(world0.secret, (y - 1) * SEASONS.length + i, world0.townId);
      return { kind: d.kind, targetDistrict: d.targetDistrict };
    }),
    leadingRenownDynastyId: leader?.id ?? null,
  };
}

export function recordYearFolio(world0: WorldState, world: WorldState): WorldState {
  return { ...world, yearFolios: [...world.yearFolios, buildYearFolio(world0)].slice(-MAX_YEAR_FOLIOS) };
}
