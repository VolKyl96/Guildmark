import { advanceTravel, type TravelState, type Vec2 } from "@guildmark/core";

const SMOOTHING_RATE = 14;
const TELEPORT_DISTANCE_PX = 220;

/** Where a pawn should be `leadMinutes` after the latest snapshot; follows route corners. */
export function pawnTarget(position: Vec2, travel: TravelState | null, leadMinutes: number): Vec2 {
  if (!travel || travel.done || leadMinutes <= 0) return position;
  return advanceTravel(travel, leadMinutes).position;
}

/** Frame-rate independent exponential approach; snaps on large jumps. */
export function approach(current: Vec2, target: Vec2, dtSeconds: number): Vec2 {
  if (Math.hypot(target.x - current.x, target.y - current.y) > TELEPORT_DISTANCE_PX) return target;
  const k = 1 - Math.exp(-SMOOTHING_RATE * dtSeconds);
  return { x: current.x + (target.x - current.x) * k, y: current.y + (target.y - current.y) * k };
}
