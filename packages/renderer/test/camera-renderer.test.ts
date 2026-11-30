import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { findWalkRoute, KRONBURG_TOWN, startTravel } from "@guildmark/core";
// Deep imports only: the barrel pulls pixi.js, which needs a DOM.
import { Camera2D, CameraTransform } from "../src/Camera2D";
import { SaleTracker } from "../src/SaleTracker";
import { TickClock } from "../src/TickClock";
import { pawnTarget } from "../src/sprites/pawnMotion";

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

describe("package boundaries", () => {
  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
  const files = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const imports = files.flatMap((f) =>
    ts.preProcessFile(readFileSync(path.join(srcDir, f), "utf8"), true, true).importedFiles.map((i) => i.fileName)
  );

  it("renderer sources import no Preact or UI code", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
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
