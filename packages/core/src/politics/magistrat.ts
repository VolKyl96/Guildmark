/**
 * Magistrat of Kronburg (Sprint 04 §1): four elected town offices paid from the treasury surplus,
 * each with one systemic lever (decree, watch district, gate tariff). Public town knowledge.
 */
import { isFreeHouse } from "../economy/freeman";
import type { GoodId } from "../economy/goods";
import type { DistrictId } from "../nav/types";
import { districtsForTown, getTownProfile, type TownId } from "../towns/registry";
import type { Dynasty, WorldState } from "../world/types";

/** Treasury gold that municipal payouts never touch, so street customers always get dawn stipends. */
export const MIN_TREASURY_RESERVE_GOLD = 120;

export function spendableTreasury(treasuryGold: number): number {
  return Math.max(0, treasuryGold - MIN_TREASURY_RESERVE_GOLD);
}

export const MAGISTRAT_OFFICE_IDS = ["burgomaster", "watch_captain", "customs_warden", "peoples_tribune"] as const;
export type MagistratOfficeId = (typeof MAGISTRAT_OFFICE_IDS)[number];

export const TOWN_DECREE_IDS = ["standard_charter", "paved_highways", "fire_cisterns", "open_gates_week"] as const;
export type TownDecreeId = (typeof TOWN_DECREE_IDS)[number];

export const GATE_TARIFF_IDS = ["low", "normal", "high"] as const;
export type GateTariffId = (typeof GATE_TARIFF_IDS)[number];

export const DISTRICT_IDS = [
  "upper_terrace",
  "mill_valley",
  "market_suburb",
  "outskirts",
  "island_citadel",
  "craft_spit",
  "harbor_wharves",
  "river_meadows",
] as const satisfies readonly DistrictId[];

export interface MagistratSeatState {
  readonly officeId: MagistratOfficeId;
  readonly holderDynastyId: string | null;
  /** Map of voter dynastyId -> candidate dynastyId (read safely via `Object.hasOwn` + `isSafeKey`). */
  readonly votes: Readonly<Record<string, string>>;
}

export interface MagistratState {
  readonly offices: Readonly<Record<MagistratOfficeId, MagistratSeatState>>;
  readonly decree: TownDecreeId;
  readonly patrolDistrict: DistrictId;
  readonly gateTariff: GateTariffId;
}

/** Dawn stipend ceilings per office. */
export const MAGISTRAT_STIPEND_GOLD: Readonly<Record<MagistratOfficeId, number>> = {
  burgomaster: 6,
  watch_captain: 5,
  customs_warden: 4,
  peoples_tribune: 8,
};
export const TRIBUNE_SEASON_RENOWN = 2;
export const PAVED_HIGHWAYS_SPEED = 1.15;
export const FIRE_CISTERNS_DAMAGE = 0.5;
export const OPEN_GATES_GOODS: readonly GoodId[] = ["grain", "timber", "ore", "wool"];
export const OPEN_GATES_BELOW_UNITS = 8;
export const OPEN_GATES_UNITS = 3;
export const GATE_TARIFF_TOLL_GOLD: Readonly<Record<GateTariffId, number>> = { low: 1, normal: 2, high: 4 };

export function civicVoteWeight(dynasty: Pick<Dynasty, "civicRank" | "renown">): number {
  return 1 + dynasty.civicRank + Math.floor(Math.max(0, dynasty.renown) / 40);
}

export function canHoldMagistratOffice(
  world: Pick<WorldState, "workshops">,
  dynasty: Pick<Dynasty, "id" | "renown" | "civicRank">,
  officeId: MagistratOfficeId
): boolean {
  if (officeId === "peoples_tribune") return isFreeHouse(world, dynasty.id);
  if (officeId === "burgomaster") return dynasty.renown >= 15 || dynasty.civicRank >= 1;
  return true;
}

/** Weighted plurality: each house backs its valid explicit vote, else itself when eligible. Ties: renown, then id. */
export function electMagistratOffice(
  world: Pick<WorldState, "dynasties" | "workshops">,
  officeId: MagistratOfficeId,
  votes: Readonly<Record<string, string>>
): string | null {
  const tally = new Map<string, number>();
  const eligible = (id: string) => {
    const d = world.dynasties.find((x) => x.id === id);
    return d && canHoldMagistratOffice(world, d, officeId) ? d : null;
  };
  for (const voter of world.dynasties) {
    const chosen = Object.hasOwn(votes, voter.id) ? eligible(votes[voter.id]) : null;
    const target = chosen ?? eligible(voter.id);
    if (target) tally.set(target.id, (tally.get(target.id) ?? 0) + civicVoteWeight(voter));
  }
  const renown = (id: string) => world.dynasties.find((d) => d.id === id)?.renown ?? 0;
  const ranked = [...tally].sort((x, y) => y[1] - x[1] || renown(y[0]) - renown(x[0]) || (x[0] < y[0] ? -1 : 1));
  return ranked[0]?.[0] ?? null;
}

export function initialMagistrat(
  world: Pick<WorldState, "dynasties" | "workshops">,
  townId: TownId = "kronburg"
): MagistratState {
  const seat = (officeId: MagistratOfficeId): MagistratSeatState => ({
    officeId,
    holderDynastyId: electMagistratOffice(world, officeId, {}),
    votes: {},
  });
  return {
    offices: {
      burgomaster: seat("burgomaster"),
      watch_captain: seat("watch_captain"),
      customs_warden: seat("customs_warden"),
      peoples_tribune: seat("peoples_tribune"),
    },
    decree: "standard_charter",
    patrolDistrict: getTownProfile(townId).defaultPatrolDistrict,
    gateTariff: "normal",
  };
}

/** Re-elects every office with its standing votes (e.g. a sitting tribune who just founded a workshop loses the seat). */
export function reconcileMagistrat(world: WorldState): WorldState {
  const mg = world.magistrat;
  if (!mg) return world;
  let changed = false;
  const offices = { ...mg.offices };
  for (const id of MAGISTRAT_OFFICE_IDS) {
    const holderDynastyId = electMagistratOffice(world, id, offices[id].votes);
    if (holderDynastyId === offices[id].holderDynastyId) continue;
    offices[id] = { ...offices[id], holderDynastyId };
    changed = true;
  }
  return changed ? { ...world, magistrat: { ...mg, offices } } : world;
}

export function magistratHolder(world: Pick<WorldState, "magistrat">, officeId: MagistratOfficeId): string | null {
  return world.magistrat?.offices[officeId]?.holderDynastyId ?? null;
}

export function activeDecree(world: Pick<WorldState, "magistrat">): TownDecreeId {
  return world.magistrat?.decree ?? "standard_charter";
}

/** `actor` backs `candidateId` for `officeId`; the candidate must be eligible. Same world when nothing changes. */
export function castMagistratVote(world: WorldState, actor: Dynasty, officeId: MagistratOfficeId, candidateId: string): WorldState {
  const mg = world.magistrat;
  const candidate = world.dynasties.find((d) => d.id === candidateId);
  if (!mg || !candidate || !canHoldMagistratOffice(world, candidate, officeId)) return world;
  const seat = mg.offices[officeId];
  if (Object.hasOwn(seat.votes, actor.id) && seat.votes[actor.id] === candidate.id) return world;
  const votes = { ...seat.votes, [actor.id]: candidate.id };
  const holderDynastyId = electMagistratOffice(world, officeId, votes);
  return { ...world, magistrat: { ...mg, offices: { ...mg.offices, [officeId]: { ...seat, votes, holderDynastyId } } } };
}

/** Office levers: only the sitting holder may pull them. */
function withLever(world: WorldState, actor: Dynasty, officeId: MagistratOfficeId, patch: Partial<MagistratState>): WorldState {
  const mg = world.magistrat;
  if (!mg || magistratHolder(world, officeId) !== actor.id) return world;
  const next = { ...mg, ...patch };
  return next.decree === mg.decree && next.patrolDistrict === mg.patrolDistrict && next.gateTariff === mg.gateTariff
    ? world
    : { ...world, magistrat: next };
}

export const enactTownDecree = (world: WorldState, actor: Dynasty, decree: TownDecreeId) =>
  withLever(world, actor, "burgomaster", { decree });
export const setWatchDistrict = (world: WorldState, actor: Dynasty, patrolDistrict: DistrictId) =>
  districtsForTown(world.townId).includes(patrolDistrict)
    ? withLever(world, actor, "watch_captain", { patrolDistrict })
    : world;
export const setGateTariff = (world: WorldState, actor: Dynasty, gateTariff: GateTariffId) =>
  withLever(world, actor, "customs_warden", { gateTariff });

/** Dawn office stipends, drawn only from the treasury surplus above the reserve. */
export function payMagistratStipends(world: WorldState): WorldState {
  if (!world.magistrat) return world;
  let treasury = world.townTreasuryGold;
  const pay = new Map<string, number>();
  for (const id of MAGISTRAT_OFFICE_IDS) {
    const holder = magistratHolder(world, id);
    const amount = Math.min(MAGISTRAT_STIPEND_GOLD[id], spendableTreasury(treasury));
    if (!holder || amount <= 0 || !world.dynasties.some((d) => d.id === holder)) continue;
    treasury -= amount;
    pay.set(holder, (pay.get(holder) ?? 0) + amount);
  }
  if (pay.size === 0) return world;
  const dynasties = world.dynasties.map((d) => (pay.has(d.id) ? { ...d, gold: d.gold + pay.get(d.id)! } : d));
  return { ...world, townTreasuryGold: treasury, dynasties };
}

/** Seasonal renown of the People's Tribune. */
export function stepMagistratSeason(world: WorldState): WorldState {
  const tribune = magistratHolder(world, "peoples_tribune");
  if (!tribune) return world;
  return {
    ...world,
    dynasties: world.dynasties.map((d) => (d.id === tribune ? { ...d, renown: d.renown + TRIBUNE_SEASON_RENOWN } : d)),
  };
}

/** Open Gates Week: countryside wagons top up scarce raw goods at dawn (no gold moves). */
export function stepOpenGates(world: WorldState): WorldState {
  if (activeDecree(world) !== "open_gates_week") return world;
  const short = OPEN_GATES_GOODS.filter((g) => world.market.stocks[g] < OPEN_GATES_BELOW_UNITS);
  if (short.length === 0) return world;
  const stocks = { ...world.market.stocks };
  for (const g of short) stocks[g] += OPEN_GATES_UNITS;
  return { ...world, market: { ...world.market, stocks } };
}

/** Hero gate toll under the current tariff (Sealed Word houses pay one less, never below 1). */
export function heroGateToll(world: Pick<WorldState, "magistrat">, dynasty: Pick<Dynasty, "traditions">): number {
  const base = GATE_TARIFF_TOLL_GOLD[world.magistrat?.gateTariff ?? "normal"];
  return dynasty.traditions.includes("sealed_word") ? Math.max(1, base - 1) : base;
}

/** Caravan gate toll scaled by the customs tariff. */
export function tariffCaravanToll(toll: number, gateTariff: GateTariffId = "normal"): number {
  if (gateTariff === "low") return Math.max(1, Math.round(toll * 0.75));
  return gateTariff === "high" ? Math.round(toll * 1.25) : toll;
}
