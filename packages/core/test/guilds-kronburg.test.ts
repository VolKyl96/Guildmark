import { describe, expect, it } from "vitest";
import {
  canDynastyOperateKind,
  createInitialWorld,
  GOOD_DEFS,
  GOOD_IDS,
  goodSeasonalPrice,
  GUILD_IDS,
  guildOfWorkshop,
  KRONBURG_TOWN,
  maxGuildRankForKind,
  ORIGIN_DEFS,
  ORIGIN_IDS,
  originWorth,
  PLAYER_DYNASTY_ID,
  SEASONS,
  totalWorldGold,
  validateTown,
  WORKSHOP_KINDS,
  WORKSHOP_RECIPES,
  type DynastyMember,
  DEFAULT_HEALTH_FIELDS,
} from "../src/index";

const member = (over: Partial<DynastyMember>): DynastyMember => ({
  id: "mem_x",
  name: "X",
  sex: "m",
  ageYears: 30,
  role: "master",
  traits: [],
  isHead: true,
  ...DEFAULT_HEALTH_FIELDS,
  guild: null,
  guildRank: 0,
  tradeXp: 0,
  ...over,
});

describe("guild charters", () => {
  it("partitions all 10 workshop kinds strictly across 3 guilds", () => {
    expect(WORKSHOP_KINDS).toHaveLength(10);
    const byGuild = Object.fromEntries(GUILD_IDS.map((g) => [g, WORKSHOP_KINDS.filter((k) => guildOfWorkshop(k) === g)]));
    expect(byGuild.yeomen).toEqual(expect.arrayContaining(["farmstead", "pasture", "mine", "bakery"]));
    expect(byGuild.craftsmen).toEqual(expect.arrayContaining(["smithy", "weavery", "brewery"]));
    expect(byGuild.merchants).toEqual(expect.arrayContaining(["trading_house", "tavern", "apothecary"]));
    expect(byGuild.yeomen.length + byGuild.craftsmen.length + byGuild.merchants.length).toBe(10);
  });

  it("only adult members of the matching guild unlock a kind", () => {
    const smith = { members: [member({ guild: "craftsmen", guildRank: 2 })] };
    expect(canDynastyOperateKind(smith, "smithy")).toBe(true);
    expect(maxGuildRankForKind(smith, "smithy")).toBe(2);
    expect(canDynastyOperateKind(smith, "farmstead")).toBe(false);
    expect(canDynastyOperateKind(smith, "apothecary")).toBe(false);
    expect(maxGuildRankForKind(smith, "bakery")).toBeNull();

    const childOnly = { members: [member({ guild: "yeomen", ageYears: 14 })] };
    expect(canDynastyOperateKind(childOnly, "bakery")).toBe(false);

    for (const origin of ["freeman", "noble"] as const) {
      const house = createInitialWorld({ playerOrigin: origin }).dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
      for (const kind of WORKSHOP_KINDS) expect(canDynastyOperateKind(house, kind)).toBe(false);
    }
  });
});

describe("origins", () => {
  it("all 5 origins are worth exactly the same", () => {
    expect(ORIGIN_IDS).toHaveLength(5);
    const worths = ORIGIN_IDS.map(originWorth);
    expect(new Set(worths).size).toBe(1);
    for (const id of ORIGIN_IDS) {
      expect(Number.isInteger(ORIGIN_DEFS[id].startingGold)).toBe(true);
      expect(ORIGIN_DEFS[id].startingGold).toBeGreaterThan(0);
    }
  });

  it("freeman starts with 0 workshops, its origin gold, and conserved world gold", () => {
    const base = createInitialWorld();
    const free = createInitialWorld({ playerOrigin: "freeman" });
    const player = free.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
    expect(free.workshops.filter((w) => w.ownerDynastyId === PLAYER_DYNASTY_ID)).toHaveLength(0);
    expect(player.gold).toBe(ORIGIN_DEFS.freeman.startingGold);
    expect(player.renown).toBe(ORIGIN_DEFS.freeman.startingRenown);
    expect(player.origin).toBe("freeman");
    expect(totalWorldGold(free)).toBe(totalWorldGold(base));
  });

  it("every origin yields zero cross-guild ownership and its declared workshop count", () => {
    const totals = new Set<number>();
    for (const origin of ORIGIN_IDS) {
      const w = createInitialWorld({ playerOrigin: origin });
      totals.add(totalWorldGold(w));
      for (const ws of w.workshops) {
        const owner = w.dynasties.find((d) => d.id === ws.ownerDynastyId)!;
        expect(canDynastyOperateKind(owner, ws.kind), `${origin}: ${owner.id} owns ${ws.kind}`).toBe(true);
        for (const mem of owner.members) {
          if (mem.assignedWorkshopId === undefined) continue;
          expect(w.workshops.find((x) => x.id === mem.assignedWorkshopId)?.ownerDynastyId).toBe(owner.id);
        }
      }
      const own = w.workshops.filter((x) => x.ownerDynastyId === PLAYER_DYNASTY_ID);
      expect(own).toHaveLength(ORIGIN_DEFS[origin].startingWorkshopCount);
      expect(new Set(w.workshops.map((x) => x.id)).size).toBe(w.workshops.length);
    }
    expect(totals.size).toBe(1);

    const yeomen = createInitialWorld();
    const ids = yeomen.workshops.filter((x) => x.ownerDynastyId === PLAYER_DYNASTY_ID).map((x) => x.id);
    expect(ids.sort()).toEqual(["wk_mill_bakery", "wk_south_farmstead"]);
    expect(yeomen.workshops.map((x) => x.id)).toEqual(
      expect.arrayContaining(["wk_crossroads_inn", "wk_upper_apothecary", "wk_market_trading"])
    );
  });
});

describe("goods & recipes", () => {
  it("defines 10 goods with positive seasonal prices", () => {
    expect(GOOD_IDS).toHaveLength(10);
    for (const id of GOOD_IDS) {
      expect(GOOD_DEFS[id].id).toBe(id);
      for (const s of SEASONS) expect(goodSeasonalPrice(id, s)).toBeGreaterThanOrEqual(1);
    }
  });

  it("recipes bind the guilds together", () => {
    const producers = (good: string) =>
      WORKSHOP_KINDS.filter((k) => WORKSHOP_RECIPES[k].outputGood === good || WORKSHOP_RECIPES[k].secondaryGood === good);
    for (const k of WORKSHOP_KINDS.filter((x) => guildOfWorkshop(x) === "craftsmen")) {
      const input = WORKSHOP_RECIPES[k].inputGood!;
      expect(producers(input).every((p) => guildOfWorkshop(p) === "yeomen"), `${k} eats ${input}`).toBe(true);
    }
    expect(WORKSHOP_RECIPES.apothecary.inputGood).toBe("herbs");
    expect(WORKSHOP_RECIPES.tavern.inputGood).toBe("bread");
    expect(WORKSHOP_RECIPES.tavern.secondaryInputGood).toBe("ale");
    for (const k of ["farmstead", "pasture", "mine"] as const) expect(WORKSHOP_RECIPES[k].inputGood).toBeNull();
  });
});

describe("kronburg map", () => {
  it("validates with 4 yard anchors, an apothecary, and 3 vacant craft plots", () => {
    const report = validateTown(KRONBURG_TOWN);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    for (const p of KRONBURG_TOWN.plots) expect(p.yardSlots).toHaveLength(4);
    expect(KRONBURG_TOWN.plots.find((p) => p.id === "ws_upper_apothecary")?.defaultWorkshopType).toBe("apothecary");
    for (const id of ["ws_vacant_upper", "ws_vacant_valley", "ws_vacant_suburb"]) {
      expect(KRONBURG_TOWN.plots.find((p) => p.id === id)?.kind).toBe("workshop");
    }
  });
});
