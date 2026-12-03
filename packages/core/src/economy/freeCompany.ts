/** The Free Seasonal Company: once-a-season civic contracts for free houses of civic rank II+, paid by the town. */
import { spendEnergy } from "../dynasty/health";
import { m, type Msg } from "../i18n/types";
import { seasonOf } from "../time/clock";
import { getTownProfile } from "../towns/registry";
import { seasonIndexOf } from "../world/disaster";
import type { Dynasty, WorldState } from "../world/types";
import { grantServicePoints, isFreeHouse } from "./freeman";
import { GUILD_ADULT_AGE } from "./guilds";

export const FREE_COMPANY_CONTRACT_IDS = ["harvest_drive", "dike_shoring", "rebuild_brigade"] as const;
export type FreeCompanyContractId = (typeof FREE_COMPANY_CONTRACT_IDS)[number];
export const FREE_COMPANY_ENERGY = 2;
export const FREE_COMPANY_MIN_CIVIC_RANK = 2;
export const CIVIC_PILLAR_RENOWN = 2;

export interface FreeCompanyContract {
  readonly id: FreeCompanyContractId;
  readonly name: Msg;
  readonly renown: number;
  readonly servicePoints: number;
}

export const FREE_COMPANY_CONTRACTS: Readonly<Record<FreeCompanyContractId, FreeCompanyContract>> = {
  harvest_drive: { id: "harvest_drive", name: m("Жнивна Толока", "Harvest Drive"), renown: 5, servicePoints: 20 },
  dike_shoring: { id: "dike_shoring", name: m("Укріплення Греблі", "Dike Shoring"), renown: 6, servicePoints: 22 },
  rebuild_brigade: { id: "rebuild_brigade", name: m("Відбудова Кварталу", "Rebuild Brigade"), renown: 6, servicePoints: 24 },
};

export function freeCompanyRewardGold(world: Pick<WorldState, "minute">, id: FreeCompanyContractId): number {
  if (id === "harvest_drive") return seasonOf(world.minute) === "autumn" ? 60 : 48;
  return id === "dike_shoring" ? 52 : 56;
}

/**
 * The adult who would march: `preferredMemberId` first, then the other adults, skipping anyone in
 * `blockedMemberIds` (bound to another human seat), busy, or with under 2 energy.
 */
export function freeCompanyMember(
  actor: Dynasty,
  preferredMemberId: string,
  blockedMemberIds: readonly string[] = []
): string | null {
  const ok = (id: string) => {
    const mem = actor.members.find((x) => x.id === id);
    const pawn = actor.pawns.find((p) => p.memberId === id);
    return !!mem && mem.ageYears >= GUILD_ADULT_AGE && mem.energy >= FREE_COMPANY_ENERGY && !pawn?.activeTask && !blockedMemberIds.includes(id);
  };
  if (ok(preferredMemberId)) return preferredMemberId;
  return actor.members.map((x) => x.id).find(ok) ?? null;
}

export function canDispatchFreeCompany(world: WorldState, actor: Dynasty): boolean {
  return (
    isFreeHouse(world, actor.id) &&
    actor.civicRank >= FREE_COMPANY_MIN_CIVIC_RANK &&
    actor.lastFreeCompanySeason !== seasonIndexOf(world.minute)
  );
}

function contractEffect(world: WorldState, id: FreeCompanyContractId): WorldState {
  switch (id) {
    case "harvest_drive":
      return { ...world, market: { stocks: { ...world.market.stocks, grain: world.market.stocks.grain + 4 } } };
    case "dike_shoring": {
      const town = getTownProfile(world.townId);
      const waterPlots = new Set(town.graph.plots.filter((p) => p.district === town.waterCraftDistrict).map((p) => p.id));
      return {
        ...world,
        workshops: world.workshops.map((w) => (waterPlots.has(w.plotId) ? { ...w, wear: Math.max(0, w.wear - 8) } : w)),
      };
    }
    case "rebuild_brigade": {
      const worst = new Set(
        [...world.workshops]
          .sort((a, b) => b.wear - a.wear || (a.id < b.id ? -1 : 1))
          .slice(0, 2)
          .map((w) => w.id)
      );
      return { ...world, workshops: world.workshops.map((w) => (worst.has(w.id) ? { ...w, wear: Math.max(0, w.wear - 12) } : w)) };
    }
  }
}

/** One contract: energy, the season mark, service, renown, treasury pay (capped) and the visible town effect. */
export function dispatchFreeCompany(
  world: WorldState,
  actor: Dynasty,
  memberId: string,
  contractId: FreeCompanyContractId
): WorldState {
  if (!canDispatchFreeCompany(world, actor)) return world;
  const member = actor.members.find((x) => x.id === memberId);
  if (!member) return world;
  const contract = FREE_COMPANY_CONTRACTS[contractId];
  const pay = Math.min(world.townTreasuryGold, freeCompanyRewardGold(world, contractId));
  const renown = contract.renown + (actor.traditions.includes("civic_pillar") ? CIVIC_PILLAR_RENOWN : 0);
  const next: Dynasty = {
    ...actor,
    gold: actor.gold + pay,
    renown: actor.renown + renown,
    lastFreeCompanySeason: seasonIndexOf(world.minute),
    members: actor.members.map((x) => (x.id === memberId ? spendEnergy(x, FREE_COMPANY_ENERGY, world.minute) : x)),
  };
  const paid: WorldState = {
    ...world,
    townTreasuryGold: world.townTreasuryGold - pay,
    dynasties: world.dynasties.map((d) => (d.id === actor.id ? next : d)),
  };
  return grantServicePoints(contractEffect(paid, contractId), actor.id, contract.servicePoints);
}
