import { existsSync, promises as fsp, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { options } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import {
  createInitialWorld,
  DAYS_PER_YEAR,
  MINUTES_PER_DAY,
  PLAYER_DYNASTY_ID,
  stepWorld,
  t,
  type Locale,
  type WorldState,
} from "@guildmark/core";
import { syncTownArtAssets } from "../townArtPlugin";
import { activeKinsman, deedStatus, plotWindow } from "../src/play";
import { viewerOf } from "../src/selectors";
import { TownEditor } from "../src/editor/TownEditor";
import { Gallery } from "../src/gallery/Gallery";
import { FOLEY_CUES, playFoley } from "../src/audio/foley";
import { getAudioSettings, toggleAudioMute, updateAudioSettings } from "../src/audio/audioBus";
import { PanelErrorBoundary } from "../src/kit/ErrorBoundary";
import { MemberPortrait } from "../src/kit/MemberPortrait";
import { WaxSeal } from "../src/kit/WaxSeal";
import { LedgerDock } from "../src/hud/LedgerDock";
import { RemoteStatusBanner } from "../src/hud/RemoteStatusBanner";
import { TopBar } from "../src/hud/TopBar";
import type { RemoteStatus } from "../src/store/types";
import { createAppStore, StoreContext } from "../src/store/store";
import { TitleLobby } from "../src/windows/TitleLobby";
import { DynastyBook } from "../src/windows/DynastyBook";
import { OutskirtsEncounterModal } from "../src/windows/OutskirtsEncounterModal";
import { VictoryFolioModal } from "../src/windows/VictoryFolioModal";
import { WorkshopInspector } from "../src/windows/WorkshopInspector";

const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(uiDir, "src");
const LOCALES: readonly Locale[] = ["uk", "en"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.(css|tsx?)$/.test(entry.name) ? [full] : [];
  });
}

/** Every font-size must be a `--fs-*` token or a literal of at least 12px. */
function fontViolations(text: string): string[] {
  const bad: string[] = [];
  const declaration = /(?:font-size|fontSize)\s*(?:=\s*\{?|:)\s*["'`]?([^;"'`,}\n]+)/g;
  for (const match of text.matchAll(declaration)) {
    const value = match[1].trim();
    if (/^var\(--fs-[a-z]+\)$/.test(value)) continue;
    const px = /^(\d+(?:\.\d+)?)(?:px)?$/.exec(value);
    if (!px || Number(px[1]) < 12) bad.push(match[0]);
  }
  // The `font:` shorthand can smuggle a size in; only `inherit` is allowed.
  for (const match of text.matchAll(/(?<![-\w])font\s*:\s*["'`]?([^;"'`}\n]+)/g)) {
    if (match[1].trim() !== "inherit") bad.push(match[0]);
  }
  for (const match of text.matchAll(/--fs-[a-z]+\s*:\s*([^;]+);/g)) {
    const px = /^(\d+(?:\.\d+)?)px$/.exec(match[1].trim());
    if (!px || Number(px[1]) < 12) bad.push(match[0]);
  }
  return bad;
}

describe("Guard 1: offline Cyrillic manuscript fonts", () => {
  it("index.html references no remote URL", () => {
    const html = readFileSync(path.join(uiDir, "index.html"), "utf8");
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|https?:\/\/|(?:href|src)=["']\/\//);
  });

  it.each(["cormorant-garamond", "eb-garamond", "inter"])("%s ships cyrillic woff2 files", (family) => {
    const files = path.join(uiDir, "node_modules", "@fontsource", family, "files");
    expect(existsSync(files)).toBe(true);
    expect(readdirSync(files).some((f) => /cyrillic.*\.woff2$/.test(f))).toBe(true);
  });

  it("imports every required weight locally", () => {
    const fonts = readFileSync(path.join(srcDir, "fonts.ts"), "utf8");
    const wanted = {
      "cormorant-garamond": ["600", "700", "600-italic"],
      "eb-garamond": ["400", "500", "600", "400-italic"],
      inter: ["400", "500", "600"],
    };
    for (const [family, weights] of Object.entries(wanted)) {
      for (const weight of weights) expect(fonts).toContain(`@fontsource/${family}/${weight}.css`);
    }
  });
});

describe("Guard 2: nothing under 12px", () => {
  it("the scanner catches the known ways of shrinking text", () => {
    for (const bad of [
      "font-size: 11px;",
      "font-size: 0.7rem;",
      "fontSize: 10",
      'fontSize="10"',
      "fontSize={11}",
      'font-size="9"',
      "font: 600 10px Inter;",
      "--fs-tiny: 10px;",
    ]) {
      expect(fontViolations(bad), bad).not.toEqual([]);
    }
    expect(fontViolations("font-size: var(--fs-aux); font: inherit; --fs-body: 13px;")).toEqual([]);
  });

  it("tokens declare the base scale and no source file goes below it", () => {
    const tokens = readFileSync(path.join(srcDir, "styles", "tokens.css"), "utf8");
    expect(tokens).toContain("--fs-body: 13px;");
    expect(tokens).toContain("--fs-aux: 12px;");
    const bad = sources(srcDir).flatMap((file) =>
      fontViolations(readFileSync(file, "utf8")).map((hit) => `${path.basename(file)}: ${hit}`)
    );
    expect(bad).toEqual([]);
  });
});

describe("Guard 3: rendered surfaces", () => {
  /** A house name typed with its prefix must never be prefixed twice. */
  const fixtureStore = (locale: Locale) =>
    createAppStore({
      locale,
      world: createInitialWorld({ playerHouseName: locale === "uk" ? "Дім Коваль" : "House Koval" }),
    });

  const sealWrapper = (html: string) => /^<div[^>]*>/.exec(html)![0];

  it.each(LOCALES)("WaxSeal keeps an identical 96px box (%s)", (locale) => {
    const sealed = render(<WaxSeal status="sealed" locale={locale} />);
    const broken = render(<WaxSeal status="broken" locale={locale} />);
    expect(sealWrapper(sealed)).toBe(sealWrapper(broken));
    for (const rule of ["width:96px", "height:96px", "min-width:96px", "flex:0 0 96px"]) {
      expect(sealWrapper(sealed)).toContain(rule);
    }
    expect(sealed).not.toBe(broken);
    expect(sealed + broken).not.toContain("<text");
  });

  it.each(LOCALES)("WorkshopInspector shows 4 slots and 4 strata (%s)", (locale) => {
    const store = fixtureStore(locale);
    store.openWorkshop("wk_mill_bakery");
    const html = render(
      <StoreContext.Provider value={store}>
        <WorkshopInspector />
      </StoreContext.Provider>
    );
    expect(html.match(/data-slot=/g)).toHaveLength(4);
    expect(html.match(/data-stratum=/g)).toHaveLength(4);
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it.each(LOCALES)("TitleLobby renders origin and co-op seat choices (%s)", (locale) => {
    const store = fixtureStore(locale);
    const html = render(
      <StoreContext.Provider value={store}>
        <TitleLobby />
      </StoreContext.Provider>
    );
    expect(html).toContain('data-origin="freeman"');
    expect(html).toContain('data-origin="yeomen"');
    expect(html).toContain('data-seats="4"');
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it.each(LOCALES)("DynastyBook pacts are Aged Vellum documents (%s)", (locale) => {
    const store = fixtureStore(locale);
    store.openBook("pacts");
    const html = render(
      <StoreContext.Provider value={store}>
        <DynastyBook />
      </StoreContext.Provider>
    );
    expect(html).toContain("vellum-doc");
    expect(html).toContain("gm-wax-seal");
    expect(html).toContain(locale === "uk" ? "Дім Коваль" : "House Koval");
    expect(html).not.toMatch(/Дім Дім|House House/);
  });

  it.each(LOCALES)("Gallery renders every Sprint 01 & Sprint 02 fixture (%s)", (locale) => {
    const html = render(
      <StoreContext.Provider value={fixtureStore(locale)}>
        <Gallery />
      </StoreContext.Provider>
    );
    expect(html).toContain("vellum-doc");
    expect(html).toContain('data-visual-state="working"');
    expect(html).toContain('data-visual-state="starved_input"');
    expect(html).toContain('data-seal="sealed"');
    expect(html).toContain('data-seal="broken"');
    expect(html).toContain("data-vote=");
    expect(html).toContain('data-window="homestead"');
    expect(html).toContain('data-window="landmark"');
    expect(html).toContain('data-window="founding"');
    expect(html).toContain("gm-spread");
    expect(html).toContain('data-city="kaiserstadt"');
    expect(html).not.toContain("gm-panel-error");
    expect(html).not.toMatch(/Дім Дім|House House|NaN|Infinity/);
  });

  it.each(LOCALES)("Gallery renders every Sprint 03 surface cleanly (%s)", (locale) => {
    const html = render(
      <StoreContext.Provider value={fixtureStore(locale)}>
        <Gallery />
      </StoreContext.Provider>
    );
    const count = (attr: string) => new Set(html.match(new RegExp(`${attr}="[^"]+"`, "g"))).size;
    expect(count("data-tradition")).toBe(9);
    expect(count("data-yard-upgrade")).toBe(4);
    expect(count("data-coalition")).toBe(3);
    expect(count("data-relation")).toBe(5);
    expect(count("data-contract")).toBe(3);
    for (const attr of ["data-member", "data-heirloom", "data-ancestor", "data-cellar-batch", "data-year-theme", "data-proposal", "data-lease"]) {
      expect(html, attr).toContain(`${attr}=`);
    }
    // The open charter is Aged Vellum flanked by two pledge seals.
    const charter = /<article class="vellum-doc gm-pact" data-proposal="[^"]+">([\s\S]*?)<\/article>/.exec(html)![1];
    expect(charter.match(/class="gm-wax-seal" style="width:96px;height:96px;min-width:96px;flex:0 0 96px"/g)).toHaveLength(2);
    expect(html).not.toContain("gm-panel-error");
    expect(html).not.toMatch(/Дім Дім|House House|NaN|Infinity/);
  });

  it.each(LOCALES)("TownEditor renders tools, heatmap and manor fairness (%s)", (locale) => {
    const html = render(
      <StoreContext.Provider value={fixtureStore(locale)}>
        <TownEditor />
      </StoreContext.Provider>
    );
    expect(html).toContain('data-window="editor"');
    expect(html).toContain('data-tool="add_spline"');
    expect(html).toContain('data-heatmap="true"');
    expect(html).toContain("data-manor-fairness=");
    expect(html).toMatch(/data-heat="(0|1)\.\d\d"/);
    expect(html).toContain(t("lobby.editor", locale));
    expect(fontViolations(html)).toEqual([]);
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it.each(LOCALES)("Gallery hosts the town editor stand (%s)", (locale) => {
    const html = render(
      <StoreContext.Provider value={fixtureStore(locale)}>
        <Gallery />
      </StoreContext.Provider>
    );
    expect(html).toContain('data-window="editor"');
    expect(html).toContain(t("gallery.editor", locale));
    expect(html).not.toContain("gm-panel-error");
  });

  it.each(LOCALES)("Sprint 03 rules: vacant manors open the homestead, mentoring needs a youth (%s)", (locale) => {
    const view = createAppStore({ locale, world: createInitialWorld() }).getState().worldView;
    expect(plotWindow(view, "manor_upper_patrician")).toBe("homestead");
    expect(plotWindow(view, "manor_upper_east")).toBeNull();
    const who = activeKinsman(view, null)!;
    const grown = { ...who, me: { ...who.me, members: who.me.members.map((m) => ({ ...m, ageYears: Math.max(m.ageYears, 16) })) } };
    expect(deedStatus(view, grown, "mentor_heir", {}, locale).blocker).toBe(t("act.no_youth", locale));
    expect(deedStatus(view, who, "mentor_heir", {}, locale).blocker).not.toBe(t("act.no_youth", locale));
  });

  it("PanelErrorBoundary isolates a throwing child", () => {
    const opts = options as unknown as { errorBoundaries?: boolean };
    const before = opts.errorBoundaries;
    opts.errorBoundaries = true;
    const Boom = (): never => {
      throw new Error("illumination");
    };
    const quiet = console.error;
    console.error = () => {};
    try {
      const html = render(
        <div>
          <PanelErrorBoundary locale="en">
            <Boom />
          </PanelErrorBoundary>
          <span>neighbour survives</span>
        </div>
      );
      expect(html).toContain("gm-panel-error");
      expect(html).toContain("safely closed");
      expect(html).toContain("neighbour survives");
    } finally {
      console.error = quiet;
      opts.errorBoundaries = before;
    }
  });
});

describe("standalone store", () => {
  it("is immutable, keeps the secret out of state and stays quiet on rejected commands", () => {
    const store = createAppStore();
    let calls = 0;
    store.subscribe(() => calls++);
    const first = store.getState();
    expect(JSON.stringify(first)).not.toContain('"secret"');
    expect(first.worldView.viewerDynastyId).toBe(PLAYER_DYNASTY_ID);

    expect(store.dispatchCommand({ type: "setPrice", workshopId: "wk_mill_smithy", priceGold: 5 })).toBe(false);
    expect(calls).toBe(0);

    expect(store.dispatchCommand({ type: "setPrice", workshopId: "wk_mill_bakery", priceGold: 7 })).toBe(true);
    expect(store.getState()).not.toBe(first);
    expect(first.worldView.workshops.find((w) => w.id === "wk_mill_bakery")!.priceGold).not.toBe(7);
    expect(calls).toBe(1);
    store.destroy();
  });

  it("binds to a complete desktop bridge and ignores the version-only preload", () => {
    const sent: unknown[] = [];
    const bridged = createAppStore({
      bridge: { version: "0.1.0", sendCommand: (c) => sent.push(c), onSnapshot: () => () => {} },
    });
    bridged.dispatchCommand({ type: "setPace", pace: 2 });
    expect(bridged.getState().connectionInfo.mode).toBe("desktop");
    expect(sent).toEqual([{ type: "setPace", pace: 2 }]);
    bridged.destroy();
    expect(createAppStore({ bridge: { version: "0.1.0" } }).getState().connectionInfo.mode).toBe("standalone");
  });

  it("shows the guest link state from the bridge, in both languages, and clears it on a new join", () => {
    let push: (status: RemoteStatus) => void = () => undefined;
    const store = createAppStore({
      bridge: { version: "0.1.0", sendCommand: () => {}, onSnapshot: () => () => {}, joinInvite: () => {}, onRemoteStatus: (l) => ((push = l), () => {}) },
    });
    expect(store.getState().remoteStatus).toBeNull();
    push("reconnecting");
    expect(store.getState().remoteStatus).toBe("reconnecting");
    push("connection_lost");
    expect(store.getState().remoteStatus).toBe("connection_lost");
    store.joinInvite(`guildmark://join/127.0.0.1:4100?t=${"a".repeat(32)}`);
    expect(store.getState().remoteStatus).toBeNull();
    store.destroy();
    expect(render(<RemoteStatusBanner status={null} locale="en" />)).toBe("");
    for (const locale of LOCALES) {
      for (const status of ["reconnecting", "connection_lost"] as const) {
        const html = render(<RemoteStatusBanner status={status} locale={locale} />);
        expect(html).toContain(`data-status="${status}"`);
        expect(html).toContain(t(`remote.${status}_hint`, locale).slice(0, 12));
      }
    }
  });

  it("keeps a running chronicle resumable from the title page", () => {
    const store = createAppStore({ bridge: null });
    expect(store.getState().hasActiveGame).toBe(false);
    store.startNewGame("Koval");
    store.setScreen("lobby");
    expect(store.getState().hasActiveGame).toBe(true);
    const html = render(
      <StoreContext.Provider value={store}>
        <TitleLobby />
      </StoreContext.Provider>
    );
    expect(html).toContain("data-resume");
    store.destroy();
  });

  it("accepts only well-formed invite links", () => {
    const store = createAppStore();
    expect(store.joinInvite("https://evil.example/join")).toBe("invalid");
    expect(store.joinInvite(`guildmark://join/127.0.0.1:4100?t=${"a".repeat(32)}`)).toBe("desktop_only");
  });

  it.each(LOCALES)("renders every Sprint 04 surface in #gallery cleanly and opens the Blitz Auction on plaza_market (%s)", (locale) => {
    const store = createAppStore({ locale, screen: "gallery" });
    const html = render(
      <StoreContext.Provider value={store}>
        <Gallery />
      </StoreContext.Provider>
    );
    expect(html).toContain('data-tab="magistrat"');
    expect(html).toContain('data-window="auction"');
    expect(html).toContain('data-window="syndicate"');
    expect(html).toContain('data-scouted-disaster=');
    expect(html).toContain('data-window="scenes"');
    expect(html).toContain('data-window="folio"');
    expect(html).toContain('data-charter-composer="true"');
    expect(html).toContain('data-status="connection_lost"');
    expect(html).not.toContain('"secret"');

    store.setScreen("game");
    store.selectPlot("plaza_market");
    expect(store.getState().activeModal).toBe("auction");
    store.closeOverlays();
    expect(store.getState().activeModal).toBeNull();
    store.destroy();
  });
});

describe("manual play ergonomics", () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const save = { slot: "quicksave", houseName: "Koval", year: 1, season: "spring" as const };
  const baseBridge = { version: "0.1.0", sendCommand: () => {}, onSnapshot: () => () => {} };

  it("saveGame writes through the bridge, refreshes the list and raises a notice", async () => {
    const written: string[] = [];
    const store = createAppStore({
      bridge: {
        ...baseBridge,
        saveGame: async (slot) => void written.push(slot),
        listSaves: async () => (written.length ? [save] : []),
      },
    });
    await flush();
    expect(store.getState().savedGames).toEqual([]);
    await expect(store.saveGame("quicksave")).resolves.toBe(true);
    expect(written).toEqual(["quicksave"]);
    expect(store.getState().savedGames).toEqual([save]);
    expect(store.getState().dockNotice).toBe("saved");
    store.destroy();
  });

  it.each([
    { saves: [save, { ...save, slot: "older" }], loaded: ["quicksave"], started: [] },
    { saves: [], loaded: [], started: ["Velmar"] },
  ])("autoStart resumes the newest save or founds Velmar (case %#)", async ({ saves, loaded, started }) => {
    const loads: string[] = [];
    const starts: string[] = [];
    const store = createAppStore({
      bridge: {
        ...baseBridge,
        autoStart: true,
        listSaves: async () => saves,
        loadGame: (slot) => void loads.push(slot),
        startGame: ({ houseName }) => void starts.push(houseName),
      },
    });
    await flush();
    expect(loads).toEqual(loaded);
    expect(starts).toEqual(started);
    expect(store.getState().screen).toBe("game");
    store.destroy();
  });
});

describe("Sprint 05 guards: illuminated portraits, victory folio, and 8-cue audio bus", () => {
  it("MemberPortrait renders youth/prime/elder/scar/regalia/memorial in an invariant Zero-CLS box without <text>", () => {
    const heraldry = { primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" as const };
    const youth = render(<MemberPortrait memberId="mem_a" name="Taras" sex="m" ageYears={18} heraldry={heraldry} size={56} />);
    const prime = render(
      <MemberPortrait
        memberId="mem_a"
        name="Taras"
        sex="m"
        ageYears={34}
        heraldry={heraldry}
        isHead
        conditions={[{ id: "battle_scar", appliedAtMinute: 0, expiresAtMinute: null }]}
        regalia="burgomaster"
        size={56}
      />
    );
    const elder = render(
      <MemberPortrait memberId="mem_a" name="Taras" sex="m" ageYears={64} heraldry={heraldry} memorial size={56} />
    );

    expect(youth).toContain('data-age-stage="youth"');
    expect(prime).toContain('data-age-stage="prime"');
    expect(prime).toContain('data-has-scar="true"');
    expect(prime).toContain('data-regalia="burgomaster"');
    expect(elder).toContain('data-age-stage="elder"');
    expect(elder).toContain('data-memorial="true"');
    for (const html of [youth, prime, elder]) {
      expect(html).toContain('style="width:56px;height:56px;min-width:56px;flex:0 0 56px"');
      expect(html).not.toContain("<text");
    }
    expect(youth).not.toBe(prime);
    expect(prime).not.toBe(elder);
  });

  it.each(LOCALES)("Gallery includes Sprint 05 portraits, victory folio, and audio controls cleanly (%s)", (locale) => {
    const store = createAppStore({ locale, screen: "gallery" });
    const html = render(
      <StoreContext.Provider value={store}>
        <Gallery />
      </StoreContext.Provider>
    );
    expect(html).toContain('data-age-stage="youth"');
    expect(html).toContain('data-age-stage="prime"');
    expect(html).toContain('data-age-stage="elder"');
    expect(html).toContain('data-has-scar="true"');
    expect(html).toContain('data-regalia="burgomaster"');
    expect(html).toContain('data-window="victory"');
    expect(html).toContain("data-victory-standings");
    expect(html).toContain('data-audio-mute="true"');
    expect(fontViolations(html)).toEqual([]);
    expect(html).not.toContain("gm-panel-error");
    store.destroy();
  });

  it("audioBus clamps channel volumes, toggles mute cleanly, and handles all 8 foley cues without AudioContext", () => {
    const updated = updateAudioSettings({ master: 2.5, ambience: -0.2, foley: 0.65, muted: false });
    expect(updated).toEqual({ master: 1, ambience: 0, foley: 0.65, muted: false });
    const toggled = toggleAudioMute();
    expect(toggled.muted).toBe(true);
    expect(getAudioSettings().muted).toBe(true);
    toggleAudioMute();
    expect(FOLEY_CUES).toHaveLength(8);
    for (const cue of FOLEY_CUES) {
      expect(() => playFoley(cue)).not.toThrow();
    }
  });

  it.each(LOCALES)(
    "renders Outskirts Encounter gallery stand, live HUD pills, and in-progress vs sealed Victory Folio (%s)",
    (locale) => {
      const galleryStore = createAppStore({ locale, screen: "gallery" });
      const galleryHtml = render(
        <StoreContext.Provider value={galleryStore}>
          <Gallery />
        </StoreContext.Provider>
      );
      expect(galleryHtml).toContain('data-window="outskirts-encounter"');
      expect(galleryHtml).toContain(t("gallery.encounter", locale));
      galleryStore.destroy();

      const endlessStore = createAppStore({
        locale,
        world: createInitialWorld({ victoryRule: { mode: "endless" } }),
      });
      const endlessBar = render(
        <StoreContext.Provider value={endlessStore}>
          <TopBar />
        </StoreContext.Provider>
      );
      expect(endlessBar).not.toContain("data-open-encounter");
      expect(endlessBar).not.toContain("data-open-chronicle-progress");
      expect(endlessBar).not.toContain("data-open-victory");
      endlessStore.destroy();

      const raceStore = createAppStore({
        locale,
        world: createInitialWorld({ victoryRule: { mode: "ascendancy_race" } }),
      });
      const raceModal = render(
        <StoreContext.Provider value={raceStore}>
          <VictoryFolioModal />
        </StoreContext.Provider>
      );
      expect(raceModal).toContain('data-victory-state="in_progress"');
      expect(raceModal).toContain("150");
      expect(raceModal).toContain("2500");
      raceStore.destroy();

      const timed0 = createInitialWorld({
        townId: "nebelsteg",
        victoryRule: { mode: "chronicle_years", targetYears: 3 },
      });
      const withEncounter: WorldState = {
        ...timed0,
        dynasties: timed0.dynasties.map((d) =>
          d.id === PLAYER_DYNASTY_ID
            ? {
                ...d,
                pendingEncounter: {
                  id: `enc_${PLAYER_DYNASTY_ID}_${timed0.minute}`,
                  encounterId: "wounded_courier",
                  memberId: d.members[0]!.id,
                  activityKind: "woodcut_fuel",
                  createdAtMinute: timed0.minute,
                  expiresAtMinute: timed0.minute + 120,
                },
              }
            : d
        ),
      };
      const progressStore = createAppStore({ locale, world: withEncounter });
      const progressBar = render(
        <StoreContext.Provider value={progressStore}>
          <TopBar />
        </StoreContext.Provider>
      );
      expect(progressBar).toContain('data-open-encounter="true"');
      expect(progressBar).toContain('data-open-chronicle-progress="true"');
      expect(progressBar).not.toContain("data-open-victory");

      const progressModal = render(
        <StoreContext.Provider value={progressStore}>
          <VictoryFolioModal />
        </StoreContext.Provider>
      );
      expect(progressModal).toContain('data-victory-state="in_progress"');
      expect(progressModal).toContain('data-standing-viewer="true"');
      expect(progressModal).toContain(t("victory.standings_title", locale));
      expect(progressModal).not.toContain("vellum-doc");
      expect(progressModal).not.toContain("data-continue-chronicle");
      expect(fontViolations(progressBar + progressModal)).toEqual([]);
      progressStore.destroy();

      const sealedWorld = stepWorld({ ...timed0, minute: 3 * DAYS_PER_YEAR * MINUTES_PER_DAY - 1 }, 1);
      const sealedStore = createAppStore({ locale, world: sealedWorld });
      const sealedBar = render(
        <StoreContext.Provider value={sealedStore}>
          <TopBar />
        </StoreContext.Provider>
      );
      expect(sealedBar).toContain('data-open-victory="true"');
      expect(sealedBar).not.toContain("data-open-chronicle-progress");

      const sealedModal = render(
        <StoreContext.Provider value={sealedStore}>
          <VictoryFolioModal />
        </StoreContext.Provider>
      );
      expect(sealedModal).toContain('data-victory-state="sealed"');
      expect(sealedModal).toContain("vellum-doc");
      expect(sealedModal).toContain("gm-wax-seal");
      expect(sealedModal).toContain("data-continue-chronicle");

      expect(sealedStore.dispatchCommand({ type: "continueAfterVictory" })).toBe(true);
      const continuedModal = render(
        <StoreContext.Provider value={sealedStore}>
          <VictoryFolioModal />
        </StoreContext.Provider>
      );
      expect(continuedModal).toContain('data-victory-state="sealed"');
      expect(continuedModal).toContain('data-continued-free-play="true"');
      expect(continuedModal).toContain(t("victory.continued_note", locale));
      expect(continuedModal).not.toContain("data-continue-chronicle");
      expect(fontViolations(sealedModal + continuedModal)).toEqual([]);
      expect(sealedModal + continuedModal).not.toMatch(/NaN|Infinity/);
      sealedStore.destroy();
    }
  );

  it("supports reopening, dismissing, and resolving an active Outskirts Encounter via store modals", () => {
    const base = createInitialWorld({ playerOrigin: "freeman" });
    const encounterId = `enc_${PLAYER_DYNASTY_ID}_${base.minute}`;
    const world: WorldState = {
      ...base,
      dynasties: base.dynasties.map((d) =>
        d.id === PLAYER_DYNASTY_ID
          ? {
              ...d,
              pendingEncounter: {
                id: encounterId,
                encounterId: "rare_mountain_root",
                memberId: d.members[0]!.id,
                activityKind: "forage_herbs",
                createdAtMinute: base.minute,
                expiresAtMinute: base.minute + 120,
              },
            }
          : d
      ),
    };
    const store = createAppStore({ locale: "en", screen: "game", world });
    store.openModal("encounter");
    expect(store.getState().activeModal).toBe("encounter");
    const modalHtml = render(
      <StoreContext.Provider value={store}>
        <OutskirtsEncounterModal />
      </StoreContext.Provider>
    );
    expect(modalHtml).toContain('data-window="outskirts-encounter"');
    expect(modalHtml).toContain('data-encounter="rare_mountain_root"');

    store.closeOverlays();
    expect(store.getState().activeModal).toBeNull();
    expect(viewerOf(store.getState().worldView)?.ownEncounter?.id).toBe(encounterId);

    store.openModal("encounter");
    expect(store.getState().activeModal).toBe("encounter");

    expect(store.dispatchCommand({ type: "chooseOutskirtsEncounter", encounterId, choice: "careful" })).toBe(true);
    expect(viewerOf(store.getState().worldView)?.ownEncounter).toBeNull();
    store.closeOverlays();
    expect(store.getState().activeModal).toBeNull();
    store.destroy();
  });

  it.each(LOCALES)(
    "disables host-only controls for remote guests and exposes 16-seat rival co-op options (%s)",
    async (locale) => {
      const saveCalls: string[] = [];
      const startedPayloads: unknown[] = [];
      const sealedWorld = stepWorld(
        {
          ...createInitialWorld({ victoryRule: { mode: "chronicle_years", targetYears: 3 } }),
          minute: 3 * DAYS_PER_YEAR * MINUTES_PER_DAY - 1,
        },
        1
      );
      const guestStore = createAppStore({
        locale,
        world: sealedWorld,
        bridge: {
          version: "0.1.0",
          sendCommand: () => {},
          onSnapshot: () => () => {},
          joinInvite: () => {},
          saveGame: async (slot) => void saveCalls.push(slot),
          startGame: (payload) => void startedPayloads.push(payload),
        },
      });
      guestStore.joinInvite(`guildmark://join/127.0.0.1:4100?t=${"b".repeat(32)}`);
      expect(guestStore.getState().isGuest).toBe(true);
      await expect(guestStore.saveGame("quicksave")).resolves.toBe(false);
      expect(saveCalls).toEqual([]);

      const barHtml = render(
        <StoreContext.Provider value={guestStore}>
          <TopBar />
        </StoreContext.Provider>
      );
      expect(barHtml).toContain('data-host-only="true"');
      expect(barHtml).toContain("disabled");
      expect(barHtml).toContain(t("hud.host_only_pace", locale));

      const dockHtml = render(
        <StoreContext.Provider value={guestStore}>
          <LedgerDock />
        </StoreContext.Provider>
      );
      expect(dockHtml).toContain('data-host-only="true"');
      expect(dockHtml).toContain(t("dock.host_only_save", locale));

      const victoryHtml = render(
        <StoreContext.Provider value={guestStore}>
          <VictoryFolioModal />
        </StoreContext.Provider>
      );
      expect(victoryHtml).toContain('data-victory-guest-wait="true"');
      expect(victoryHtml).toContain(t("victory.awaiting_host", locale));
      expect(victoryHtml).not.toContain("data-continue-chronicle");

      const lobbyHtml = render(
        <StoreContext.Provider value={guestStore}>
          <TitleLobby />
        </StoreContext.Provider>
      );
      expect(lobbyHtml).toContain('data-rival-seats="2"');
      expect(lobbyHtml).toContain("dyn_goldscale:s2");
      expect(fontViolations(barHtml + dockHtml + victoryHtml + lobbyHtml)).toEqual([]);

      guestStore.startNewGame("Velmar", "yeomen", 4, "nebelsteg", 8, { mode: "endless" }, 2);
      expect(guestStore.getState().isGuest).toBe(false);
      expect(startedPayloads).toEqual([
        {
          houseName: "Velmar",
          origin: "yeomen",
          houseSeatCount: 4,
          townId: "nebelsteg",
          houseCount: 8,
          seatsPerRivalHouse: 2,
          victoryRule: { mode: "endless" },
        },
      ]);
      guestStore.destroy();
    }
  );

  it("syncTownArtAssets copies optional 4K town plates into dist/assets/towns without failing when absent", async () => {
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-ui-art-"));
    try {
      expect(await syncTownArtAssets(path.join(tmp, "missing"), path.join(tmp, "out"))).toBe(0);
      const srcKronburg = path.join(tmp, "assets", "towns", "kronburg");
      const outTowns = path.join(tmp, "dist", "assets", "towns");
      await fsp.mkdir(srcKronburg, { recursive: true });
      await fsp.writeFile(path.join(srcKronburg, "spring.webp"), Buffer.from("RIFF0000WEBP"));
      await fsp.writeFile(path.join(srcKronburg, "notes.txt"), "ignore");
      const count = await syncTownArtAssets(path.join(tmp, "assets", "towns"), outTowns);
      expect(count).toBe(1);
      expect(existsSync(path.join(outTowns, "kronburg", "spring.webp"))).toBe(true);
      expect(existsSync(path.join(outTowns, "kronburg", "notes.txt"))).toBe(false);
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });
});

