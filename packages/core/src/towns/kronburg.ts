import { m } from "../i18n/types";
import type { NavGraph } from "../nav/types";
import { KRONBURG_PLOTS } from "./kronburgPlots";


export const KRONBURG_TOWN: NavGraph = {
  id: "kronburg",
  name: m("Кронбург-на-Струмку", "Kronburg-on-Brook"),
  width: 2400,
  height: 1600,
  nodes: [
    // Upper Terrace Plaza entries
    { id: "n_up_north", x: 580, y: 270, plazaId: "plaza_upper" },
    { id: "n_up_west", x: 420, y: 355, plazaId: "plaza_upper" },
    { id: "n_up_south", x: 540, y: 450, plazaId: "plaza_upper" },
    { id: "n_up_east", x: 760, y: 380, plazaId: "plaza_upper" },

    // Valley West (North of Brook)
    { id: "n_val_west", x: 550, y: 700 },
    { id: "n_val_smithy", x: 740, y: 720 },
    { id: "n_val_west_s", x: 560, y: 860 },

    // Mill Courtyard Plaza entries (North of Brook)
    { id: "n_mill_west", x: 960, y: 720, plazaId: "plaza_mill" },
    { id: "n_mill_nw", x: 995, y: 650, plazaId: "plaza_mill" },
    { id: "n_mill_ne", x: 1150, y: 650, plazaId: "plaza_mill" },
    { id: "n_mill_east", x: 1260, y: 715, plazaId: "plaza_mill" },
    { id: "n_mill_south", x: 1120, y: 790, plazaId: "plaza_mill" },

    // North-East Valley & Mine Road (North of Brook)
    { id: "n_ne_cross", x: 1560, y: 640 },
    { id: "n_mine_fork", x: 2020, y: 470 },

    // South of Brook — Suburb, Wharf & Fields
    { id: "n_sub_west", x: 560, y: 1060 },
    { id: "n_farm_gate", x: 460, y: 1190 },
    { id: "n_sub_north", x: 1120, y: 960 },
    { id: "n_sub_alley_top", x: 1060, y: 1180 },
    { id: "n_wharf_gate", x: 780, y: 1320 },

    // Fairground Market Plaza entries (South of Brook)
    { id: "n_mkt_west", x: 1320, y: 1120, plazaId: "plaza_market" },
    { id: "n_mkt_north", x: 1540, y: 1060, plazaId: "plaza_market" },
    { id: "n_mkt_east", x: 1680, y: 1160, plazaId: "plaza_market" },
    { id: "n_mkt_south", x: 1495, y: 1240, plazaId: "plaza_market" },

    // Imperial Highway & Eastern Pastures (South of Brook)
    { id: "n_imperial_east", x: 2240, y: 1340 },
    { id: "n_pasture_road", x: 2060, y: 690 },
  ],

  plazas: [
    {
      id: "plaza_upper",
      name: m("Ратушна Площа Верхнього Міста", "Upper Magistrat Plaza"),
      district: "upper_terrace",
      polygon: [
        { x: 420, y: 290 },
        { x: 580, y: 270 },
        { x: 760, y: 300 },
        { x: 760, y: 420 },
        { x: 540, y: 450 },
        { x: 420, y: 420 },
      ],
      entryNodeIds: ["n_up_north", "n_up_west", "n_up_south", "n_up_east"],
      surface: "paved",
    },
    {
      id: "plaza_mill",
      name: m("Млинарський Двір", "Millers' Courtyard"),
      district: "mill_valley",
      polygon: [
        { x: 960, y: 660 },
        { x: 995, y: 650 },
        { x: 1220, y: 650 },
        { x: 1260, y: 715 },
        { x: 1220, y: 790 },
        { x: 980, y: 790 },
        { x: 960, y: 755 },
      ],
      entryNodeIds: ["n_mill_west", "n_mill_nw", "n_mill_ne", "n_mill_east", "n_mill_south"],
      surface: "paved",
    },
    {
      id: "plaza_market",
      name: m("Ярмарковий Майдан", "Fairground Gate Plaza"),
      district: "market_suburb",
      polygon: [
        { x: 1320, y: 1080 },
        { x: 1540, y: 1060 },
        { x: 1680, y: 1100 },
        { x: 1680, y: 1210 },
        { x: 1495, y: 1240 },
        { x: 1320, y: 1210 },
      ],
      entryNodeIds: ["n_mkt_west", "n_mkt_north", "n_mkt_east", "n_mkt_south"],
      surface: "paved",
    },
  ],

  splines: [
    // Two steep stone stair/cobble climbs crossing cliff_scarp
    {
      id: "sp_west_climb",
      fromNodeId: "n_up_south",
      toNodeId: "n_val_west",
      controlPoints: [
        { x: 540, y: 450 },
        { x: 535, y: 565 },
        { x: 550, y: 700 },
      ],
      surface: "cobble_climb",
      widthPx: 26,
    },
    {
      id: "sp_east_climb",
      fromNodeId: "n_up_east",
      toNodeId: "n_mill_nw",
      controlPoints: [
        { x: 760, y: 380 },
        { x: 900, y: 495 },
        { x: 995, y: 650 },
      ],
      surface: "cobble_climb",
      widthPx: 28,
    },

    // Valley streets north of the brook
    {
      id: "sp_val_west_lane",
      fromNodeId: "n_val_west",
      toNodeId: "n_val_smithy",
      controlPoints: [
        { x: 550, y: 700 },
        { x: 645, y: 712 },
        { x: 740, y: 720 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_smithy_to_mill",
      fromNodeId: "n_val_smithy",
      toNodeId: "n_mill_west",
      controlPoints: [
        { x: 740, y: 720 },
        { x: 850, y: 722 },
        { x: 960, y: 720 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_val_bridge_approach",
      fromNodeId: "n_val_west",
      toNodeId: "n_val_west_s",
      controlPoints: [
        { x: 550, y: 700 },
        { x: 560, y: 860 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_mill_to_ne",
      fromNodeId: "n_mill_east",
      toNodeId: "n_ne_cross",
      controlPoints: [
        { x: 1260, y: 715 },
        { x: 1410, y: 670 },
        { x: 1560, y: 640 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_ne_to_mine",
      fromNodeId: "n_ne_cross",
      toNodeId: "n_mine_fork",
      controlPoints: [
        { x: 1560, y: 640 },
        { x: 1790, y: 555 },
        { x: 2020, y: 470 },
      ],
      surface: "trail",
      widthPx: 22,
    },

    // === 3 Bridges + 1 Shallow Ford across Kronburg Brook ===
    {
      id: "sp_stone_bridge",
      fromNodeId: "n_val_west_s",
      toNodeId: "n_sub_west",
      controlPoints: [
        { x: 560, y: 860 },
        { x: 560, y: 1060 },
      ],
      surface: "paved",
      widthPx: 28,
      isBridge: true,
    },
    {
      id: "sp_mill_bridge",
      fromNodeId: "n_mill_south",
      toNodeId: "n_sub_north",
      controlPoints: [
        { x: 1120, y: 790 },
        { x: 1120, y: 960 },
      ],
      surface: "paved",
      widthPx: 30,
      isBridge: true,
    },
    {
      id: "sp_imperial_bridge",
      fromNodeId: "n_ne_cross",
      toNodeId: "n_mkt_north",
      controlPoints: [
        { x: 1560, y: 640 },
        { x: 1552, y: 850 },
        { x: 1540, y: 1060 },
      ],
      surface: "paved",
      widthPx: 32,
      isBridge: true,
    },
    {
      id: "sp_east_ford",
      fromNodeId: "n_mine_fork",
      toNodeId: "n_pasture_road",
      controlPoints: [
        { x: 2020, y: 470 },
        { x: 2040, y: 580 },
        { x: 2060, y: 690 },
      ],
      surface: "ford",
      widthPx: 24,
    },

    // === South of Brook: Suburb, Market, Wharf & Imperial Highway ===
    {
      id: "sp_sub_west_to_farm",
      fromNodeId: "n_sub_west",
      toNodeId: "n_farm_gate",
      controlPoints: [
        { x: 560, y: 1060 },
        { x: 510, y: 1130 },
        { x: 460, y: 1190 },
      ],
      surface: "trail",
      widthPx: 22,
    },
    {
      id: "sp_sub_west_to_center",
      fromNodeId: "n_sub_west",
      toNodeId: "n_sub_north",
      controlPoints: [
        { x: 560, y: 1060 },
        { x: 840, y: 1015 },
        { x: 1120, y: 960 },
      ],
      surface: "lane",
      widthPx: 26,
    },
    {
      id: "sp_sub_north_to_market",
      fromNodeId: "n_sub_north",
      toNodeId: "n_mkt_west",
      controlPoints: [
        { x: 1120, y: 960 },
        { x: 1220, y: 1035 },
        { x: 1320, y: 1120 },
      ],
      surface: "paved",
      widthPx: 30,
    },
    {
      id: "sp_sub_to_alley",
      fromNodeId: "n_sub_north",
      toNodeId: "n_sub_alley_top",
      controlPoints: [
        { x: 1120, y: 960 },
        { x: 1090, y: 1070 },
        { x: 1060, y: 1180 },
      ],
      surface: "lane",
      widthPx: 22,
    },
    {
      id: "sp_alley_to_market",
      fromNodeId: "n_sub_alley_top",
      toNodeId: "n_mkt_west",
      controlPoints: [
        { x: 1060, y: 1180 },
        { x: 1190, y: 1150 },
        { x: 1320, y: 1120 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_wharf_alley",
      fromNodeId: "n_sub_alley_top",
      toNodeId: "n_wharf_gate",
      controlPoints: [
        { x: 1060, y: 1180 },
        { x: 920, y: 1250 },
        { x: 780, y: 1320 },
      ],
      surface: "lane",
      widthPx: 20,
    },
    {
      id: "sp_wharf_to_farm",
      fromNodeId: "n_wharf_gate",
      toNodeId: "n_farm_gate",
      controlPoints: [
        { x: 780, y: 1320 },
        { x: 620, y: 1265 },
        { x: 460, y: 1190 },
      ],
      surface: "trail",
      widthPx: 20,
    },
    {
      id: "sp_market_to_pasture",
      fromNodeId: "n_mkt_east",
      toNodeId: "n_pasture_road",
      controlPoints: [
        { x: 1680, y: 1160 },
        { x: 1890, y: 940 },
        { x: 2060, y: 690 },
      ],
      surface: "trail",
      widthPx: 22,
    },
    {
      id: "sp_imperial_gate_road",
      fromNodeId: "n_mkt_east",
      toNodeId: "n_imperial_east",
      controlPoints: [
        { x: 1680, y: 1160 },
        { x: 1960, y: 1255 },
        { x: 2240, y: 1340 },
      ],
      surface: "paved",
      widthPx: 34,
    },
  ],

  plots: KRONBURG_PLOTS,

  triggers: [
    {
      id: "trig_imperial_gate",
      type: "gate_toll",
      a: { x: 1920, y: 1180 },
      b: { x: 1840, y: 1320 },
      label: m("Імперська Митна Брама", "Imperial Toll Gate"),
    },
    {
      id: "trig_wharf_alley",
      type: "syndicate_alley",
      a: { x: 860, y: 1190 },
      b: { x: 960, y: 1320 },
      label: m("Провулок Синдикату", "Syndicate Wharf Alley"),
    },
  ],

  barriers: [
    {
      id: "cliff_scarp",
      kind: "cliff",
      polyline: [
        { x: 40, y: 580 },
        { x: 480, y: 570 },
        { x: 860, y: 550 },
        { x: 1080, y: 380 },
        { x: 1140, y: 40 },
      ],
      allowedSplineIds: ["sp_west_climb", "sp_east_climb"],
    },
    {
      id: "brook_main",
      kind: "brook",
      polyline: [
        { x: 2380, y: 440 },
        { x: 1920, y: 620 },
        { x: 1480, y: 780 },
        { x: 1040, y: 880 },
        { x: 560, y: 960 },
        { x: 20, y: 1080 },
      ],
      allowedSplineIds: [
        "sp_stone_bridge",
        "sp_mill_bridge",
        "sp_imperial_bridge",
        "sp_east_ford",
      ],
    },
  ],
};
