import {
  applyPlayerCommand,
  createInitialWorld,
  PLAYER_DYNASTY_ID,
  stepWorld,
  stripHousePrefix,
  viewFor,
  type AnyCommand,
  type PlayerWorldView,
  type WorldState,
} from "@guildmark/core";
import type { StartGamePayload } from "./types";

/** Real milliseconds per tick; one tick advances `pace` game minutes. */
export const TICK_MS = 500;

/**
 * In-process standalone table. The raw `WorldState` (with its host secret) never
 * leaves this closure; callers only ever receive `viewFor` projections.
 */
export function createSimSession(
  publish: (view: PlayerWorldView) => void,
  isRunning: () => boolean,
  initial: WorldState = createInitialWorld()
) {
  let world = initial;
  let timer: ReturnType<typeof setInterval> | null = null;
  const view = () => viewFor(world, PLAYER_DYNASTY_ID);

  const commit = (next: WorldState): boolean => {
    if (next === world) return false;
    world = next;
    publish(view());
    return true;
  };

  const tick = () => {
    if (!isRunning() || world.pace === 0) return;
    try {
      commit(stepWorld(world, world.pace));
    } catch (error) {
      // One bad tick must never kill the table clock.
      console.error("standalone tick failed", error);
    }
  };

  const stop = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };

  return {
    view,
    /** The local player owns the table, so host commands are allowed. */
    apply: (command: AnyCommand) => commit(applyPlayerCommand(world, PLAYER_DYNASTY_ID, command, true)),
    startNewGame({ houseName, origin, houseSeatCount, townId, houseCount, seatsPerRivalHouse, victoryRule }: StartGamePayload) {
      const name = stripHousePrefix(houseName);
      const secret = globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
      world = createInitialWorld({
        secret,
        playerOrigin: origin,
        playerHouseSeatCount: houseSeatCount,
        ...(townId ? { townId } : {}),
        ...(houseCount ? { houseCount } : {}),
        ...(seatsPerRivalHouse ? { seatsPerRivalHouse } : {}),
        ...(victoryRule ? { victoryRule } : {}),
        ...(name ? { playerHouseName: name } : {}),
      });
      publish(view());
      stop();
      timer = setInterval(tick, TICK_MS);
    },
    stop,
  };
}
