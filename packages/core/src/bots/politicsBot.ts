/**
 * Sprint 04 bot politics: Fair auctions, Magistrat, court, smart pacts and the Syndicate. Bots act ONLY through
 * `applyPlayerCommand(world, bot.id, cmd, false)` and read only public state plus their own house's secrets.
 */
import { isAuctionLive } from "../economy/auctions";
import { WORKSHOP_RECIPES } from "../economy/goods";
import { CIVIC_PILLAR_KEYS } from "../politics/civicProjects";
import { NEGLECTED_WEAR } from "../politics/court";
import { trustBetween } from "../politics/diplomacy";
import { magistratHolder, OPEN_GATES_BELOW_UNITS, OPEN_GATES_GOODS } from "../politics/magistrat";
import { isActivePact } from "../politics/pacts";
import type { ClientCommand } from "../protocol/schemas";
import { MINUTES_PER_DAY, minuteOfDay } from "../time/clock";
import { applyPlayerCommand } from "../world/commands";
import type { Dynasty, WorldState } from "../world/types";
import { archetypeFor } from "./archetypes";

export const BOT_AUCTION_CHECK_MINUTES = 5;
export const BOT_AUCTION_MAX_BID_GOLD = 45;
/** Spendable gold above which a bot other than Goldscale joins an auction. */
export const BOT_AUCTION_WEALTHY_GOLD = 150;
/** A bench bot dismisses a case against a house it trusts at least this much. */
export const BOT_COURT_MERCY_TRUST = 40;
export const BOT_LOAN_MIN_INTEREST = 1.1;
export const BOT_ROUTE_UNIT_PRICE_GOLD = 5;
export const BOT_ROUTE_MIN_UNITS = 2;
export const BOT_SYNDICATE_MIN_GOLD = 40;
/** Raven runs one daytime errand every this many days. */
export const BOT_SYNDICATE_EVERY_DAYS = 3;

const GOLDSCALE = "dyn_goldscale";
const ERASMUS = "dyn_erasmus";
const HOLTZ = "dyn_holtz";
const BRUNO = "dyn_bruno";
const RAVEN = "dyn_raven";

const act = (world: WorldState, id: string, cmd: ClientCommand): WorldState => applyPlayerCommand(world, id, cmd, false);
const spendable = (d: Dynasty): number => d.gold - archetypeFor(d).goldReserve;
const me = (world: WorldState, id: string): Dynasty => world.dynasties.find((d) => d.id === id)!;

/** Every 5 minutes of a live blitz the first eligible bot (Goldscale first) raises by the minimum. */
export function stepBotPolitics(world: WorldState): WorldState {
  const a = world.activeAuction;
  if (!a || !isAuctionLive(world) || world.minute % BOT_AUCTION_CHECK_MINUTES !== 0) return world;
  const bidders = world.dynasties
    .filter((d) => d.isBot && d.id !== a.leadingDynastyId)
    .sort((x, y) => Number(y.id === GOLDSCALE) - Number(x.id === GOLDSCALE) || (x.id < y.id ? -1 : 1));
  for (const d of bidders) {
    const purse = spendable(d);
    if ((d.id !== GOLDSCALE && purse < BOT_AUCTION_WEALTHY_GOLD) || a.minNextBidGold > Math.min(BOT_AUCTION_MAX_BID_GOLD, purse)) continue;
    const next = act(world, d.id, { type: "placeAuctionBid", auctionId: a.id, bidGold: a.minNextBidGold });
    if (next !== world) return next;
  }
  return world;
}

/** Erasmus stands for Tribune, builds the civic project, inspects worn rival yards and files what he finds. */
function erasmus(world0: WorldState): WorldState {
  let w = act(world0, ERASMUS, { type: "castMagistratVote", officeId: "peoples_tribune", candidateDynastyId: ERASMUS });
  for (const pillar of CIVIC_PILLAR_KEYS) {
    if (spendable(me(w, ERASMUS)) < 15) break;
    w = act(w, ERASMUS, { type: "contributeCivicProject", pillar });
  }
  for (const ws of w.workshops) {
    if (ws.ownerDynastyId !== ERASMUS && ws.wear >= NEGLECTED_WEAR) w = act(w, ERASMUS, { type: "inspectWorkshop", workshopId: ws.id });
  }
  for (const ev of me(w, ERASMUS).ownEvidence) w = act(w, ERASMUS, { type: "fileCourtCase", evidenceId: ev.id });
  return w;
}

/** A sitting Burgomaster opens the gates when raw goods run short; bench seats vote on open cases. */
function magistrat(world0: WorldState, id: string): WorldState {
  let w = world0;
  if (magistratHolder(w, "burgomaster") === id) {
    const scarce = OPEN_GATES_GOODS.some((g) => w.market.stocks[g] < OPEN_GATES_BELOW_UNITS);
    w = act(w, id, { type: "enactTownDecree", decree: scarce ? "open_gates_week" : "paved_highways" });
  }
  for (const c of w.courtCases) {
    if (c.status !== "open" || c.voterDynastyIds.includes(id)) continue;
    const verdict = trustBetween(w, id, c.culpritDynastyId) >= BOT_COURT_MERCY_TRUST ? "dismiss" : "guilty";
    w = act(w, id, { type: "voteCourtCase", caseId: c.id, verdict });
  }
  return w;
}

/** Seals offers from houses it does not distrust on fair terms; refuses the rest. */
function pacts(world0: WorldState, id: string): WorldState {
  let w = world0;
  for (const pp of world0.pactProposals) {
    if (pp.targetDynastyId !== id || !w.pactProposals.some((x) => x.id === pp.id)) continue;
    const c = pp.clause;
    const unfair = c.kind === "counter_loan" && c.lenderDynastyId === id && c.repayTotalGold < c.principalGold * BOT_LOAN_MIN_INTEREST;
    const yes = !unfair && trustBetween(w, id, pp.proposerDynastyId) >= 0;
    const sealed = yes ? act(w, id, { type: "respondPact", proposalId: pp.id, accept: true }) : w;
    w = sealed !== w ? sealed : act(w, id, { type: "respondPact", proposalId: pp.id, accept: false });
  }
  return w;
}

/** Holtz offers Bruno a modest ore route from his mine to Bruno's smithy (no collateral, 2 units a season). */
function holtzOreRoute(w: WorldState): WorldState {
  const mine = w.workshops.find((x) => x.ownerDynastyId === HOLTZ && WORKSHOP_RECIPES[x.kind].outputGood === "ore");
  const smithy = w.workshops.find((x) => x.ownerDynastyId === BRUNO && WORKSHOP_RECIPES[x.kind].inputGood === "ore");
  if (!mine || !smithy || trustBetween(w, HOLTZ, BRUNO) < 0) return w;
  const pair = (a: string, b: string) => (a === HOLTZ && b === BRUNO) || (a === BRUNO && b === HOLTZ);
  if (w.pacts.some((p) => isActivePact(p) && p.clause?.kind === "supply_route" && pair(p.partyADynastyId, p.partyBDynastyId))) return w;
  if (w.pactProposals.some((pp) => pair(pp.proposerDynastyId, pp.targetDynastyId))) return w;
  return act(w, HOLTZ, {
    type: "proposePact", targetDynastyId: BRUNO, collateralGold: 0,
    clause: {
      kind: "supply_route", supplierDynastyId: HOLTZ, supplierWorkshopId: mine.id, buyerDynastyId: BRUNO, buyerWorkshopId: smithy.id,
      goodId: "ore", unitPriceGold: BOT_ROUTE_UNIT_PRICE_GOLD, minUnitsPerSeason: BOT_ROUTE_MIN_UNITS,
    },
  });
}

/** Widow Raven fences smuggled bales and, every few mornings, sends one daytime errand from the Wharf. */
function raven(world0: WorldState): WorldState {
  let w = world0;
  for (let n = me(w, RAVEN).secretBag.smuggledGoods; n > 0; n--) w = act(w, RAVEN, { type: "sellSmuggledGoods" });
  const d = me(w, RAVEN);
  const day = Math.floor(w.minute / MINUTES_PER_DAY);
  const morning = minuteOfDay(w.minute) < 12 * 60;
  if (day % BOT_SYNDICATE_EVERY_DAYS !== 0 || !morning || d.secretBag.nightStamina < 1 || spendable(d) < BOT_SYNDICATE_MIN_GOLD) return w;
  if (w.operatives.some((op) => op.ownerDynastyId === RAVEN)) return w;
  const rival = w.dynasties.filter((x) => x.id !== RAVEN).sort((x, y) => y.renown - x.renown || (x.id < y.id ? -1 : 1))[0];
  return (day / BOT_SYNDICATE_EVERY_DAYS) % 2 === 0 && rival
    ? act(w, RAVEN, { type: "launchSyndicateOp", opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: rival.id })
    : act(w, RAVEN, { type: "launchSyndicateOp", opKind: "smuggle_cargo", approachRoute: "wharf_alley" });
}

/** The politics part of one bot turn (also played for the AI-driven house in `balance:sim`). */
export function runBotPolitics(world: WorldState, id: string): WorldState {
  let w = magistrat(pacts(world, id), id);
  if (id === ERASMUS) w = erasmus(w);
  if (id === HOLTZ) w = holtzOreRoute(w);
  if (id === RAVEN) w = raven(w);
  return w;
}
