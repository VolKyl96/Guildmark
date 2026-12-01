import {
  addCondition,
  applyPlayerCommand,
  createInitialWorld,
  PLAYER_DYNASTY_ID,
  stepWorld,
  type WorldState,
  type Workshop,
} from "@guildmark/core";
import { createAppStore, type AppStore } from "../store/store";

export const FIXTURE_YARD_ID = "wk_mill_bakery";

function patchYard(world: WorldState, patch: Partial<Workshop>, id = FIXTURE_YARD_ID): WorldState {
  return {
    ...world,
    workshops: world.workshops.map((w) => (w.id === id ? { ...w, ...patch } : w)),
  };
}

export interface GalleryStores {
  /** Separate, so dock clicks never close an inspector stand. */
  readonly hud: AppStore;
  readonly vote: AppStore;
  readonly homestead: AppStore;
  readonly landmark: AppStore;
  readonly founding: AppStore;
  readonly working: AppStore;
  readonly starved: AppStore;
  readonly master: AppStore;
  readonly rival: AppStore;
  readonly seasons: AppStore;
  readonly caravans: AppStore;
  readonly pacts: AppStore;
}

/** Isolated standalone stores; their clocks never start, and none touch the live table. */
export function createGalleryStores(base: WorldState = createInitialWorld()): GalleryStores {
  const make = (world: WorldState) => createAppStore({ world, bridge: null });

  const coopBase = createInitialWorld({ playerHouseSeatCount: 2 });
  const richCoop: WorldState = {
    ...coopBase,
    dynasties: coopBase.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 400,
            members: d.members.map((m, i) => (i === 0 ? addCondition(m, "cherished", coopBase.minute, 1440) : m)),
          }
        : d
    ),
  };
  const vote = make(applyPlayerCommand(richCoop, PLAYER_DYNASTY_ID, { type: "upgradeHome" }));

  const homeWorld: WorldState = {
    ...base,
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 360,
            homestead: { level: 2, rooms: [{ id: "kitchen", tier: 1 }], homeCondition: 78, winterCellarStocked: false, yardUpgrades: [], leasedPlotIds: [] },
          }
        : d
    ),
  };
  const homestead = make(homeWorld);
  homestead.selectPlot("manor_mill_house");

  const landmark = make(createInitialWorld({ playerOrigin: "freeman" }));
  landmark.selectPlot("plot_guildhall");

  const founding = make(createInitialWorld({ playerOrigin: "freeman" }));
  founding.selectPlot("ws_vacant_upper");

  const working = make(patchYard(base, { slots: ["slot:bakery:stone_oven", null, null, null], visualState: "working" }));
  working.openWorkshop(FIXTURE_YARD_ID);

  const starved = make(patchYard(base, { rawStock: 0, finishedStock: 0, visualState: "starved_input" }));
  starved.openWorkshop(FIXTURE_YARD_ID);

  const masterWorld: WorldState = {
    ...patchYard(base, { slots: ["slot:bakery:stone_oven", null, null, "slot:bakery:mill_wheel"] }),
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 300,
            guildmarkRank: 3,
            guildmarkHonor: 64,
            members: d.members.map((m) => (m.isHead ? { ...m, guildRank: 2 } : m)),
          }
        : d
    ),
  };
  const master = make(masterWorld);
  master.openWorkshop(FIXTURE_YARD_ID);

  const rival = make(createInitialWorld({ playerOrigin: "freeman" }));
  rival.openWorkshop("wk_mill_smithy");

  // Give the player a merchant charter + trading house so orders & caravans are live in the gallery.
  const merch0 = createInitialWorld({ playerOrigin: "merchants" });
  const merchReady: WorldState = {
    ...merch0,
    dynasties: merch0.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID ? { ...d, gold: 600, guildmarkRank: 2 } : d
    ),
    workshops: merch0.workshops.map((w) =>
      w.id === "wk_market_trading" ? { ...w, ownerDynastyId: PLAYER_DYNASTY_ID } : w
    ),
  };
  const ordered = applyPlayerCommand(merchReady, PLAYER_DYNASTY_ID, {
    type: "setSeasonalOrder",
    goodId: "grain",
    buySeason: "autumn",
    sellSeason: "spring",
    targetUnits: 6,
  });
  const seasons = make(ordered);
  seasons.openBook("seasons");

  const dispatched = stepWorld(
    applyPlayerCommand(ordered, PLAYER_DYNASTY_ID, {
      type: "dispatchCaravan",
      tradingHouseId: "wk_market_trading",
      cityId: "sonnvik",
      cargoGood: "ale",
      units: 5,
      armedGuard: true,
    }),
    2
  );
  const caravans = make(dispatched);
  caravans.openBook("caravans");

  // One charter stays intact between rivals; the player's own is shown broken.
  const pacts = make(applyPlayerCommand(base, PLAYER_DYNASTY_ID, { type: "breakPact", pactId: "pact_iron_supply" }));
  pacts.openBook("pacts");

  return {
    hud: make(base),
    vote,
    homestead,
    landmark,
    founding,
    working,
    starved,
    master,
    rival,
    seasons,
    caravans,
    pacts,
  };
}
