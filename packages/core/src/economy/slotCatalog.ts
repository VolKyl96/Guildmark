import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import type { GuildRank } from "./guilds";

export type SlotIndex = 0 | 1 | 2 | 3;
export const MASTER_SLOT_INDEX = 3;
/** Guildmark rank and guild rank (Master) that unlock a Master Module. */
const MASTER_GUILDMARK_RANK = 3;
const MASTER_GUILD_RANK: GuildRank = 2;

/** How the renderer draws an installed option. */
export type YardPropStyle =
  | "oven" | "forge" | "vats" | "loom" | "scales" | "granary" | "wheel" | "stables"
  | "cellar" | "beehives" | "headframe" | "herb_still" | "banner" | "master_crest";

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
  readonly propStyle: YardPropStyle;
  /** Installable only on a brook plot (`hasWaterwheel`). */
  readonly requiresWaterwheel?: boolean;
  readonly requiresGuildmarkRank?: number;
  readonly requiresGuildRank?: GuildRank;
  /** Keeps the owner's perishable merchant stock from rotting. */
  readonly spoilageShield?: boolean;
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
  prop: YardPropStyle,
];

const ROWS: Readonly<Record<WorkshopKind, readonly Row[]>> = {
  bakery: [
    ["stone_oven", 0, "Кам'яна Піч", "Stone Oven", "Рівний жар для щоденних хлібів.", "Steady heat for daily loaves.", 0.25, 0, 0, 30, "oven"],
    ["bread_mold", 0, "Хлібні Форми", "Bread Molds", "Рівні форми з клеймом пекаря.", "Even molds with the baker's stamp.", 0.05, 1, 0, 28, "granary"],
    ["flour_bin", 1, "Борошняна Скриня", "Flour Bin", "Сухе борошно не пропадає.", "Dry flour goes to no waste.", 0, 0, 0.15, 24, "granary"],
    ["proofing_shelf", 1, "Полиця Розстійки", "Proofing Shelf", "Тісто встигає піднятися.", "Dough is given time to rise.", 0.1, 0.5, 0, 22, "oven"],
    ["street_cart", 2, "Вулична Ятка", "Street Cart", "Більше рук для простого люду.", "More hands to serve the common folk.", 0.2, 0, 0, 26, "banner"],
    ["honey_glaze", 2, "Медова Глазур", "Honey Glaze", "Солодка розкіш для бюргерів.", "A sweet luxury for burghers.", 0, 1.5, 0, 34, "oven"],
    ["mill_wheel", 3, "Млинове Колесо", "Mill Wheel", "Власне борошно з-під жорен струмка.", "Own flour from brook-driven stones.", 0.3, 1, 0.1, 140, "wheel"],
  ],
  smithy: [
    ["great_bellows", 0, "Великі Міхи", "Great Bellows", "Горно розпалюється швидше.", "The forge fire rises faster.", 0.25, 0, 0, 40, "forge"],
    ["tempering_trough", 0, "Корито Гартування", "Tempering Trough", "Сталь гартується рівно.", "Steel is tempered evenly.", 0, 1.5, 0, 42, "vats"],
    ["scrap_heap", 1, "Купа Брухту", "Scrap Heap", "Обрізки йдуть у переплавку.", "Offcuts go back to the melt.", 0, 0, 0.2, 30, "forge"],
    ["trip_hammer", 1, "Молот на Колесі", "Trip Hammer", "Вода б'є замість руки.", "Water strikes instead of the arm.", 0.2, 0.5, 0, 46, "wheel"],
    ["armor_stand", 2, "Стояк для Обладунку", "Armor Stand", "Показ виробів знаті.", "Wares shown to the gentry.", 0, 1, 0, 32, "banner"],
    ["nail_header", 2, "Цвяхова Матриця", "Nail Header", "Дрібний крам великими партіями.", "Small hardware in large lots.", 0.2, 0, 0.05, 28, "forge"],
    ["master_anvil", 3, "Майстрове Ковадло", "Master Anvil", "Клинки, гідні гербового клейма.", "Blades worthy of a heraldic stamp.", 0.15, 2, 0.05, 160, "master_crest"],
  ],
  brewery: [
    ["copper_kettle", 0, "Мідний Казан", "Copper Kettle", "Сусло вариться швидше.", "The wort boils faster.", 0.25, 0, 0, 38, "vats"],
    ["oak_casks", 0, "Дубові Бочки", "Oak Casks", "Витримка дає глибший смак.", "Aging lends a deeper taste.", 0, 1.5, 0, 36, "vats"],
    ["malt_floor", 1, "Солодова Тока", "Malt Floor", "Зерно проростає без втрат.", "Grain sprouts without loss.", 0, 0, 0.15, 26, "granary"],
    ["hop_garden", 1, "Хмільник", "Hop Garden", "Свіжий хміль власного саду.", "Fresh hops from one's own garden.", 0.1, 0.5, 0.05, 30, "beehives"],
    ["tap_room", 2, "Шинкова Світлиця", "Tap Room", "Гості п'ють просто з бочки.", "Guests drink straight from the cask.", 0.2, 0, 0, 28, "banner"],
    ["seal_cellar", 2, "Печатний Льох", "Sealed Cellar", "Вина й пиво з печаткою дому.", "Ales under the house seal.", 0, 1.25, 0, 40, "cellar"],
    ["great_tun", 3, "Велика Діжа", "Great Tun", "Варка, якої стає на все місто.", "One brew serves the whole town.", 0.3, 1, 0.05, 150, "master_crest"],
  ],
  weavery: [
    ["broad_loom", 0, "Широкий Верстат", "Broad Loom", "Довгі сувої за зміну.", "Long bolts in a single shift.", 0.25, 0, 0, 36, "loom"],
    ["fine_heddle", 0, "Тонкі Ремізки", "Fine Heddles", "Щільне тонке полотно.", "Dense, fine cloth.", 0, 1.5, 0, 38, "loom"],
    ["dye_vat", 1, "Фарбувальний Чан", "Dye Vat", "Барвники для знатних кольорів.", "Dyes for noble colors.", 0, 1, 0, 34, "vats"],
    ["spindle_rack", 1, "Стояк Веретен", "Spindle Rack", "Пряжа не плутається й не рветься.", "Yarn neither tangles nor tears.", 0.1, 0, 0.15, 24, "loom"],
    ["cloth_frame", 2, "Сушильна Рама", "Cloth Frame", "Полотно сохне швидше.", "Cloth dries faster.", 0.2, 0, 0, 22, "loom"],
    ["guild_bench", 2, "Цехова Лава", "Guild Bench", "Учні під оком майстра.", "Apprentices under a master's eye.", 0.05, 1, 0.05, 32, "banner"],
    // Not brook-driven: the town's only weavery stands on the Upper Terrace.
    ["gilded_loom", 3, "Золототканий Верстат", "Gilded Tapestry Loom", "Гобелени із золотою ниткою для знатних палат.", "Gold-thread tapestries for noble halls.", 0.25, 1.5, 0.05, 150, "master_crest"],
  ],
  trading_house: [
    ["weigh_house", 0, "Вагова Палата", "Weigh House", "Чесні ваги — швидкий торг.", "Honest scales make quick trade.", 0.2, 0.5, 0, 40, "scales"],
    ["ledger_desk", 0, "Конторка Рахівника", "Ledger Desk", "Жоден гріш не губиться.", "Not a penny goes astray.", 0, 0, 0.2, 34, "scales"],
    ["caravan_yard", 1, "Караванний Двір", "Caravan Yard", "Більше возів за день.", "More carts per day.", 0.25, 0, 0, 44, "stables"],
    ["strongroom", 1, "Скарбниця", "Strongroom", "Цінний крам під замком.", "Precious goods under lock.", 0, 1.5, 0, 46, "cellar"],
    ["sign_board", 2, "Розписна Вивіска", "Painted Signboard", "Знак дому видно з площі.", "The house sign is seen from the square.", 0.05, 1, 0, 26, "banner"],
    ["porter_bench", 2, "Лава Носіїв", "Porters' Bench", "Носії розвантажують швидко.", "Porters unload quickly.", 0.2, 0, 0, 24, "stables"],
    ["guild_vault", 3, "Гільдійне Склепіння", "Guild Vault", "Крам і векселі під печаткою дому.", "Wares and bills under the house seal.", 0.15, 2, 0.05, 170, "master_crest"],
  ],
  farmstead: [
    ["plough_team", 0, "Плужна Упряжка", "Plough Team", "Ширші борозни за день.", "Wider furrows each day.", 0.25, 0, 0, 30, "stables"],
    ["seed_store", 0, "Насіннєва Комора", "Seed Store", "Добірне зерно для посіву.", "Choice grain for sowing.", 0, 1, 0.1, 28, "granary"],
    ["threshing_floor", 1, "Тік", "Threshing Floor", "Обмолот без утрат.", "Threshing without losses.", 0.1, 0, 0.15, 26, "granary"],
    ["orchard_row", 1, "Садовий Ряд", "Orchard Row", "Яблука до столу знаті.", "Apples for the gentry's table.", 0, 1.5, 0, 34, "beehives"],
    ["hay_barn", 2, "Сінник", "Hay Barn", "Худоба сита — робота спора.", "Fed beasts make swift work.", 0.2, 0, 0, 22, "granary"],
    ["dairy_shed", 2, "Молочарня", "Dairy Shed", "Сир і масло з клеймом.", "Cheese and butter under stamp.", 0.05, 1, 0, 30, "stables"],
    ["stone_granary", 3, "Кам'яна Комора", "Stone Granary", "Припаси лежать сухими цілий рік.", "Stores stay dry the whole year round.", 0.2, 1, 0.1, 130, "granary"],
  ],
  pasture: [
    ["shearing_pen", 0, "Стригальня", "Shearing Pen", "Отару стрижуть за один ранок.", "The flock is shorn in a single morning.", 0.25, 0, 0, 28, "stables"],
    ["merino_ram", 0, "Мериносовий Баран", "Merino Ram", "Тонке руно для знатного сукна.", "Fine fleece for noble cloth.", 0, 1.5, 0, 34, "banner"],
    ["bee_skeps", 1, "Борті", "Bee Skeps", "Мед і віск з лісових бортей.", "Honey and wax from forest hives.", 0.05, 1, 0, 26, "beehives"],
    ["herb_garden", 1, "Трав'яний Город", "Herb Garden", "Цілющі трави не пропадають.", "Healing herbs go to no waste.", 0, 0, 0.15, 24, "herb_still"],
    ["sheepfold", 2, "Кошара", "Sheepfold", "Отара зимує в теплі.", "The flock winters in warmth.", 0.2, 0, 0, 22, "stables"],
    ["shepherd_hut", 2, "Пастуша Хижа", "Shepherd's Hut", "Пильне око над отарою.", "A watchful eye over the flock.", 0.1, 0.5, 0.05, 24, "banner"],
    ["stud_fold", 3, "Племінна Кошара", "Stud Fold", "Порода, якій заздрять сусіди.", "A bloodline the neighbours envy.", 0.2, 1.5, 0.05, 130, "master_crest"],
  ],
  mine: [
    ["pit_props", 0, "Кріплення Штольні", "Pit Props", "Глибші забої без обвалів.", "Deeper faces without cave-ins.", 0.25, 0, 0, 36, "headframe"],
    ["ore_sorting", 0, "Рудосортувальня", "Ore Sorting Floor", "Добірна руда для майстрів.", "Choice ore for masters.", 0, 1.5, 0, 34, "scales"],
    ["windlass", 1, "Ворот", "Windlass", "Кошики з рудою йдуть угору швидше.", "Ore baskets rise faster.", 0.2, 0, 0, 30, "headframe"],
    ["slag_heap", 1, "Відвал", "Slag Heap", "Залишки перебирають удруге.", "Tailings are picked over twice.", 0, 0, 0.2, 24, "headframe"],
    ["sawpit", 2, "Пильна Яма", "Sawpit", "Ліс розпилюють на місці.", "Timber is sawn on site.", 0.2, 0, 0, 26, "headframe"],
    ["charcoal_clamp", 2, "Вуглярня", "Charcoal Clamp", "Деревне вугілля для горен.", "Charcoal for the forges.", 0.05, 1, 0.05, 30, "forge"],
    ["deep_shaft", 3, "Глибокий Стовбур", "Deep Shaft", "Жила, до якої дістає лише майстер.", "A seam only a master can reach.", 0.3, 1, 0.05, 150, "master_crest"],
  ],
  tavern: [
    ["long_tables", 0, "Довгі Столи", "Long Tables", "Більше гостей за вечір.", "More guests each evening.", 0.25, 0, 0, 30, "banner"],
    ["hearth_spit", 0, "Рожен над Вогнищем", "Hearth Spit", "Печеня, про яку говорять.", "A roast the town talks about.", 0, 1.5, 0, 34, "oven"],
    ["cellar_casks", 1, "Льохові Бочки", "Cellar Casks", "Пиво не скисає.", "Ale does not sour.", 0, 0, 0.15, 26, "cellar"],
    ["guest_rooms", 1, "Світлиці для Гостей", "Guest Rooms", "Купці ночують і лишаються.", "Merchants lodge and linger.", 0.05, 1, 0, 36, "banner"],
    ["stable_yard", 2, "Стайня", "Stable Yard", "Возам є де стати.", "Carts have room to stand.", 0.2, 0, 0, 28, "stables"],
    ["minstrel_corner", 2, "Куток Менестреля", "Minstrel's Corner", "Пісня тримає гостей довше.", "A song keeps guests longer.", 0.05, 1, 0, 24, "banner"],
    ["ice_cellar", 3, "Крижаний Льох", "Cold Ice Cellar", "Лід тримає припаси свіжими.", "Ice keeps the stores fresh.", 0.15, 1.5, 0.05, 140, "cellar"],
  ],
  apothecary: [
    ["still_room", 0, "Перегінна Світлиця", "Still Room", "Настоянки готуються швидше.", "Tinctures are made faster.", 0.25, 0, 0, 34, "herb_still"],
    ["physic_garden", 0, "Лікарський Сад", "Physic Garden", "Рідкісні трави власного саду.", "Rare herbs from one's own garden.", 0, 1.5, 0, 36, "herb_still"],
    ["drying_loft", 1, "Сушильне Горище", "Drying Loft", "Трави сохнуть без гнилі.", "Herbs dry without rot.", 0, 0, 0.2, 24, "herb_still"],
    ["mortar_bench", 1, "Лава зі Ступами", "Mortar Bench", "Порошки товчуть у чотири руки.", "Powders are ground by four hands.", 0.2, 0, 0, 26, "herb_still"],
    ["sick_ward", 2, "Лікарняна Палата", "Sick Ward", "Хворі одужують під наглядом.", "The sick recover under watch.", 0.05, 1, 0, 40, "banner"],
    ["remedy_shelf", 2, "Полиця Ліків", "Remedy Shelf", "Готові ліки завжди під рукою.", "Ready remedies always at hand.", 0.2, 0, 0, 22, "cellar"],
    ["alchemy_hall", 3, "Алхімічна Зала", "Alchemy Hall", "Еліксири, про які пишуть у хроніках.", "Elixirs worth a line in the chronicle.", 0.15, 2, 0.1, 160, "master_crest"],
  ],
};

const BROOK_DRIVEN: ReadonlySet<string> = new Set(["slot:smithy:trip_hammer", "slot:bakery:mill_wheel"]);
const SPOILAGE_SHIELDS: ReadonlySet<string> = new Set(["slot:farmstead:stone_granary", "slot:tavern:ice_cellar", "slot:brewery:seal_cellar"]);

function buildCatalog(): readonly YardSlotOption[] {
  const out: YardSlotOption[] = [];
  for (const kind of Object.keys(ROWS) as WorkshopKind[]) {
    for (const r of ROWS[kind]) {
      const id = `slot:${kind}:${r[0]}`;
      out.push({
        id,
        workshopKind: kind,
        slotIndex: r[1],
        name: m(r[2], r[3]),
        desc: m(r[4], r[5]),
        throughputBonus: r[6],
        guildmarkBonus: r[7],
        inputSaveChance: r[8],
        installCostGold: r[9],
        propStyle: r[10],
        ...(BROOK_DRIVEN.has(id) ? { requiresWaterwheel: true } : {}),
        ...(SPOILAGE_SHIELDS.has(id) ? { spoilageShield: true } : {}),
        ...(r[1] === MASTER_SLOT_INDEX
          ? { requiresGuildmarkRank: MASTER_GUILDMARK_RANK, requiresGuildRank: MASTER_GUILD_RANK }
          : {}),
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
