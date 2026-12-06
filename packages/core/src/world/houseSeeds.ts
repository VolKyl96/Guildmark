import { DEFAULT_HEALTH_FIELDS } from "../dynasty/health";
import type { HouseSeatCount } from "../dynasty/houseSeats";
import { startingGoldForSeats } from "../dynasty/houseSeats";
import type { DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import { GUILD_RANK_DEFS, ORIGIN_DEFS, type GuildId, type GuildRank, type OriginId } from "../economy/guilds";

export const PLAYER_DYNASTY_ID = "dyn_player";
export const HOLTZ_DYNASTY_ID = "dyn_holtz";
export const ERASMUS_DYNASTY_ID = "dyn_erasmus";

export interface HouseSeed {
  readonly id: string;
  readonly houseName: string;
  readonly heraldry: DynastyHeraldry;
  readonly origin: OriginId;
  readonly manorPlotId: string;
  readonly gold: number;
  readonly renown: number;
  readonly guildmarkRank: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly Omit<DynastyMember, keyof typeof DEFAULT_HEALTH_FIELDS>[];
  readonly isBot: boolean;
}

/** Guild standing of a member: trade XP starts at the rank's threshold. */
function standing(guild: GuildId | null, guildRank: GuildRank) {
  return { guild, guildRank, tradeXp: GUILD_RANK_DEFS[guildRank].requiredTradeXp };
}

export function workshopIdForPlot(plotId: string): string {
  return `wk_${plotId.replace(/^[a-z]+_/, "")}`;
}

/** Plots the player's house starts with, per origin; never crosses its guild. */
export const PLAYER_WORKSHOP_PLOTS: Readonly<Record<OriginId, readonly string[]>> = {
  yeomen: ["ws_mill_bakery", "ws_south_farmstead"],
  craftsmen: ["ws_mill_brewery"],
  merchants: ["plot_crossroads_inn"],
  noble: [],
  freeman: [],
};

export function houseSeeds(playerHouseName: string, playerOrigin: OriginId, seatCount: HouseSeatCount): readonly HouseSeed[] {
  const o = ORIGIN_DEFS[playerOrigin];
  const owned = PLAYER_WORKSHOP_PLOTS[playerOrigin].map(workshopIdForPlot);
  const assign = (i: number) => (owned[i] !== undefined ? { assignedWorkshopId: owned[i] } : {});
  const adult = standing(o.guild, o.startingRank);
  return [
    {
      id: PLAYER_DYNASTY_ID,
      houseName: playerHouseName,
      heraldry: { primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" },
      origin: playerOrigin,
      manorPlotId: "manor_mill_house",
      gold: startingGoldForSeats(o.startingGold, seatCount),
      renown: o.startingRenown,
      guildmarkRank: 1,
      traditions: ["brook_guild"],
      isBot: false,
      members: [
        { id: "mem_player_head", name: "Andriy", sex: "m", ageYears: 38, role: "master", traits: ["golden_hands"], isHead: true, spouseMemberId: "mem_player_wife", ...adult, ...assign(0) },
        { id: "mem_player_wife", name: "Olena", sex: "f", ageYears: 34, role: "factor", traits: ["keen_merchant"], isHead: false, spouseMemberId: "mem_player_head", ...adult, ...assign(1) },
        { id: "mem_player_heir", name: "Taras", sex: "m", ageYears: 14, role: "heir", traits: ["iron_will"], isHead: false, parentIds: ["mem_player_head", "mem_player_wife"], ...standing(o.guild, 0) },
        // Adult co-owners for shared-house seats 3 and 4.
        ...(seatCount >= 3 ? [{ id: "mem_player_cousin", name: "Bohdan", sex: "m" as const, ageYears: 30, role: "envoy" as const, traits: ["sharp_tongue" as const], isHead: false, ...adult }] : []),
        ...(seatCount >= 4 ? [{ id: "mem_player_sister", name: "Iryna", sex: "f" as const, ageYears: 27, role: "warden" as const, traits: ["keen_merchant" as const], isHead: false, ...adult }] : []),
      ],
    },
    {
      id: "dyn_goldscale",
      houseName: "Goldscale",
      heraldry: { primaryHex: "#1d3a5f", accentHex: "#d8b45a", sigil: "scales" },
      origin: "merchants",
      manorPlotId: "manor_market_house",
      gold: 220,
      renown: 24,
      guildmarkRank: 2,
      traditions: ["fair_measure"],
      isBot: true,
      members: [
        { id: "mem_goldscale_head", name: "Martin Goldscale", sex: "m", ageYears: 52, role: "factor", traits: ["keen_merchant", "sharp_tongue"], isHead: true, ...standing("merchants", 2), assignedWorkshopId: "wk_market_trading" },
        { id: "mem_goldscale_son", name: "Lukas Goldscale", sex: "m", ageYears: 24, role: "envoy", traits: ["sharp_tongue"], isHead: false, parentIds: ["mem_goldscale_head"], ...standing("merchants", 1) },
      ],
    },
    {
      id: "dyn_bruno",
      houseName: "Bruno",
      heraldry: { primaryHex: "#2b2b2b", accentHex: "#b8562e", sigil: "anvil" },
      origin: "craftsmen",
      manorPlotId: "manor_upper_east",
      gold: 180,
      renown: 18,
      guildmarkRank: 3,
      traditions: ["steel_stamp"],
      isBot: true,
      members: [
        { id: "mem_bruno_head", name: "Master Bruno", sex: "m", ageYears: 47, role: "master", traits: ["golden_hands", "iron_will"], isHead: true, ...standing("craftsmen", 2), assignedWorkshopId: "wk_mill_smithy" },
        { id: "mem_bruno_daughter", name: "Greta", sex: "f", ageYears: 19, role: "warden", traits: ["iron_will"], isHead: false, parentIds: ["mem_bruno_head"], ...standing("craftsmen", 1), assignedWorkshopId: "wk_upper_weavery" },
      ],
    },
    {
      id: "dyn_raven",
      houseName: "Raven",
      heraldry: { primaryHex: "#241a2e", accentHex: "#9aa4b8", sigil: "raven" },
      origin: "merchants",
      manorPlotId: "manor_upper_west",
      gold: 200,
      renown: 20,
      guildmarkRank: 2,
      traditions: ["sealed_word"],
      isBot: true,
      members: [
        { id: "mem_raven_head", name: "Widow Raven", sex: "f", ageYears: 56, role: "master", traits: ["night_fox", "golden_hands"], isHead: true, ...standing("merchants", 2), assignedWorkshopId: "wk_upper_apothecary" },
        { id: "mem_raven_nephew", name: "Edric", sex: "m", ageYears: 28, role: "envoy", traits: ["night_fox"], isHead: false, ...standing("merchants", 1) },
      ],
    },
    {
      id: HOLTZ_DYNASTY_ID,
      houseName: "Holtz",
      heraldry: { primaryHex: "#3d4a22", accentHex: "#c8a65a", sigil: "wheatsheaf" },
      origin: "yeomen",
      manorPlotId: "manor_outskirts_estate",
      gold: 200,
      renown: 16,
      guildmarkRank: 2,
      traditions: ["brook_guild"],
      isBot: true,
      members: [
        { id: "mem_holtz_head", name: "Konrad Holtz", sex: "m", ageYears: 49, role: "master", traits: ["iron_will"], isHead: true, spouseMemberId: "mem_holtz_wife", ...standing("yeomen", 2), assignedWorkshopId: "wk_east_pasture" },
        { id: "mem_holtz_wife", name: "Hedwig Holtz", sex: "f", ageYears: 44, role: "warden", traits: ["golden_hands"], isHead: false, spouseMemberId: "mem_holtz_head", ...standing("yeomen", 1), assignedWorkshopId: "wk_ne_mine" },
      ],
    },
    {
      id: ERASMUS_DYNASTY_ID,
      houseName: "Erasmus",
      heraldry: { primaryHex: "#6b2d1f", accentHex: "#e0c47a", sigil: "scroll" },
      origin: "freeman",
      manorPlotId: "manor_suburb_tribune",
      gold: ORIGIN_DEFS.freeman.startingGold,
      renown: ORIGIN_DEFS.freeman.startingRenown,
      guildmarkRank: 1,
      traditions: ["fair_measure"],
      isBot: true,
      members: [
        { id: "mem_erasmus_head", name: "Erasmus", sex: "m", ageYears: 45, role: "envoy", traits: ["sharp_tongue", "iron_will"], isHead: true, guild: null, guildRank: 0, tradeXp: 0 },
        { id: "mem_erasmus_niece", name: "Clara Erasmus", sex: "f", ageYears: 21, role: "warden", traits: ["keen_merchant"], isHead: false, guild: null, guildRank: 0, tradeXp: 0 },
      ],
    },
    {
      id: "dyn_falken",
      houseName: "Falken",
      heraldry: { primaryHex: "#21423a", accentHex: "#d6b86a", sigil: "anvil" },
      origin: "craftsmen",
      manorPlotId: "manor_holm_east",
      gold: 190,
      renown: 18,
      guildmarkRank: 2,
      traditions: ["steel_stamp"],
      isBot: true,
      members: [
        { id: "mem_falken_head", name: "Reinhard Falken", sex: "m", ageYears: 41, role: "master", traits: ["golden_hands"], isHead: true, ...standing("craftsmen", 2) },
        { id: "mem_falken_sister", name: "Sabine Falken", sex: "f", ageYears: 29, role: "envoy", traits: ["sharp_tongue"], isHead: false, ...standing("craftsmen", 1) },
      ],
    },
    {
      id: "dyn_voss",
      houseName: "Voss",
      heraldry: { primaryHex: "#4a2438", accentHex: "#dfb860", sigil: "scales" },
      origin: "merchants",
      manorPlotId: "manor_meadow_ferry",
      gold: 210,
      renown: 20,
      guildmarkRank: 2,
      traditions: ["sealed_word"],
      isBot: true,
      members: [
        { id: "mem_voss_head", name: "Henrik Voss", sex: "m", ageYears: 46, role: "factor", traits: ["keen_merchant"], isHead: true, ...standing("merchants", 2) },
        { id: "mem_voss_brother", name: "Dietrich Voss", sex: "m", ageYears: 31, role: "warden", traits: ["iron_will"], isHead: false, ...standing("merchants", 1) },
      ],
    },
  ];
}
