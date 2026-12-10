import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand,
  computeWatchPatrolsForView,
  createInitialWorld,
  findWalkRoute,
  HOMESTEAD_YARD_IDS,
  KRONBURG_TOWN,
  startTravel,
  viewFor,
  YARD_SLOT_OPTIONS,
  type HeraldrySigil,
  type HomeLevel,
  type WorkshopKind,
} from "@guildmark/core";
import type { Graphics, Texture } from "pixi.js";
// Deep imports only: the barrel pulls pixi.js, which needs a DOM.
import { Camera2D, CameraTransform } from "../src/Camera2D";
import { SaleTracker } from "../src/SaleTracker";
import { TickClock } from "../src/TickClock";
import {
  beginCrossfade,
  probeTownArt,
  stepCrossfade,
  townSeasonCanvasUrl,
  townWindowMaskUrl,
} from "../src/assets/townArtLoader";
import { drawShield } from "../src/sprites/heraldry";
import { drawLeaseSign, drawManorYardUpgrade } from "../src/sprites/manorProps";
import { drawHero, drawOperative } from "../src/sprites/pawnArt";
import { pawnTarget } from "../src/sprites/pawnMotion";
import { roadCaravans, wheelTurn } from "../src/sprites/caravanMotion";
import { drawBuilding } from "../src/sprites/silhouettes";
import { AUCTION_PAVILION_SPOT, drawAuctionPavilion, drawSupplyWagon } from "../src/sprites/sprint04Props";
import { conditionBadge, isHearthSmoking, pawnMark, slotPropStyle, viewerPawnOf } from "../src/sprites/visualState";
import { drawCounterWares, drawCourtyard, drawYardSlot } from "../src/sprites/yardProps";

const makeTransform = () => {
  const t = new CameraTransform(2400, 1600);
  t.setViewport(800, 600);
  t.centerOn({ x: 1200, y: 800 }, 1);
  return t;
};

function makeCamera() {
  const clicks: { x: number; y: number }[] = [];
  const hovers: unknown[] = [];
  let drags = 0;
  const camera = new Camera2D({
    worldWidth: 2400,
    worldHeight: 1600,
    onWorldClick: (p) => clicks.push(p),
    onWorldHover: (p) => hovers.push(p),
    onDragEnd: () => drags++,
  });
  camera.setViewport(800, 600);
  camera.centerOn({ x: 1200, y: 800 }, 1);
  return { camera, clicks, hovers, drags: () => drags };
}

describe("CameraTransform", () => {
  it("round-trips world <-> screen", () => {
    const t = makeTransform();
    t.zoomAt({ x: 123, y: 456 }, 1.7);
    const world = { x: 1033.25, y: 721.5 };
    const back = t.screenToWorld(t.worldToScreen(world));
    expect(back.x).toBeCloseTo(world.x, 9);
    expect(back.y).toBeCloseTo(world.y, 9);
  });

  it("centers the requested world point in the viewport", () => {
    const s = makeTransform().worldToScreen({ x: 1200, y: 800 });
    expect(s).toEqual({ x: 400, y: 300 });
  });

  it("clamps zoom to [0.45, 2.25]", () => {
    const t = makeTransform();
    t.zoomAt({ x: 400, y: 300 }, 99);
    expect(t.zoom).toBe(2.25);
    t.zoomAt({ x: 400, y: 300 }, 0.001);
    expect(t.zoom).toBe(0.45);
  });

  it("clamps panning to the map bounds plus margin", () => {
    const t = makeTransform();
    t.panBy(1e6, 1e6);
    t.clamp();
    const topLeft = t.screenToWorld({ x: 0, y: 0 });
    expect(topLeft.x).toBeCloseTo(-t.margin, 6);
    expect(topLeft.y).toBeCloseTo(-t.margin, 6);
    t.panBy(-1e7, -1e7);
    t.clamp();
    const bottomRight = t.screenToWorld({ x: 800, y: 600 });
    expect(bottomRight.x).toBeCloseTo(2400 + t.margin, 6);
    expect(bottomRight.y).toBeCloseTo(1600 + t.margin, 6);
  });

  it("centers the map on an axis where it is smaller than the viewport", () => {
    const t = new CameraTransform(2400, 1600);
    t.setViewport(1920, 1080);
    t.zoomAt({ x: 0, y: 0 }, 0.45);
    t.panBy(500, 0);
    t.clamp();
    expect(t.worldToScreen({ x: 1200, y: 800 }).x).toBeCloseTo(960, 6);
  });
});

describe("Camera2D controller", () => {
  it("keeps the world point under the cursor fixed through a smooth wheel zoom", () => {
    const { camera } = makeCamera();
    const cursor = { x: 430, y: 280 };
    const before = camera.transform.screenToWorld(cursor);
    for (const deltaY of [-240, 120]) {
      camera.wheel(cursor, deltaY);
      for (let i = 0; i < 90; i++) {
        camera.update(1 / 60);
        const now = camera.transform.screenToWorld(cursor);
        expect(Math.abs(now.x - before.x)).toBeLessThan(1e-4);
        expect(Math.abs(now.y - before.y)).toBeLessThan(1e-4);
      }
    }
    expect(camera.transform.zoom).not.toBe(1);
  });

  it("treats < 6px of primary-button travel as a click", () => {
    const { camera, clicks, drags } = makeCamera();
    camera.pointerDown(1, { x: 400, y: 300 }, 0, 0);
    camera.pointerMove(1, { x: 403, y: 302 }, 10);
    camera.pointerUp(1, { x: 403, y: 302 }, 20);
    expect(clicks).toHaveLength(1);
    expect(drags()).toBe(0);
  });

  it("pans without clicking once travel reaches 6px, even if the pointer returns", () => {
    const { camera, clicks, drags } = makeCamera();
    camera.pointerDown(1, { x: 400, y: 300 }, 0, 0);
    camera.pointerMove(1, { x: 460, y: 300 }, 10);
    expect(camera.transform.screenToWorld({ x: 400, y: 300 }).x).toBeCloseTo(1140, 6);
    camera.pointerMove(1, { x: 400, y: 300 }, 20);
    camera.pointerUp(1, { x: 400, y: 300 }, 30);
    expect(clicks).toHaveLength(0);
    expect(drags()).toBe(1);
  });

  it("never clicks on a secondary button or a cancelled pointer", () => {
    const { camera, clicks, drags } = makeCamera();
    camera.pointerDown(1, { x: 10, y: 10 }, 2, 0);
    camera.pointerUp(1, { x: 10, y: 10 }, 5);
    camera.pointerDown(2, { x: 10, y: 10 }, 0, 10);
    camera.pointerCancel(2);
    expect(clicks).toHaveLength(0);
    expect(drags()).toBe(2);
  });

  it("reports hover only while not dragging", () => {
    const { camera, hovers } = makeCamera();
    camera.pointerMove(1, { x: 50, y: 50 }, 0);
    expect(hovers).toHaveLength(1);
    camera.pointerDown(1, { x: 50, y: 50 }, 0, 1);
    camera.pointerMove(1, { x: 150, y: 50 }, 2);
    camera.pointerMove(1, { x: 190, y: 50 }, 3);
    // Starting a pan clears the preview once; no points are reported while dragging.
    expect(hovers.slice(1)).toEqual([null]);
  });

  it("glides after a flick, damps to rest, and stays still after a held release", () => {
    const { camera } = makeCamera();
    camera.pointerDown(1, { x: 400, y: 300 }, 0, 0);
    camera.pointerMove(1, { x: 440, y: 300 }, 16);
    camera.pointerUp(1, { x: 440, y: 300 }, 20);
    const released = camera.transform.offsetX;
    camera.update(0.05);
    expect(camera.transform.offsetX).toBeGreaterThan(released);
    for (let i = 0; i < 300; i++) camera.update(1 / 60);
    const rest = camera.transform.offsetX;
    camera.update(1 / 60);
    expect(camera.transform.offsetX).toBe(rest);

    camera.pointerDown(1, { x: 400, y: 300 }, 0, 1000);
    camera.pointerMove(1, { x: 440, y: 300 }, 1016);
    camera.pointerUp(1, { x: 440, y: 300 }, 1600);
    const held = camera.transform.offsetX;
    camera.update(0.05);
    expect(camera.transform.offsetX).toBe(held);
  });
});

describe("frame interpolation", () => {
  it("TickClock extrapolates at most one tick and freezes when paused", () => {
    const clock = new TickClock();
    clock.observe(360, 1, 0);
    clock.observe(361, 1, 400);
    expect(clock.leadMinutes(600)).toBeCloseTo(0.5, 6);
    expect(clock.leadMinutes(99_999)).toBe(1);
    clock.observe(361, 0, 700);
    expect(clock.leadMinutes(99_999)).toBe(0);
  });

  it("pawnTarget advances along the route between ticks", () => {
    const [a, b] = KRONBURG_TOWN.plots.filter((p) => p.kind === "manor");
    const travel = startTravel(findWalkRoute(KRONBURG_TOWN, a.doorway, b.doorway));
    expect(pawnTarget(travel.position, travel, 0)).toEqual(travel.position);
    expect(pawnTarget(travel.position, travel, 0.5)).not.toEqual(travel.position);
    expect(pawnTarget(a.doorway, null, 0.5)).toEqual(a.doorway);
  });

  it("SaleTracker ignores history on first load and reports each new sale once", () => {
    const sale = (id: string) => ({ id, minute: 1, workshopId: "wk", buyerId: "c", stratum: "folk" as const, goldPaid: 4 });
    const tracker = new SaleTracker();
    expect(tracker.collect([sale("a")])).toEqual([]);
    expect(tracker.collect([sale("a"), sale("b")]).map((s) => s.id)).toEqual(["b"]);
    expect(tracker.collect([sale("b")])).toEqual([]);
    tracker.reset();
    expect(tracker.collect([sale("c")])).toEqual([]);
  });
});

/** Records draw calls, so silhouettes can be compared without pixi.js. */
function sketch(draw: (g: Graphics) => void): string {
  const calls: string[] = [];
  const g: object = new Proxy(
    {},
    {
      get: (_t, name) => (...args: unknown[]) => {
        calls.push(`${String(name)}${JSON.stringify(args)}`);
        return g;
      },
    }
  );
  draw(g as Graphics);
  return calls.join(";");
}

const plotOfKind = (kind: string) => KRONBURG_TOWN.plots.find((p) => p.kind === kind)!;
const WORKSHOP_KINDS = [...new Set(YARD_SLOT_OPTIONS.map((o) => o.workshopKind))] as WorkshopKind[];

describe("homestead and enterprise silhouettes", () => {
  const manor = plotOfKind("manor");
  const home = (level: HomeLevel, condition = 100) => {
    let windows = 0;
    const art = sketch((g) => (windows = drawBuilding(g, manor, 0, level, condition).windows.length));
    return { art, windows };
  };

  it("draws four distinct home tiers with growing facades", () => {
    const tiers = ([1, 2, 3, 4] as const).map((l) => home(l));
    expect(new Set(tiers.map((t) => t.art)).size).toBe(4);
    expect(tiers.slice(0, 3).map((t) => t.windows)).toEqual([1, 2, 4]);
    expect(tiers[3].windows).toBeGreaterThan(4);
  });

  it("marks wear only below the sound-home threshold", () => {
    for (const level of [1, 2, 3, 4] as const) {
      expect(home(level, 70).art).toBe(home(level, 100).art);
      expect(home(level, 69).art).not.toBe(home(level, 70).art);
    }
  });

  it("draws ten distinct enterprises and counter wares", () => {
    const plot = plotOfKind("workshop");
    expect(WORKSHOP_KINDS).toHaveLength(10);
    const houses = WORKSHOP_KINDS.map((k) => sketch((g) => drawBuilding(g, plot, 0, 1, 100, k)));
    expect(new Set(houses).size).toBe(10);
    const wares = WORKSHOP_KINDS.map((k) => sketch((g) => drawCounterWares(g, { x: 0, y: 0 }, k, 5, 10)));
    expect(new Set(wares).size).toBe(10);
  });

  it("leaves a vacant workshop plot unbuilt and staked out", () => {
    const plot = plotOfKind("workshop");
    const anchors = drawBuilding({} as Graphics, plot, 0, 1, 100, null);
    expect(anchors.windows).toEqual([]);
    expect(anchors.chimney).toBeNull();
    expect(sketch((g) => drawCourtyard(g, plot, 0, true))).not.toBe(sketch((g) => drawCourtyard(g, plot, 0, false)));
  });

  it("maps every catalog option to its prop style and draws each style differently", () => {
    for (const o of YARD_SLOT_OPTIONS) expect(slotPropStyle(o.id, o.slotIndex)).toBe(o.propStyle);
    expect(slotPropStyle("slot:nope", 0)).toBeNull();
    expect(slotPropStyle("slot:nope", 3)).toBe("master_crest");
    const styles = [...new Map(YARD_SLOT_OPTIONS.map((o) => [o.propStyle, o])).values()];
    // Same kind, anchor and slot: only the prop style may change the picture.
    const art = styles.map((o) => sketch((g) => drawYardSlot(g, { x: 0, y: 0 }, "bakery", o.id, 0)));
    expect(styles).toHaveLength(14);
    expect(new Set(art).size).toBe(14);
    const wheel = YARD_SLOT_OPTIONS.find((o) => o.propStyle === "wheel" && o.slotIndex === 3)!;
    const at = (slot: 1 | 3) => sketch((g) => drawYardSlot(g, { x: 0, y: 0 }, wheel.workshopKind, wheel.id, slot));
    expect(at(3)).not.toBe(at(1));
  });
});

describe("manor estates and heraldry", () => {
  const manor = plotOfKind("manor");
  const crest = { primaryHex: "#6b2d1f", accentHex: "#e0c47a", sigil: "scroll" as const };

  it("draws four distinct courtyard upgrades without wiping the shared yard layer", () => {
    const art = HOMESTEAD_YARD_IDS.map((id) => sketch((g) => drawManorYardUpgrade(g, { x: 0, y: 0 }, id, crest)));
    expect(new Set(art).size).toBe(4);
    for (const a of art) {
      expect(a).not.toBe("");
      expect(a).not.toContain("clear[");
    }
    const wall = (h: typeof crest | null) => sketch((g) => drawManorYardUpgrade(g, { x: 0, y: 0 }, "heraldic_wall", h));
    expect(wall(null)).not.toBe(wall(crest));
  });

  it("gives every sigil its own shield, one per rival house", () => {
    const sigils: HeraldrySigil[] = ["anvil", "scales", "wheatsheaf", "raven", "scroll"];
    expect(new Set(sigils.map((sigil) => sketch((g) => drawShield({ ...crest, sigil }, g)))).size).toBe(5);
    const rivals = createInitialWorld({ secret: 1 }).dynasties.filter((d) => d.isBot);
    expect(new Set(rivals.map((d) => d.heraldry.sigil)).size).toBe(5);
  });

  it("stakes out a vacant manor and hangs a sign on a leased one", () => {
    const art = (occupancy: "home" | "vacant") => sketch((g) => drawBuilding(g, manor, 0, 2, 100, null, occupancy));
    expect(art("vacant")).toBe("");
    expect(art("home")).not.toBe("");
    const anchors = drawBuilding({} as Graphics, manor, 0, 2, 100, null, "vacant");
    expect(anchors).toMatchObject({ windows: [], chimney: null });
    expect(sketch((g) => drawCourtyard(g, manor, 0, true))).not.toBe(sketch((g) => drawCourtyard(g, manor, 0, false)));
    expect(sketch((g) => drawLeaseSign(g))).not.toBe("");
  });
});

describe("family pawns and caravans", () => {
  const world = createInitialWorld({ secret: 1 });
  const view = viewFor(world, world.dynasties[0].id);

  it("marks the viewer's seat pawn, its housemates, and no rivals", () => {
    const mine = view.dynasties.find((d) => d.isViewer)!;
    const rival = view.dynasties.find((d) => !d.isViewer)!;
    const partner = { ...mine.hero, memberId: "mem_partner" };
    const seated = { ...view, viewerMemberId: "mem_partner", dynasties: [{ ...mine, pawns: [mine.hero, partner] }, rival] };
    expect(pawnMark(seated, seated.dynasties[0], partner)).toBe("self");
    expect(pawnMark(seated, seated.dynasties[0], mine.hero)).toBe("partner");
    expect(pawnMark(seated, rival, rival.hero)).toBe("none");
    expect(viewerPawnOf(seated)?.pawn).toBe(partner);
    const unseated = { ...seated, viewerMemberId: null };
    expect(pawnMark(unseated, unseated.dynasties[0], mine.hero)).toBe("self");
    expect(viewerPawnOf({ ...view, dynasties: [rival] })).toBeNull();
  });

  it("badges affliction over fatigue over boon", () => {
    const c = (...ids: ("fever" | "wounded" | "tired" | "blessed")[]) =>
      conditionBadge(ids.map((id) => ({ id, appliedAtMinute: 0, expiresAtMinute: null })));
    expect(c()).toBeNull();
    expect(c("blessed", "tired", "fever")).toBe("affliction");
    expect(c("wounded")).toBe("affliction");
    expect(c("blessed", "tired")).toBe("fatigue");
    expect(c("blessed")).toBe("boon");
  });

  it("smokes the home hearth in the evening, at supper, or with a stocked cellar", () => {
    const house = view.dynasties[0];
    const noon = 12 * 60;
    expect(isHearthSmoking(house, noon)).toBe(false);
    expect(isHearthSmoking(house, 19 * 60)).toBe(true);
    expect(isHearthSmoking({ ...house, pawns: [{ ...house.hero, busyWith: "family_supper" }] }, noon)).toBe(true);
    expect(isHearthSmoking({ ...house, homestead: { ...house.homestead, winterCellarStocked: true } }, noon)).toBe(true);
  });

  it("shows only caravans on the road and interpolates them down the Imperial Gate road in Y order", () => {
    const road = KRONBURG_TOWN.splines.find((s) => s.id === "sp_imperial_gate_road")!;
    const [from, to] = [road.controlPoints[0], road.controlPoints[road.controlPoints.length - 1]];
    const travel = startTravel(findWalkRoute(KRONBURG_TOWN, from, to));
    const ys = [0, 0.5, 1, 2].map((lead) => pawnTarget(travel.position, travel, lead).y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(ys[3]).toBeGreaterThan(ys[0]);

    const phases = ["departing_to_gate", "abroad", "returning_from_gate"] as const;
    const caravans = phases.map((phase) => ({ id: phase, phase }));
    expect(roadCaravans(caravans).map((c) => c.id)).toEqual(["departing_to_gate", "returning_from_gate"]);
    expect(wheelTurn({ x: 0, y: 0 }, { x: 9, y: 0 }, 9)).toBeCloseTo(1, 9);
    expect(wheelTurn({ x: 0, y: 0 }, { x: 900, y: 0 }, 9)).toBe(0);
  });

  it("renders paired-heraldry supply carts, cloaked own operatives, synced watch lanterns, and the auction pavilion", () => {
    const [houseA, houseB] = world.dynasties;
    const supplyA = sketch((g) => drawSupplyWagon(g, houseA.heraldry, houseB.heraldry));
    const supplyB = sketch((g) => drawSupplyWagon(g, houseB.heraldry, houseA.heraldry));
    expect(supplyA).not.toBe("");
    expect(supplyA).not.toBe(supplyB);

    const operativeArt = sketch((g) => drawOperative(g, houseA.heraldry));
    const heroArt = sketch((g) => drawHero(g, houseA.heraldry));
    expect(operativeArt).not.toBe("");
    expect(operativeArt).not.toBe(heroArt);

    const pavilionArt = sketch((g) => drawAuctionPavilion(g));
    expect(pavilionArt).not.toBe("");
    expect(AUCTION_PAVILION_SPOT.y).toBeGreaterThan(1000);

    // Watch lanterns shift immediately with the Captain's patrol district and funded district watches.
    const subWatch = computeWatchPatrolsForView(1380, "market_suburb", []);
    const upWatch = computeWatchPatrolsForView(1380, "upper_terrace", []);
    const funded = computeWatchPatrolsForView(1380, "upper_terrace", ["mill_valley"]);
    expect(subWatch).toHaveLength(4);
    expect(upWatch).toHaveLength(4);
    expect(upWatch[3]).not.toEqual(subWatch[3]);
    expect(funded).toHaveLength(5);

    // Only the launching house receives `ownOperatives` to draw; rivals see an empty list.
    const withOp = applyPlayerCommand(world, houseA.id, {
      type: "launchSyndicateOp",
      opKind: "smuggle_cargo",
      approachRoute: "wharf_alley",
    });
    expect(viewFor(withOp, houseA.id).ownOperatives).toHaveLength(1);
    expect(viewFor(withOp, houseB.id).ownOperatives).toEqual([]);
  });
});

describe("package boundaries", () => {
  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
  const files = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const imports = files.flatMap((f) =>
    ts.preProcessFile(readFileSync(path.join(srcDir, f), "utf8"), true, true).importedFiles.map((i) => i.fileName)
  );

  it("renderer sources import no Preact or UI code", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(files.some((f) => f.endsWith("CaravanCart.ts"))).toBe(true);
    expect(files.some((f) => f.endsWith("manorProps.ts"))).toBe(true);
    expect(imports.filter((s) => /^(preact|@preact\/|@guildmark\/ui)/.test(s) || s.includes("/ui/"))).toEqual([]);
  });

  it("depends only on pixi.js, @guildmark/core, and relative modules", () => {
    expect(
      imports.filter(
        (s) => !s.startsWith(".") && s !== "pixi.js" && s !== "pixi.js/unsafe-eval" && s !== "@guildmark/core"
      )
    ).toEqual([]);
  });
});

describe("townArtLoader two-tier 4K seasonal artwork & fallback", () => {
  it("resolves deterministic seasonal and window-mask webp URLs for Kronburg and Nebelsteg", () => {
    expect(townSeasonCanvasUrl("kronburg", "spring")).toBe("assets/towns/kronburg/spring.webp");
    expect(townSeasonCanvasUrl("nebelsteg", "winter")).toBe("assets/towns/nebelsteg/winter.webp");
    expect(townWindowMaskUrl("nebelsteg")).toBe("assets/towns/nebelsteg/windows_mask.webp");
  });

  it("steps seasonal crossfade cleanly and clears previous season at alpha = 1", () => {
    const start = beginCrossfade("spring", "summer", 0.5);
    expect(start).toEqual({ from: "spring", to: "summer", alpha: 0, durationSec: 0.5 });
    const mid = stepCrossfade(start, 0.25);
    expect(mid.alpha).toBeCloseTo(0.5);
    expect(mid.from).toBe("spring");
    const done = stepCrossfade(mid, 0.5);
    expect(done).toEqual({ from: null, to: "summer", alpha: 1, durationSec: 0.5 });
  });

  it("ignores 404 or SPA HTML responses and only loads genuine image/* textures", async () => {
    const stubTex = { label: "stub" } as unknown as Texture;
    const loadedUrls: string[] = [];
    const missing = await probeTownArt("kronburg", "assets/towns", {
      fetchImpl: (async () =>
        new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch,
      loadTexture: async (u) => {
        loadedUrls.push(u);
        return stubTex;
      },
    });
    expect(missing).toEqual({ seasons: {}, windowMask: null });
    expect(loadedUrls).toEqual([]);

    const partial = await probeTownArt("nebelsteg", "assets/towns", {
      fetchImpl: (async (url) => {
        const u = String(url);
        if (u.endsWith("autumn.webp") || u.endsWith("windows_mask.webp")) {
          return new Response(null, { status: 200, headers: { "content-type": "image/webp" } });
        }
        return new Response(null, { status: 404 });
      }) as typeof fetch,
      loadTexture: async () => stubTex,
    });
    expect(partial.seasons.autumn).toBe(stubTex);
    expect(partial.seasons.spring).toBeUndefined();
    expect(partial.windowMask).toBe(stubTex);
  });

  it("resets motion and clamps bounds on setWorldSize, and probes town art only once from StageScene (5 HEADs)", async () => {
    const { camera } = makeCamera();
    camera.pointerDown(1, { x: 400, y: 300 }, 0, 0);
    camera.pointerMove(1, { x: 460, y: 300 }, 16);
    camera.pointerUp(1, { x: 460, y: 300 }, 20);
    camera.transform.panBy(-1e6, -1e6);
    camera.transform.clamp();

    camera.setWorldSize(1600, 1000);
    expect(camera.transform.worldWidth).toBe(1600);
    expect(camera.transform.worldHeight).toBe(1000);
    const beforeUpdateX = camera.transform.offsetX;
    camera.update(0.05);
    expect(camera.transform.offsetX).toBe(beforeUpdateX);
    const bottomRight = camera.transform.screenToWorld({ x: 800, y: 600 });
    expect(bottomRight.x).toBeCloseTo(1600 + camera.transform.margin, 6);
    expect(bottomRight.y).toBeCloseTo(1000 + camera.transform.margin, 6);

    const methods: string[] = [];
    const urls: string[] = [];
    await probeTownArt("kronburg", "assets/towns", {
      fetchImpl: (async (url, init) => {
        methods.push(init?.method ?? "GET");
        urls.push(String(url));
        return new Response(null, { status: 404 });
      }) as typeof fetch,
    });
    expect(methods).toEqual(["HEAD", "HEAD", "HEAD", "HEAD", "HEAD"]);
    expect(new Set(urls).size).toBe(5);

    const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
    const stageSceneSrc = readFileSync(path.join(srcDir, "StageScene.ts"), "utf8");
    const terrainSrc = readFileSync(path.join(srcDir, "layers/TerrainLayer.ts"), "utf8");
    const nightSrc = readFileSync(path.join(srcDir, "layers/NightLightLayer.ts"), "utf8");
    expect(stageSceneSrc).toContain("probeTownArt(");
    expect(terrainSrc).not.toContain("probeTownArt");
    expect(terrainSrc).toContain("applyTownArt(");
    expect(nightSrc).not.toContain("probeTownArt");
    expect(nightSrc).toContain("applyWindowMask(");
  });
});

