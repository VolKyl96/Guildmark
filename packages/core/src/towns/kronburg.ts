import { m } from "../i18n/types";
import type { NavGraph, PlotSpot, Vec2 } from "../nav/types";

function yardTriad(cx: number, cy: number, dx = 28, dy = 18): readonly [Vec2, Vec2, Vec2] {
  return [
    { x: cx - dx, y: cy + dy },
    { x: cx, y: cy + dy + 6 },
    { x: cx + dx, y: cy + dy },
  ];
}

const KRONBURG_PLOTS: readonly PlotSpot[] = [
  // === Tier 1: Upper Kronburg (Stone Terrace) ===
  {
    id: "plot_magistrat",
    name: m("Магістрат Кронбурга", "Kronburg Magistrat"),
    kind: "civic",
    district: "upper_terrace",
    center: { x: 580, y: 185 },
    size: { w: 150, h: 110 },
    doorway: { x: 580, y: 270 },
    yardSlots: yardTriad(580, 215),
  },
  {
    id: "plot_cathedral",
    name: m("Собор Св. Зебальда", "St. Sebald Cathedral"),
    kind: "civic",
    district: "upper_terrace",
    center: { x: 320, y: 210 },
    size: { w: 160, h: 120 },
    doorway: { x: 420, y: 300 },
    yardSlots: yardTriad(320, 245),
  },
  {
    id: "plot_guildhall",
    name: m("Дім Цехів", "House of Guilds"),
    kind: "civic",
    district: "upper_terrace",
    center: { x: 850, y: 235 },
    size: { w: 135, h: 105 },
    doorway: { x: 760, y: 305 },
    yardSlots: yardTriad(850, 265),
  },
  {
    id: "ws_upper_weavery",
    name: m("Верхня Суконна Палата", "Upper Drapers' Weavery"),
    kind: "workshop",
    district: "upper_terrace",
    center: { x: 300, y: 420 },
    size: { w: 125, h: 96 },
    doorway: { x: 420, y: 410 },
    yardSlots: yardTriad(300, 445),
    defaultWorkshopType: "weavery",
  },
  {
    id: "manor_upper_west",
    name: m("Кам'яниця під Вежею", "Towergate Stone Manor"),
    kind: "manor",
    district: "upper_terrace",
    center: { x: 430, y: 505 },
    size: { w: 115, h: 86 },
    doorway: { x: 540, y: 450 },
    yardSlots: yardTriad(430, 525, 24, 14),
  },
  {
    id: "manor_upper_east",
    name: m("Садиба Ратманів", "Aldermen's Terrace Manor"),
    kind: "manor",
    district: "upper_terrace",
    center: { x: 885, y: 395 },
    size: { w: 115, h: 86 },
    doorway: { x: 760, y: 380 },
    yardSlots: yardTriad(885, 415, 24, 14),
  },

  // === Tier 2: Mill Valley (Craft Valley along the Brook) ===
  {
    id: "ws_mill_smithy",
    name: m("Водяна Кузня на Струмку", "Brookside Water-Smithy"),
    kind: "workshop",
    district: "mill_valley",
    center: { x: 690, y: 785 },
    size: { w: 135, h: 98 },
    doorway: { x: 740, y: 720 },
    yardSlots: yardTriad(690, 810),
    defaultWorkshopType: "smithy",
    hasWaterwheel: true,
  },
  {
    id: "ws_mill_bakery",
    name: m("Млинова Пекарня", "Millstream Bakery"),
    kind: "workshop",
    district: "mill_valley",
    center: { x: 985, y: 565 },
    size: { w: 130, h: 96 },
    doorway: { x: 995, y: 650 },
    yardSlots: yardTriad(985, 590),
    defaultWorkshopType: "bakery",
    hasWaterwheel: true,
  },
  {
    id: "ws_mill_brewery",
    name: m("Долинна Броварня", "Valley Malt Brewery"),
    kind: "workshop",
    district: "mill_valley",
    center: { x: 1355, y: 695 },
    size: { w: 135, h: 98 },
    doorway: { x: 1260, y: 715 },
    yardSlots: yardTriad(1355, 720),
    defaultWorkshopType: "brewery",
    hasWaterwheel: true,
  },
  {
    id: "manor_mill_house",
    name: m("Двір Млинарського Мосту", "Millbridge Courtyard House"),
    kind: "manor",
    district: "mill_valley",
    center: { x: 1165, y: 560 },
    size: { w: 118, h: 88 },
    doorway: { x: 1150, y: 650 },
    yardSlots: yardTriad(1165, 580, 24, 14),
  },

  // === Tier 3: Fairground Suburb & River Wharf ===
  {
    id: "manor_market_house",
    name: m("Купецький Двір біля Площі", "Fairground Merchant Manor"),
    kind: "manor",
    district: "market_suburb",
    center: { x: 1215, y: 1065 },
    size: { w: 118, h: 88 },
    doorway: { x: 1320, y: 1100 },
    yardSlots: yardTriad(1215, 1085, 24, 14),
  },
  {
    id: "ws_market_trading",
    name: m("Великий Торговий Дім", "Grand Trading House"),
    kind: "workshop",
    district: "market_suburb",
    center: { x: 1495, y: 1335 },
    size: { w: 150, h: 104 },
    doorway: { x: 1495, y: 1240 },
    yardSlots: yardTriad(1495, 1360),
    defaultWorkshopType: "trading_house",
  },
  {
    id: "plot_crossroads_inn",
    name: m("Заїзд «Золотий Віз»", "The Golden Wain Inn"),
    kind: "tavern",
    district: "market_suburb",
    center: { x: 1770, y: 1055 },
    size: { w: 140, h: 100 },
    doorway: { x: 1680, y: 1110 },
    yardSlots: yardTriad(1770, 1080),
  },
  {
    id: "plot_wharf_store",
    name: m("Портова Слобода та Склади", "Wharfside Quarter & Stores"),
    kind: "civic",
    district: "market_suburb",
    center: { x: 700, y: 1360 },
    size: { w: 150, h: 104 },
    doorway: { x: 780, y: 1320 },
    yardSlots: yardTriad(700, 1385),
  },

  // === Tier 4: Outskirts (Terraced Fields, Pastures, Mine) ===
  {
    id: "ws_south_farmstead",
    name: m("Золоті Лани Заріччя", "Brookfield Grain Farmstead"),
    kind: "workshop",
    district: "outskirts",
    center: { x: 370, y: 1245 },
    size: { w: 155, h: 110 },
    doorway: { x: 460, y: 1190 },
    yardSlots: yardTriad(370, 1270),
    defaultWorkshopType: "farmstead",
  },
  {
    id: "plot_east_pasture",
    name: m("Східні Пасовища та Борті", "Eastern Pastures & Apiary"),
    kind: "resource",
    district: "outskirts",
    center: { x: 2150, y: 785 },
    size: { w: 145, h: 102 },
    doorway: { x: 2060, y: 690 },
    yardSlots: yardTriad(2150, 810),
  },
  {
    id: "plot_ne_mine",
    name: m("Північна Рудна Штольня", "Northern Iron Adit"),
    kind: "resource",
    district: "outskirts",
    center: { x: 2090, y: 335 },
    size: { w: 145, h: 102 },
    doorway: { x: 2020, y: 470 },
    yardSlots: yardTriad(2090, 360),
  },
];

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
