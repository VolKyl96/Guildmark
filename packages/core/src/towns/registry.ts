import type { DistrictId, NavGraph, Vec2 } from "../nav/types";
import type { ApproachRouteId } from "../politics/syndicateIds";
import { KRONBURG_TOWN } from "./kronburg";
import { NEBELSTEG_TOWN } from "./nebelsteg";

export const TOWN_IDS = ["kronburg", "nebelsteg"] as const;
export type TownId = (typeof TOWN_IDS)[number];

export const MAX_WORLD_WIDTH = 2400;
export const MAX_WORLD_HEIGHT = 1600;

export interface TownProfile {
  readonly id: TownId;
  readonly graph: NavGraph;
  readonly districts: readonly [DistrictId, DistrictId, DistrictId, DistrictId];
  readonly waterCraftDistrict: DistrictId;
  readonly defaultPatrolDistrict: DistrictId;
  readonly caravanEdgePoint: Vec2;
  readonly smuggleDrop: Vec2;
  readonly auctionPavilionSpot: Vec2;
  readonly approachWaypoints: Readonly<Record<ApproachRouteId, Vec2>>;
  readonly watchBaseBeats: readonly [string, string, string];
  readonly captainBeats: Readonly<Partial<Record<DistrictId, string>>>;
  readonly districtWatchPosts: Readonly<Partial<Record<DistrictId, Vec2>>>;
}

const PROFILES: Readonly<Record<TownId, TownProfile>> = {
  kronburg: {
    id: "kronburg",
    graph: KRONBURG_TOWN,
    districts: ["upper_terrace", "mill_valley", "market_suburb", "outskirts"],
    waterCraftDistrict: "mill_valley",
    defaultPatrolDistrict: "market_suburb",
    caravanEdgePoint: { x: 2240, y: 1340 },
    smuggleDrop: { x: 2240, y: 1340 },
    auctionPavilionSpot: { x: 1500, y: 1150 },
    approachWaypoints: {
      wharf_alley: { x: 920, y: 1250 },
      mill_bridge: { x: 1120, y: 875 },
      shadow_climb: { x: 535, y: 565 },
    },
    watchBaseBeats: ["sp_sub_north_to_market", "sp_smithy_to_mill", "sp_stone_bridge"],
    captainBeats: {
      upper_terrace: "sp_west_climb",
      mill_valley: "sp_mill_to_ne",
      market_suburb: "sp_wharf_alley",
      outskirts: "sp_imperial_gate_road",
    },
    districtWatchPosts: {
      upper_terrace: { x: 580, y: 350 },
      mill_valley: { x: 1120, y: 715 },
      market_suburb: { x: 1060, y: 1180 },
      outskirts: { x: 1920, y: 1250 },
    },
  },
  nebelsteg: {
    id: "nebelsteg",
    graph: NEBELSTEG_TOWN,
    districts: ["island_citadel", "craft_spit", "harbor_wharves", "river_meadows"],
    waterCraftDistrict: "craft_spit",
    defaultPatrolDistrict: "harbor_wharves",
    caravanEdgePoint: { x: 2260, y: 1280 },
    smuggleDrop: { x: 2260, y: 1280 },
    auctionPavilionSpot: { x: 1310, y: 1135 },
    approachWaypoints: {
      wharf_alley: { x: 890, y: 1215 },
      mill_bridge: { x: 1260, y: 950 },
      shadow_climb: { x: 580, y: 945 },
    },
    watchBaseBeats: ["sp_sub_north_to_market", "sp_citadel_spit_bridge", "sp_stone_bridge"],
    captainBeats: {
      island_citadel: "sp_cit_west_quay",
      craft_spit: "sp_mill_to_ne",
      harbor_wharves: "sp_wharf_alley",
      river_meadows: "sp_mead_west_to_center",
    },
    districtWatchPosts: {
      island_citadel: { x: 585, y: 680 },
      craft_spit: { x: 1260, y: 680 },
      harbor_wharves: { x: 890, y: 1215 },
      river_meadows: { x: 1260, y: 260 },
    },
  },
};

export function isTownId(id: string): id is TownId {
  return id === "kronburg" || id === "nebelsteg";
}

export function getTownProfile(townId: TownId = "kronburg"): TownProfile {
  return Object.hasOwn(PROFILES, townId) ? PROFILES[townId] : PROFILES.kronburg;
}

export function getTownGraph(townId: TownId = "kronburg"): NavGraph {
  return getTownProfile(townId).graph;
}

export function districtsForTown(townId: TownId = "kronburg"): readonly DistrictId[] {
  return getTownProfile(townId).districts;
}
