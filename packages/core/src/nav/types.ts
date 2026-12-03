import type { Msg } from "../i18n/types";

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type SurfaceClass = "paved" | "cobble_climb" | "lane" | "trail" | "ford";

export const SURFACE_SPEED_FACTORS: Record<SurfaceClass, number> = {
  paved: 1.0,
  cobble_climb: 0.78,
  lane: 0.85,
  trail: 0.65,
  ford: 0.4,
};

export type DistrictId =
  | "upper_terrace"
  | "mill_valley"
  | "market_suburb"
  | "outskirts"
  | "island_citadel"
  | "craft_spit"
  | "harbor_wharves"
  | "river_meadows";

export interface NavNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly plazaId?: string;
}

export interface WaySpline {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  /** Control points starting at fromNode and ending at toNode. */
  readonly controlPoints: readonly Vec2[];
  readonly surface: SurfaceClass;
  readonly widthPx: number;
  readonly isBridge?: boolean;
}

export interface PlazaZone {
  readonly id: string;
  readonly name: Msg;
  readonly district: DistrictId;
  readonly polygon: readonly Vec2[];
  readonly entryNodeIds: readonly string[];
  readonly surface: SurfaceClass;
}

export type WorkshopKind =
  | "bakery"
  | "smithy"
  | "brewery"
  | "weavery"
  | "trading_house"
  | "farmstead"
  | "pasture"
  | "mine"
  | "tavern"
  | "apothecary";

export type PlotKind = "civic" | "manor" | "workshop" | "tavern" | "resource";

export interface PlotSpot {
  readonly id: string;
  readonly name: Msg;
  readonly kind: PlotKind;
  readonly district: DistrictId;
  readonly center: Vec2;
  readonly size: { readonly w: number; readonly h: number };
  readonly doorway: Vec2;
  readonly yardSlots: readonly [Vec2, Vec2, Vec2, Vec2];
  readonly defaultWorkshopType?: WorkshopKind;
  readonly hasWaterwheel?: boolean;
}

export type TriggerGateType = "gate_toll" | "syndicate_alley";

export interface TriggerGate {
  readonly id: string;
  readonly type: TriggerGateType;
  readonly a: Vec2;
  readonly b: Vec2;
  readonly label: Msg;
}

export interface ForbiddenBarrier {
  readonly id: string;
  readonly kind: "cliff" | "brook";
  readonly polyline: readonly Vec2[];
  readonly allowedSplineIds: readonly string[];
}

export interface NavGraph {
  readonly id: string;
  readonly name: Msg;
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly NavNode[];
  readonly splines: readonly WaySpline[];
  readonly plazas: readonly PlazaZone[];
  readonly plots: readonly PlotSpot[];
  readonly triggers: readonly TriggerGate[];
  readonly barriers: readonly ForbiddenBarrier[];
}

export interface RouteSegment {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly lengthPx: number;
  readonly surface: SurfaceClass;
  readonly speedFactor: number;
  readonly splineId?: string;
}

export interface WalkRoute {
  readonly origin: Vec2;
  readonly snappedOrigin: Vec2;
  readonly requestedTarget: Vec2;
  readonly snappedTarget: Vec2;
  readonly points: readonly Vec2[];
  readonly segments: readonly RouteSegment[];
  readonly totalLengthPx: number;
  readonly estimatedMinutes: number;
  readonly crossedTriggers: readonly string[];
}

export interface TravelState {
  readonly route: WalkRoute;
  readonly segIndex: number;
  readonly segOffsetPx: number;
  readonly position: Vec2;
  readonly currentSurface: SurfaceClass;
  readonly done: boolean;
  readonly passedTriggers: readonly string[];
}
