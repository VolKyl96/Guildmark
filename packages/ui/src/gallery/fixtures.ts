import {
  addCondition,
  applyPlayerCommand,
  createInitialWorld,
  DAYS_PER_YEAR,
  MINUTES_PER_DAY,
  openFairAuction,
  PLAYER_DYNASTY_ID,
  stepWorld,
  type WorldState,
  type Workshop,
} from "@guildmark/core";
import { createAppStore, type AppStore } from "../store/store";

export const FIXTURE_YARD_ID = "wk_mill_bakery";

function patchYard(world: WorldState, patch: Partial<Workshop>, id = FIXTURE_YARD_ID): WorldState {
  return {
    ...world,
    workshops: world.workshops.map((w) => (w.id === id ? { ...w, ...patch } : w)),
  };
}

export interface GalleryStores {
  /** Separate, so dock clicks never close an inspector stand. */
  readonly hud: AppStore;
  readonly vote: AppStore;
  readonly homestead: AppStore;
  readonly landmark: AppStore;
  readonly founding: AppStore;
  readonly working: AppStore;
  readonly starved: AppStore;
  readonly master: AppStore;
  readonly rival: AppStore;
  readonly seasons: AppStore;
  readonly caravans: AppStore;
  readonly pacts: AppStore;
  readonly lineage: AppStore;
  readonly coalitions: AppStore;
  readonly magistrat: AppStore;
  readonly auction: AppStore;
  readonly syndicate: AppStore;
  readonly scenes: AppStore;
  readonly folio: AppStore;
  readonly encounter: AppStore;
  readonly victory: AppStore;
}

/** Isolated standalone stores; their clocks never start, and none touch the live table. */
export function createGalleryStores(base: WorldState = createInitialWorld()): GalleryStores {
  const make = (world: WorldState) => createAppStore({ world, bridge: null });

  const coopBase = createInitialWorld({ playerHouseSeatCount: 2 });
  const richCoop: WorldState = {
    ...coopBase,
    dynasties: coopBase.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 400,
            members: d.members.map((m, i) => (i === 0 ? addCondition(m, "cherished", coopBase.minute, 1440) : m)),
          }
        : d
    ),
  };
  const vote = make(applyPlayerCommand(richCoop, PLAYER_DYNASTY_ID, { type: "upgradeHome" }));

  const homeWorld: WorldState = {
    ...base,
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 360,
            // Moved up to the Upper Terrace; the old mill house is let out.
            manorPlotId: "manor_upper_patrician",
            homestead: {
              level: 2,
              rooms: [{ id: "kitchen", tier: 1 }],
              homeCondition: 78,
              winterCellarStocked: false,
              yardUpgrades: ["watch_kennel"],
              leasedPlotIds: ["manor_mill_house"],
            },
          }
        : d
    ),
  };
  const homestead = make(homeWorld);
  homestead.selectPlot("manor_upper_patrician");

  const landmark = make(createInitialWorld({ playerOrigin: "freeman" }));
  landmark.selectPlot("plot_guildhall");

  const founding = make(createInitialWorld({ playerOrigin: "freeman" }));
  founding.selectPlot("ws_vacant_upper");

  const working = make(patchYard(base, { slots: ["slot:bakery:stone_oven", null, null, null], visualState: "working" }));
  working.openWorkshop(FIXTURE_YARD_ID);

  const starved = make(patchYard(base, { rawStock: 0, finishedStock: 0, visualState: "starved_input" }));
  starved.openWorkshop(FIXTURE_YARD_ID);

  const masterWorld: WorldState = {
    ...patchYard(base, { slots: ["slot:bakery:stone_oven", null, null, "slot:bakery:mill_wheel"] }),
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 300,
            guildmarkRank: 3,
            guildmarkHonor: 64,
            members: d.members.map((m) => (m.isHead ? { ...m, guildRank: 2 } : m)),
          }
        : d
    ),
  };
  const master = make(masterWorld);
  master.openWorkshop(FIXTURE_YARD_ID);

  const rival = make(createInitialWorld({ playerOrigin: "freeman" }));
  rival.openWorkshop("wk_mill_smithy");

  // Give the player a merchant charter + trading house so orders & caravans are live in the gallery.
  const merch0 = createInitialWorld({ playerOrigin: "merchants" });
  const merchReady: WorldState = {
    ...merch0,
    dynasties: merch0.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            gold: 600,
            guildmarkRank: 2,
            cellarBatches: [{ id: "cellar:1:0", goodId: "ale", units: 4, laidAtMinute: 1, targetSeasons: 2, maturedSeasons: 1 }],
          }
        : d
    ),
    workshops: merch0.workshops.map((w) =>
      w.id === "wk_market_trading" ? { ...w, ownerDynastyId: PLAYER_DYNASTY_ID } : w
    ),
  };
  const ordered = applyPlayerCommand(merchReady, PLAYER_DYNASTY_ID, {
    type: "setSeasonalOrder",
    goodId: "grain",
    buySeason: "autumn",
    sellSeason: "spring",
    targetUnits: 6,
  });
  const seasons = make(ordered);
  seasons.openBook("seasons");

  const dispatched = stepWorld(
    applyPlayerCommand(ordered, PLAYER_DYNASTY_ID, {
      type: "dispatchCaravan",
      tradingHouseId: "wk_market_trading",
      cityId: "sonnvik",
      cargoGood: "ale",
      units: 5,
      armedGuard: true,
    }),
    2
  );
  const caravans = make(dispatched);
  caravans.openBook("caravans");

  // One charter broken, one smart supply route proposed, and an active blood vendetta.
  let pactsWorld: WorldState = {
    ...applyPlayerCommand(base, PLAYER_DYNASTY_ID, { type: "breakPact", pactId: "pact_iron_supply" }),
    vendettas: [{ id: "vd:1:0", aggrievedDynastyId: PLAYER_DYNASTY_ID, culpritDynastyId: "dyn_raven", startedAtMinute: 60 }],
  };
  pactsWorld = applyPlayerCommand(pactsWorld, PLAYER_DYNASTY_ID, {
    type: "proposePact",
    targetDynastyId: "dyn_bruno",
    collateralGold: 20,
    clause: {
      kind: "supply_route",
      supplierDynastyId: PLAYER_DYNASTY_ID,
      supplierWorkshopId: "wk_south_farmstead",
      buyerDynastyId: "dyn_bruno",
      buyerWorkshopId: "wk_mill_brewery",
      goodId: "grain",
      unitPriceGold: 5,
      minUnitsPerSeason: 4,
    },
  });
  const pacts = make(pactsWorld);
  pacts.openBook("pacts");

  // Sprint 03 lineage: an ancestor, two heirlooms, a tradition, and an open charter to House Bruno.
  const lineageWorld: WorldState = {
    ...base,
    dynasties: base.dynasties.map((d) =>
      d.id !== PLAYER_DYNASTY_ID
        ? d
        : {
            ...d,
            renown: 26,
            traditions: ["steel_stamp"],
            heirlooms: ["first_master_hammer", "elder_chain"],
            ancestors: [
              { id: "anc_player_grandsire", name: "Ostap", sex: "m", diedAtYear: 1418, ageAtDeath: 71, role: "master", guild: "craftsmen", guildRank: 3, traits: ["golden_hands"], wasHead: true },
            ],
            members: d.members.map((m) => (m.id === "mem_player_heir" ? { ...m, ageYears: 18 } : m)),
          }
    ),
  };
  const lineage = make(
    applyPlayerCommand(lineageWorld, PLAYER_DYNASTY_ID, {
      type: "proposeMarriage",
      targetDynastyId: "dyn_bruno",
      proposerMemberId: "mem_player_heir",
      targetMemberId: "mem_bruno_daughter",
      receivingDynastyId: PLAYER_DYNASTY_ID,
      dowryGold: 30,
    })
  );
  lineage.openBook("lineage");

  // A free house of civic rank II that backs Holtz among the yeomen and chairs the craftsmen.
  const free0 = createInitialWorld({ playerOrigin: "freeman" });
  const freeRanked: WorldState = {
    ...free0,
    dynasties: free0.dynasties.map((d) =>
      d.id !== PLAYER_DYNASTY_ID
        ? d
        : {
            ...d,
            servicePoints: 120,
            civicRank: 2,
            members: d.members.map((m) =>
              m.isHead ? { ...m, guild: "craftsmen", guildRank: 2 } : m.id === "mem_player_wife" ? { ...m, guild: "yeomen", guildRank: 1 } : m
            ),
          }
    ),
  };
  const voted = applyPlayerCommand(freeRanked, PLAYER_DYNASTY_ID, { type: "castGuildVote", guildId: "yeomen", candidateDynastyId: "dyn_holtz" });
  const coalitions = make({
    ...voted,
    coalitions: { ...voted.coalitions, craftsmen: { ...voted.coalitions.craftsmen, aldermanDynastyId: PLAYER_DYNASTY_ID } },
  });
  coalitions.openBook("coalitions");

  // Sprint 04 Magistrat, Civic Project & Court with sealed evidence and an open bench case.
  let magistratWorld: WorldState = {
    ...freeRanked,
    dynasties: freeRanked.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            renown: 45,
            ownEvidence: [
              {
                id: "ev:1:0",
                kind: "physician_seal",
                culpritDynastyId: "dyn_raven",
                victimDynastyId: PLAYER_DYNASTY_ID,
                fineGold: 65,
                issuedAtMinute: 120,
              },
            ],
          }
        : d
    ),
    courtCases: [
      {
        id: "case:1:0",
        evidenceId: "ev:0:0",
        kind: "counterfeit_mark",
        plaintiffDynastyId: "dyn_erasmus",
        culpritDynastyId: "dyn_goldscale",
        victimDynastyId: "dyn_bruno",
        fineGold: 60,
        status: "open",
        openedAtMinute: 100,
        closesAtMinute: 280,
        closedAtMinute: null,
        guiltyVotes: 1,
        dismissVotes: 0,
        voterDynastyIds: ["dyn_erasmus"],
      },
    ],
  };
  magistratWorld = applyPlayerCommand(magistratWorld, PLAYER_DYNASTY_ID, {
    type: "castMagistratVote",
    officeId: "peoples_tribune",
    candidateDynastyId: PLAYER_DYNASTY_ID,
  });
  const magistrat = make(magistratWorld);
  magistrat.openBook("magistrat");

  // Live 25-second Fair Blitz Auction with a bid on the board.
  const openedAuction = openFairAuction(base);
  const auctionWorld = applyPlayerCommand(openedAuction, "dyn_goldscale", {
    type: "placeAuctionBid",
    auctionId: openedAuction.activeAuction!.id,
    bidGold: 20,
  });
  const auction = make(auctionWorld);
  auction.openModal("auction");

  // Wharfside Syndicate with an operative in flight and scouted seasonal peril.
  let syndicateWorld: WorldState = {
    ...base,
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? { ...d, gold: 240, secretBag: { ...d.secretBag, smuggledGoods: 2, scoutedDisasterSeason: 0 } }
        : d
    ),
    districtWatches: ["mill_valley"],
  };
  syndicateWorld = applyPlayerCommand(syndicateWorld, PLAYER_DYNASTY_ID, {
    type: "launchSyndicateOp",
    opKind: "spy_ledger",
    approachRoute: "wharf_alley",
    targetDynastyId: "dyn_goldscale",
  });
  const syndicate = make(syndicateWorld);
  syndicate.openModal("syndicate");

  // 2v2 Co-op Book of Hours scene in live tactical play.
  let sceneWorld = applyPlayerCommand(richCoop, PLAYER_DYNASTY_ID, {
    type: "openBookScene",
    kind: "public_disputation",
    teamSize: 2,
    stakeGold: 15,
    opponentDynastyId: "dyn_goldscale",
  });
  sceneWorld = applyPlayerCommand(sceneWorld, `${PLAYER_DYNASTY_ID}:s2`, {
    type: "joinBookScene",
    sceneId: sceneWorld.activeScene!.id,
    side: "A",
  });
  const scenes = make(sceneWorld);
  scenes.openModal("scenes");

  // Year Folio on Aged Vellum.
  const folioWorld: WorldState = {
    ...base,
    yearFolios: [
      {
        year: 1,
        theme: base.yearTheme,
        burgomasterDynastyId: "dyn_goldscale",
        tribuneDynastyId: "dyn_erasmus",
        pactsSealedCount: 4,
        convictionsCount: 1,
        disasterSummary: [{ kind: "fire", targetDistrict: "market_suburb" }],
        leadingRenownDynastyId: PLAYER_DYNASTY_ID,
      },
    ],
  };
  const folio = make(folioWorld);
  folio.openModal("folio");

  // Outskirts Encounter choice modal for the viewer's house.
  const encounterWorld: WorldState = {
    ...base,
    dynasties: base.dynasties.map((d) =>
      d.id === PLAYER_DYNASTY_ID
        ? {
            ...d,
            pendingEncounter: {
              id: `enc_${PLAYER_DYNASTY_ID}_${base.minute}`,
              encounterId: "rare_mountain_root",
              memberId: d.members[0]?.id ?? "mem_player_head",
              activityKind: "forage_herbs",
              createdAtMinute: base.minute,
              expiresAtMinute: base.minute + 180,
            },
          }
        : d
    ),
  };
  const encounter = make(encounterWorld);
  encounter.openModal("encounter");

  // Sprint 05 Victory Triumph Folio across 8 dynasties in Nebelsteg.
  const vic0 = createInitialWorld({
    townId: "nebelsteg",
    houseCount: 8,
    victoryRule: { mode: "chronicle_years", targetYears: 3 },
  });
  const victoryWorld = stepWorld({ ...vic0, minute: 3 * DAYS_PER_YEAR * MINUTES_PER_DAY - 1 }, 1);
  const victory = make(victoryWorld);
  victory.openModal("victory");

  return {
    hud: make(auctionWorld),
    vote,
    homestead,
    landmark,
    founding,
    working,
    starved,
    master,
    rival,
    seasons,
    caravans,
    pacts,
    lineage,
    coalitions,
    magistrat,
    auction,
    syndicate,
    scenes,
    folio,
    encounter,
    victory,
  };
}
