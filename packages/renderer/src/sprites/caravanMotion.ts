import type { CaravanView, Vec2 } from "@guildmark/core";

/** Larger moves in one frame are snaps (see `approach`), not rolling. */
const MAX_ROLL_STEP_PX = 220;

/** Carts abroad are off the map. */
export function roadCaravans<T extends Pick<CaravanView, "phase">>(caravans: readonly T[]): T[] {
  return caravans.filter((c) => c.phase !== "abroad");
}

/** Wheel rotation in radians for rolling from `from` to `to`. */
export function wheelTurn(from: Vec2, to: Vec2, radius: number): number {
  const step = Math.hypot(to.x - from.x, to.y - from.y);
  return step > MAX_ROLL_STEP_PX ? 0 : step / radius;
}
