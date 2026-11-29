import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";

export type SlotIndex = 0 | 1 | 2;

export interface YardSlotOption {
  readonly id: string;
  readonly workshopKind: WorkshopKind;
  readonly slotIndex: SlotIndex;
  readonly name: Msg;
  readonly desc: Msg;
  /** Fractional throughput bonus (0.2 = batches run 20% faster). */
  readonly throughputBonus: number;
  /** Additive quality-stamp bonus. */
  readonly guildmarkBonus: number;
  /** Probability in [0, 1) that a batch does not consume its raw input. */
  readonly inputSaveChance: number;
  /** Positive integer gold paid to the town treasury on install. */
  readonly installCostGold: number;
}

type Row = readonly [
  suffix: string,
  slot: SlotIndex,
  ukName: string,
  enName: string,
  ukDesc: string,
  enDesc: string,
  throughput: number,
  guildmark: number,
  inputSave: number,
  cost: number,
];

const ROWS: Readonly<Record<WorkshopKind, readonly Row[]>> = {
  bakery: [
    ["stone_oven", 0, "Кам'яна Піч", "Stone Oven", "Рівний жар для щоденних хлібів.", "Steady heat for daily loaves.", 0.25, 0, 0, 30],
    ["bread_mold", 0, "Хлібні Форми", "Bread Molds", "Рівні форми з клеймом пекаря.", "Even molds with the baker's stamp.", 0.05, 1, 0, 28],
    ["flour_bin", 1, "Борошняна Скриня", "Flour Bin", "Сухе борошно не пропадає.", "Dry flour goes to no waste.", 0, 0, 0.15, 24],
    ["proofing_shelf", 1, "Полиця Розстійки", "Proofing Shelf", "Тісто встигає піднятися.", "Dough is given time to rise.", 0.1, 0.5, 0, 22],
    ["street_cart", 2, "Вулична Ятка", "Street Cart", "Більше рук для простого люду.", "More hands to serve the common folk.", 0.2, 0, 0, 26],
    ["honey_glaze", 2, "Медова Глазур", "Honey Glaze", "Солодка розкіш для бюргерів.", "A sweet luxury for burghers.", 0, 1.5, 0, 34],
  ],
  smithy: [
    ["great_bellows", 0, "Великі Міхи", "Great Bellows", "Горно розпалюється швидше.", "The forge fire rises faster.", 0.25, 0, 0, 40],
    ["tempering_trough", 0, "Корито Гартування", "Tempering Trough", "Сталь гартується рівно.", "Steel is tempered evenly.", 0, 1.5, 0, 42],
    ["scrap_heap", 1, "Купа Брухту", "Scrap Heap", "Обрізки йдуть у переплавку.", "Offcuts go back to the melt.", 0, 0, 0.2, 30],
    ["trip_hammer", 1, "Молот на Колесі", "Trip Hammer", "Вода б'є замість руки.", "Water strikes instead of the arm.", 0.2, 0.5, 0, 46],
    ["armor_stand", 2, "Стояк для Обладунку", "Armor Stand", "Показ виробів знаті.", "Wares shown to the gentry.", 0, 1, 0, 32],
    ["nail_header", 2, "Цвяхова Матриця", "Nail Header", "Дрібний крам великими партіями.", "Small hardware in large lots.", 0.2, 0, 0.05, 28],
  ],
  brewery: [
    ["copper_kettle", 0, "Мідний Казан", "Copper Kettle", "Сусло вариться швидше.", "The wort boils faster.", 0.25, 0, 0, 38],
    ["oak_casks", 0, "Дубові Бочки", "Oak Casks", "Витримка дає глибший смак.", "Aging lends a deeper taste.", 0, 1.5, 0, 36],
    ["malt_floor", 1, "Солодова Тока", "Malt Floor", "Зерно проростає без втрат.", "Grain sprouts without loss.", 0, 0, 0.15, 26],
    ["hop_garden", 1, "Хмільник", "Hop Garden", "Свіжий хміль власного саду.", "Fresh hops from one's own garden.", 0.1, 0.5, 0.05, 30],
    ["tap_room", 2, "Шинкова Світлиця", "Tap Room", "Гості п'ють просто з бочки.", "Guests drink straight from the cask.", 0.2, 0, 0, 28],
    ["seal_cellar", 2, "Печатний Льох", "Sealed Cellar", "Вина й пиво з печаткою дому.", "Ales under the house seal.", 0, 1.25, 0, 40],
  ],
  weavery: [
    ["broad_loom", 0, "Широкий Верстат", "Broad Loom", "Довгі сувої за зміну.", "Long bolts in a single shift.", 0.25, 0, 0, 36],
    ["fine_heddle", 0, "Тонкі Ремізки", "Fine Heddles", "Щільне тонке полотно.", "Dense, fine cloth.", 0, 1.5, 0, 38],
    ["dye_vat", 1, "Фарбувальний Чан", "Dye Vat", "Барвники для знатних кольорів.", "Dyes for noble colors.", 0, 1, 0, 34],
    ["spindle_rack", 1, "Стояк Веретен", "Spindle Rack", "Пряжа не плутається й не рветься.", "Yarn neither tangles nor tears.", 0.1, 0, 0.15, 24],
    ["cloth_frame", 2, "Сушильна Рама", "Cloth Frame", "Полотно сохне швидше.", "Cloth dries faster.", 0.2, 0, 0, 22],
    ["guild_bench", 2, "Цехова Лава", "Guild Bench", "Учні під оком майстра.", "Apprentices under a master's eye.", 0.05, 1, 0.05, 32],
  ],
  trading_house: [
    ["weigh_house", 0, "Вагова Палата", "Weigh House", "Чесні ваги — швидкий торг.", "Honest scales make quick trade.", 0.2, 0.5, 0, 40],
    ["ledger_desk", 0, "Конторка Рахівника", "Ledger Desk", "Жоден гріш не губиться.", "Not a penny goes astray.", 0, 0, 0.2, 34],
    ["caravan_yard", 1, "Караванний Двір", "Caravan Yard", "Більше возів за день.", "More carts per day.", 0.25, 0, 0, 44],
    ["strongroom", 1, "Скарбниця", "Strongroom", "Цінний крам під замком.", "Precious goods under lock.", 0, 1.5, 0, 46],
    ["sign_board", 2, "Розписна Вивіска", "Painted Signboard", "Знак дому видно з площі.", "The house sign is seen from the square.", 0.05, 1, 0, 26],
    ["porter_bench", 2, "Лава Носіїв", "Porters' Bench", "Носії розвантажують швидко.", "Porters unload quickly.", 0.2, 0, 0, 24],
  ],
  farmstead: [
    ["plough_team", 0, "Плужна Упряжка", "Plough Team", "Ширші борозни за день.", "Wider furrows each day.", 0.25, 0, 0, 30],
    ["seed_store", 0, "Насіннєва Комора", "Seed Store", "Добірне зерно для посіву.", "Choice grain for sowing.", 0, 1, 0.1, 28],
    ["threshing_floor", 1, "Тік", "Threshing Floor", "Обмолот без утрат.", "Threshing without losses.", 0.1, 0, 0.15, 26],
    ["orchard_row", 1, "Садовий Ряд", "Orchard Row", "Яблука до столу знаті.", "Apples for the gentry's table.", 0, 1.5, 0, 34],
    ["hay_barn", 2, "Сінник", "Hay Barn", "Худоба сита — робота спора.", "Fed beasts make swift work.", 0.2, 0, 0, 22],
    ["dairy_shed", 2, "Молочарня", "Dairy Shed", "Сир і масло з клеймом.", "Cheese and butter under stamp.", 0.05, 1, 0, 30],
  ],
};

function buildCatalog(): readonly YardSlotOption[] {
  const out: YardSlotOption[] = [];
  for (const kind of Object.keys(ROWS) as WorkshopKind[]) {
    for (const r of ROWS[kind]) {
      out.push({
        id: `slot:${kind}:${r[0]}`,
        workshopKind: kind,
        slotIndex: r[1],
        name: m(r[2], r[3]),
        desc: m(r[4], r[5]),
        throughputBonus: r[6],
        guildmarkBonus: r[7],
        inputSaveChance: r[8],
        installCostGold: r[9],
      });
    }
  }
  return out;
}

export const YARD_SLOT_OPTIONS: readonly YardSlotOption[] = buildCatalog();

const BY_ID = new Map<string, YardSlotOption>(YARD_SLOT_OPTIONS.map((o) => [o.id, o]));

export function getSlotOptionsFor(kind: WorkshopKind, slotIndex: SlotIndex): readonly YardSlotOption[] {
  return YARD_SLOT_OPTIONS.filter((o) => o.workshopKind === kind && o.slotIndex === slotIndex);
}

export function getSlotOptionById(id: string): YardSlotOption | null {
  return BY_ID.get(id) ?? null;
}
