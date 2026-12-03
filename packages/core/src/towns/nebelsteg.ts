import { m } from "../i18n/types";
import type { NavGraph } from "../nav/types";
import { NEBELSTEG_PLOTS } from "./nebelstegPlots";

export const NEBELSTEG_TOWN: NavGraph = {
  id: "nebelsteg",
  name: m("Небельштег", "Nebelsteg"),
  width: 2400,
  height: 1600,
  nodes: [
    // District 4 (North Bank): River Meadows & Peat Bogs
    { id: "n_mead_west", x: 560, y: 260 },
    { id: "n_mead_bridge_w", x: 560, y: 355 },
    { id: "n_mead_center", x: 1260, y: 260 },
    { id: "n_mead_bridge_c", x: 1260, y: 355 },
    { id: "n_mead_east", x: 1940, y: 260 },
    { id: "n_mead_ford", x: 1940, y: 350 },

    // District 1 (West Island): Merchant Island & Quayside Magistrat
    { id: "n_cit_bridge_n", x: 560, y: 490 },
    { id: "n_cit_north", x: 585, y: 610, plazaId: "plaza_upper" },
    { id: "n_cit_west", x: 470, y: 680, plazaId: "plaza_upper" },
    { id: "n_cit_south", x: 580, y: 750, plazaId: "plaza_upper" },
    { id: "n_cit_east", x: 740, y: 680, plazaId: "plaza_upper" },
    { id: "n_cit_quay_n", x: 315, y: 615 },
    { id: "n_cit_quay_w", x: 315, y: 680 },
    { id: "n_cit_quay_s", x: 315, y: 745 },
    { id: "n_cit_bridge_e", x: 830, y: 680 },
    { id: "n_cit_bridge_s", x: 580, y: 880 },

    // District 2 (Middle Island + East Holm): Craft Spit
    { id: "n_spit_bridge_n", x: 1260, y: 490 },
    { id: "n_spit_bridge_w", x: 990, y: 680 },
    { id: "n_spit_north", x: 1260, y: 615, plazaId: "plaza_mill" },
    { id: "n_spit_west", x: 1120, y: 680, plazaId: "plaza_mill" },
    { id: "n_spit_south", x: 1260, y: 750, plazaId: "plaza_mill" },
    { id: "n_spit_east", x: 1400, y: 685, plazaId: "plaza_mill" },
    { id: "n_spit_bridge_e", x: 1530, y: 685 },
    { id: "n_spit_bridge_s", x: 1260, y: 880 },

    // East Holm (3rd Island)
    { id: "n_holm_west", x: 1695, y: 685 },
    { id: "n_holm_hub", x: 1880, y: 685 },
    { id: "n_holm_north", x: 1940, y: 490 },
    { id: "n_holm_pier", x: 1970, y: 685 },
    { id: "n_holm_south", x: 1880, y: 880 },

    // District 3 (South Shore): Misty Ford Wharves
    { id: "n_har_bridge_w", x: 580, y: 1020 },
    { id: "n_har_quay_w", x: 740, y: 1155 },
    { id: "n_har_wharf", x: 580, y: 1240 },
    { id: "n_har_north", x: 1260, y: 1060, plazaId: "plaza_market" },
    { id: "n_har_west", x: 1140, y: 1135, plazaId: "plaza_market" },
    { id: "n_har_east", x: 1480, y: 1135, plazaId: "plaza_market" },
    { id: "n_har_south", x: 1310, y: 1210, plazaId: "plaza_market" },
    { id: "n_har_bridge_e", x: 1880, y: 1030 },
    { id: "n_har_toll_fork", x: 1880, y: 1155 },
    { id: "n_imperial_east", x: 2260, y: 1280 },
  ],

  plazas: [
    {
      id: "plaza_upper",
      name: m("Ратушна Набережна", "Quayside Magistrat Plaza"),
      district: "island_citadel",
      polygon: [
        { x: 470, y: 610 },
        { x: 740, y: 610 },
        { x: 740, y: 750 },
        { x: 470, y: 750 },
      ],
      entryNodeIds: ["n_cit_north", "n_cit_west", "n_cit_south", "n_cit_east"],
      surface: "paved",
    },
    {
      id: "plaza_mill",
      name: m("Двір Водяних Коліс", "Waterwheel Spit Courtyard"),
      district: "craft_spit",
      polygon: [
        { x: 1120, y: 615 },
        { x: 1400, y: 615 },
        { x: 1400, y: 750 },
        { x: 1120, y: 750 },
      ],
      entryNodeIds: ["n_spit_north", "n_spit_west", "n_spit_south", "n_spit_east"],
      surface: "paved",
    },
    {
      id: "plaza_market",
      name: m("Торжище Туманних Причалів", "Misty Wharves Market Plaza"),
      district: "harbor_wharves",
      polygon: [
        { x: 1140, y: 1060 },
        { x: 1480, y: 1060 },
        { x: 1480, y: 1210 },
        { x: 1140, y: 1210 },
      ],
      entryNodeIds: ["n_har_north", "n_har_west", "n_har_east", "n_har_south"],
      surface: "paved",
    },
  ],

  splines: [
    // === North Bank: Flood-Dike Causeway & Bridge Approaches ===
    {
      id: "sp_mead_west_to_center",
      fromNodeId: "n_mead_west",
      toNodeId: "n_mead_center",
      controlPoints: [
        { x: 560, y: 260 },
        { x: 910, y: 260 },
        { x: 1260, y: 260 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_mead_center_to_east",
      fromNodeId: "n_mead_center",
      toNodeId: "n_mead_east",
      controlPoints: [
        { x: 1260, y: 260 },
        { x: 1600, y: 260 },
        { x: 1940, y: 260 },
      ],
      surface: "trail",
      widthPx: 22,
    },
    {
      id: "sp_mead_w_approach",
      fromNodeId: "n_mead_west",
      toNodeId: "n_mead_bridge_w",
      controlPoints: [
        { x: 560, y: 260 },
        { x: 560, y: 355 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_mead_c_approach",
      fromNodeId: "n_mead_center",
      toNodeId: "n_mead_bridge_c",
      controlPoints: [
        { x: 1260, y: 260 },
        { x: 1260, y: 355 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_mead_ford_approach",
      fromNodeId: "n_mead_east",
      toNodeId: "n_mead_ford",
      controlPoints: [
        { x: 1940, y: 260 },
        { x: 1940, y: 350 },
      ],
      surface: "trail",
      widthPx: 22,
    },

    // === Crossings of North Mist Arm (river_north) ===
    {
      id: "sp_north_meadow_bridge",
      fromNodeId: "n_mead_bridge_w",
      toNodeId: "n_cit_bridge_n",
      controlPoints: [
        { x: 560, y: 355 },
        { x: 560, y: 490 },
      ],
      surface: "paved",
      widthPx: 28,
      isBridge: true,
    },
    {
      id: "sp_north_bog_bridge",
      fromNodeId: "n_mead_bridge_c",
      toNodeId: "n_spit_bridge_n",
      controlPoints: [
        { x: 1260, y: 355 },
        { x: 1260, y: 490 },
      ],
      surface: "paved",
      widthPx: 28,
      isBridge: true,
    },
    {
      id: "sp_east_ford",
      fromNodeId: "n_mead_ford",
      toNodeId: "n_holm_north",
      controlPoints: [
        { x: 1940, y: 350 },
        { x: 1940, y: 420 },
        { x: 1940, y: 490 },
      ],
      surface: "ford",
      widthPx: 24,
    },

    // === Island 1: Merchant Citadel Streets ===
    {
      id: "sp_cit_north_lane",
      fromNodeId: "n_cit_bridge_n",
      toNodeId: "n_cit_north",
      controlPoints: [
        { x: 560, y: 490 },
        { x: 572, y: 550 },
        { x: 585, y: 610 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_cit_west_quay",
      fromNodeId: "n_cit_west",
      toNodeId: "n_cit_quay_w",
      controlPoints: [
        { x: 470, y: 680 },
        { x: 315, y: 680 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_cit_quay_north",
      fromNodeId: "n_cit_quay_w",
      toNodeId: "n_cit_quay_n",
      controlPoints: [
        { x: 315, y: 680 },
        { x: 315, y: 615 },
      ],
      surface: "paved",
      widthPx: 22,
    },
    {
      id: "sp_cit_quay_south",
      fromNodeId: "n_cit_quay_w",
      toNodeId: "n_cit_quay_s",
      controlPoints: [
        { x: 315, y: 680 },
        { x: 315, y: 745 },
      ],
      surface: "paved",
      widthPx: 22,
    },
    {
      id: "sp_cit_east_approach",
      fromNodeId: "n_cit_east",
      toNodeId: "n_cit_bridge_e",
      controlPoints: [
        { x: 740, y: 680 },
        { x: 830, y: 680 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_cit_south_approach",
      fromNodeId: "n_cit_south",
      toNodeId: "n_cit_bridge_s",
      controlPoints: [
        { x: 580, y: 750 },
        { x: 580, y: 880 },
      ],
      surface: "paved",
      widthPx: 28,
    },

    // === Cross-Island Bridges (chan_west & chan_east) ===
    {
      id: "sp_citadel_spit_bridge",
      fromNodeId: "n_cit_bridge_e",
      toNodeId: "n_spit_bridge_w",
      controlPoints: [
        { x: 830, y: 680 },
        { x: 990, y: 680 },
      ],
      surface: "paved",
      widthPx: 30,
      isBridge: true,
    },
    {
      id: "sp_spit_holm_bridge",
      fromNodeId: "n_spit_bridge_e",
      toNodeId: "n_holm_west",
      controlPoints: [
        { x: 1530, y: 685 },
        { x: 1695, y: 685 },
      ],
      surface: "paved",
      widthPx: 28,
      isBridge: true,
    },

    // === Island 2 & Island 3: Craft Spit & Eastern Holm Streets ===
    {
      id: "sp_spit_north_lane",
      fromNodeId: "n_spit_bridge_n",
      toNodeId: "n_spit_north",
      controlPoints: [
        { x: 1260, y: 490 },
        { x: 1260, y: 615 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_smithy_to_mill",
      fromNodeId: "n_spit_bridge_w",
      toNodeId: "n_spit_west",
      controlPoints: [
        { x: 990, y: 680 },
        { x: 1055, y: 680 },
        { x: 1120, y: 680 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_mill_to_ne",
      fromNodeId: "n_spit_east",
      toNodeId: "n_spit_bridge_e",
      controlPoints: [
        { x: 1400, y: 685 },
        { x: 1465, y: 685 },
        { x: 1530, y: 685 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_spit_south_approach",
      fromNodeId: "n_spit_south",
      toNodeId: "n_spit_bridge_s",
      controlPoints: [
        { x: 1260, y: 750 },
        { x: 1260, y: 880 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_holm_main",
      fromNodeId: "n_holm_west",
      toNodeId: "n_holm_hub",
      controlPoints: [
        { x: 1695, y: 685 },
        { x: 1880, y: 685 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_holm_north_lane",
      fromNodeId: "n_holm_hub",
      toNodeId: "n_holm_north",
      controlPoints: [
        { x: 1880, y: 685 },
        { x: 1880, y: 600 },
        { x: 1940, y: 490 },
      ],
      surface: "lane",
      widthPx: 24,
    },
    {
      id: "sp_holm_pier_lane",
      fromNodeId: "n_holm_hub",
      toNodeId: "n_holm_pier",
      controlPoints: [
        { x: 1880, y: 685 },
        { x: 1970, y: 685 },
      ],
      surface: "lane",
      widthPx: 22,
    },
    {
      id: "sp_holm_south_approach",
      fromNodeId: "n_holm_hub",
      toNodeId: "n_holm_south",
      controlPoints: [
        { x: 1880, y: 685 },
        { x: 1880, y: 880 },
      ],
      surface: "paved",
      widthPx: 26,
    },

    // === Crossings of Main Harbor Channel (brook_main) ===
    {
      id: "sp_stone_bridge",
      fromNodeId: "n_cit_bridge_s",
      toNodeId: "n_har_bridge_w",
      controlPoints: [
        { x: 580, y: 880 },
        { x: 580, y: 1020 },
      ],
      surface: "paved",
      widthPx: 30,
      isBridge: true,
    },
    {
      id: "sp_mill_bridge",
      fromNodeId: "n_spit_bridge_s",
      toNodeId: "n_har_north",
      controlPoints: [
        { x: 1260, y: 880 },
        { x: 1260, y: 1060 },
      ],
      surface: "paved",
      widthPx: 30,
      isBridge: true,
    },
    {
      id: "sp_imperial_bridge",
      fromNodeId: "n_holm_south",
      toNodeId: "n_har_bridge_e",
      controlPoints: [
        { x: 1880, y: 880 },
        { x: 1880, y: 1030 },
      ],
      surface: "paved",
      widthPx: 32,
      isBridge: true,
    },

    // === South Shore: Misty Ford Wharves & Customs Highway ===
    {
      id: "sp_har_west_quay",
      fromNodeId: "n_har_bridge_w",
      toNodeId: "n_har_quay_w",
      controlPoints: [
        { x: 580, y: 1020 },
        { x: 660, y: 1090 },
        { x: 740, y: 1155 },
      ],
      surface: "paved",
      widthPx: 26,
    },
    {
      id: "sp_sub_north_to_market",
      fromNodeId: "n_har_quay_w",
      toNodeId: "n_har_west",
      controlPoints: [
        { x: 740, y: 1155 },
        { x: 940, y: 1145 },
        { x: 1140, y: 1135 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_har_quay_to_wharf",
      fromNodeId: "n_har_quay_w",
      toNodeId: "n_har_wharf",
      controlPoints: [
        { x: 740, y: 1155 },
        { x: 580, y: 1240 },
      ],
      surface: "lane",
      widthPx: 22,
    },
    {
      id: "sp_wharf_alley",
      fromNodeId: "n_har_wharf",
      toNodeId: "n_har_west",
      controlPoints: [
        { x: 580, y: 1240 },
        { x: 890, y: 1215 },
        { x: 1140, y: 1135 },
      ],
      surface: "lane",
      widthPx: 22,
    },
    {
      id: "sp_har_east_link",
      fromNodeId: "n_har_bridge_e",
      toNodeId: "n_har_toll_fork",
      controlPoints: [
        { x: 1880, y: 1030 },
        { x: 1880, y: 1155 },
      ],
      surface: "paved",
      widthPx: 28,
    },
    {
      id: "sp_market_to_toll_fork",
      fromNodeId: "n_har_east",
      toNodeId: "n_har_toll_fork",
      controlPoints: [
        { x: 1480, y: 1135 },
        { x: 1680, y: 1145 },
        { x: 1880, y: 1155 },
      ],
      surface: "paved",
      widthPx: 30,
    },
    {
      id: "sp_imperial_gate_road",
      fromNodeId: "n_har_toll_fork",
      toNodeId: "n_imperial_east",
      controlPoints: [
        { x: 1880, y: 1155 },
        { x: 2070, y: 1220 },
        { x: 2260, y: 1280 },
      ],
      surface: "paved",
      widthPx: 34,
    },
  ],

  plots: NEBELSTEG_PLOTS,

  triggers: [
    {
      id: "trig_imperial_gate",
      type: "gate_toll",
      a: { x: 2080, y: 1150 },
      b: { x: 2010, y: 1295 },
      label: m("Митна Переправа Небельштега", "Nebelsteg Customs Crossing"),
    },
    {
      id: "trig_wharf_alley",
      type: "syndicate_alley",
      a: { x: 790, y: 1165 },
      b: { x: 790, y: 1275 },
      label: m("Туманний Провулок Синдикату", "Syndicate Fog Alley"),
    },
  ],

  barriers: [
    {
      id: "river_north",
      kind: "brook",
      polyline: [
        { x: 20, y: 420 },
        { x: 560, y: 415 },
        { x: 910, y: 420 },
        { x: 1260, y: 420 },
        { x: 1610, y: 425 },
        { x: 1940, y: 415 },
        { x: 2380, y: 430 },
      ],
      allowedSplineIds: ["sp_north_meadow_bridge", "sp_north_bog_bridge", "sp_east_ford"],
    },
    {
      id: "brook_main",
      kind: "brook",
      polyline: [
        { x: 20, y: 955 },
        { x: 580, y: 945 },
        { x: 910, y: 950 },
        { x: 1260, y: 950 },
        { x: 1610, y: 955 },
        { x: 1880, y: 945 },
        { x: 2380, y: 960 },
      ],
      allowedSplineIds: ["sp_stone_bridge", "sp_mill_bridge", "sp_imperial_bridge"],
    },
    {
      id: "chan_west",
      kind: "brook",
      polyline: [
        { x: 910, y: 420 },
        { x: 905, y: 680 },
        { x: 910, y: 950 },
      ],
      allowedSplineIds: ["sp_citadel_spit_bridge"],
    },
    {
      id: "chan_east",
      kind: "brook",
      polyline: [
        { x: 1610, y: 425 },
        { x: 1615, y: 685 },
        { x: 1610, y: 955 },
      ],
      allowedSplineIds: ["sp_spit_holm_bridge"],
    },
  ],
};
