import {
  applyPlayerCommand,
  createInitialWorld,
  PLAYER_DYNASTY_ID,
  type WorldState,
  type Workshop,
} from "@guildmark/core";
import { createAppStore, type AppStore } from "../store/store";

export const FIXTURE_YARD_ID = "wk_mill_bakery";

function patchYard(world: WorldState, patch: Partial<Workshop>): WorldState {
  return {
    ...world,
    workshops: world.workshops.map((w) => (w.id === FIXTURE_YARD_ID ? { ...w, ...patch } : w)),
  };
}

export interface GalleryStores {
  /** Separate, so dock clicks never close an inspector stand. */
  readonly hud: AppStore;
  readonly working: AppStore;
  readonly starved: AppStore;
  readonly pacts: AppStore;
}

/** Isolated standalone stores; their clocks never start, and none touch the live table. */
export function createGalleryStores(base: WorldState = createInitialWorld()): GalleryStores {
  const make = (world: WorldState) => createAppStore({ world, bridge: null });

  const working = make(patchYard(base, { slots: ["slot:bakery:stone_oven", null, null, null], visualState: "working" }));
  working.openWorkshop(FIXTURE_YARD_ID);

  const starved = make(patchYard(base, { rawStock: 0, finishedStock: 0, visualState: "starved_input" }));
  starved.openWorkshop(FIXTURE_YARD_ID);

  // One charter stays intact between rivals; the player's own is shown broken.
  const pacts = make(applyPlayerCommand(base, PLAYER_DYNASTY_ID, { type: "breakPact", pactId: "pact_iron_supply" }));
  pacts.openBook("pacts");

  return { hud: make(base), working, starved, pacts };
}
