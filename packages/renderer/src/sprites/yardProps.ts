import { MASTER_SLOT_INDEX, type PlotSpot, type Vec2, type WorkshopKind, type YardPropStyle } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, VERMILION } from "../paint";
import { slotPropStyle } from "./visualState";

const TIMBER = 0x5a3d24;
const outline = { width: 1.2, color: INK } as const;

/** Courtyard floor and, for craft yards, the enclosing wattle fence (survey stakes while unbuilt). */
export function drawCourtyard(g: Graphics, plot: PlotSpot, snow: number, vacant = false): void {
  const { x, y } = plot.center;
  const { w, h } = plot.size;
  const enclosed = plot.kind === "workshop" || plot.kind === "manor";
  g.roundRect(x - w / 2, y - h / 2 + 12, w, h - 4, 10)
    .fill({ color: snow > 0 ? 0xcfc9bb : plot.kind === "tavern" ? 0xc19a66 : 0xb39c78, alpha: 0.92 })
    .stroke({ width: 1.5, color: INK, alpha: 0.45 });
  if (vacant) return drawSurvey(g, plot);
  if (!enclosed) return;
  const top = y - h / 2 + 14;
  const bottom = y + h / 2 + 8;
  for (const side of [x - w / 2, x + w / 2]) {
    g.moveTo(side, top).lineTo(side, bottom).stroke({ width: 2.5, color: TIMBER });
    for (let py = top; py <= bottom; py += 14) g.circle(side, py, 2.5).fill(TIMBER);
  }
}

/** Boundary stakes, surveyor's string and foundation corners of a buildable plot. */
function drawSurvey(g: Graphics, plot: PlotSpot): void {
  const { x, y } = plot.center;
  const left = x - plot.size.w / 2 + 7;
  const right = x + plot.size.w / 2 - 7;
  const top = y - plot.size.h / 2 + 24;
  const bottom = y + plot.size.h / 2;
  g.rect(left, top - 8, right - left, bottom - top).stroke({ width: 1.2, color: PARCHMENT });
  for (const px of [left, x, right]) {
    for (const py of [top, bottom]) {
      g.rect(px - 2, py - 13, 4, 13).fill(TIMBER).stroke(outline);
      g.rect(px - 2, py - 13, 4, 3).fill(VERMILION);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = x + sx * plot.size.w * 0.26;
      const cy = y + 6 + sy * plot.size.h * 0.18;
      g.moveTo(cx - sx * 14, cy).lineTo(cx, cy).lineTo(cx, cy - sy * 10).stroke({ width: 4, color: 0x857b6c });
    }
  }
}

/** Warm tavern courtyard furniture. */
export function drawTavernTables(g: Graphics, plot: PlotSpot): void {
  for (const slot of plot.yardSlots) {
    g.ellipse(slot.x, slot.y, 13, 7).fill(0x8a6540).stroke(outline);
    g.rect(slot.x - 3, slot.y - 8, 5, 6).fill(0xc9a24a).stroke(outline);
    g.rect(slot.x - 20, slot.y - 2, 6, 5).fill(TIMBER);
    g.rect(slot.x + 14, slot.y - 2, 6, 5).fill(TIMBER);
  }
}

const SLOT_TINTS: Readonly<Record<WorkshopKind, number>> = {
  bakery: 0xb5653a,
  smithy: 0x54585f,
  brewery: 0x9a6b2f,
  weavery: 0x7a3d62,
  trading_house: 0x2f5d6b,
  farmstead: 0x6f7a34,
  pasture: 0xa89a6a,
  mine: 0x4a4038,
  tavern: 0x8a4a2a,
  apothecary: 0x3f6b48,
};

type PropDraw = (g: Graphics, x: number, y: number, tint: number) => void;

/** Miniature equipment per catalog `propStyle`, standing on (x, y + 6). */
const PROPS: Readonly<Record<YardPropStyle, PropDraw>> = {
  oven: (g, x, y, tint) => {
    g.roundRect(x - 11, y - 14, 22, 20, 10).fill(tint).stroke(outline);
    g.roundRect(x - 5, y - 5, 10, 11, 4).fill(0xff9a3c).stroke(outline);
  },
  forge: (g, x, y, tint) => {
    g.rect(x - 12, y - 6, 15, 12).fill(tint).stroke(outline);
    g.ellipse(x - 5, y - 8, 6, 4).fill(0xff7a2a);
    g.poly([x + 3, y - 7, x + 14, y - 7, x + 10, y - 3, x + 10, y + 6, x + 6, y + 6, x + 6, y - 3]).fill(0x4a4e55).stroke(outline);
  },
  vats: (g, x, y, tint) => {
    for (const dx of [-6, 6]) {
      g.roundRect(x + dx - 6, y - 13, 12, 19, 4).fill(tint).stroke(outline);
      g.moveTo(x + dx - 6, y - 8).lineTo(x + dx + 6, y - 8).moveTo(x + dx - 6, y).lineTo(x + dx + 6, y).stroke(outline);
    }
  },
  loom: (g, x, y, tint) => {
    g.rect(x - 11, y - 12, 22, 12).fill(tint).stroke(outline);
    for (let dx = -8; dx <= 8; dx += 4) g.moveTo(x + dx, y - 12).lineTo(x + dx, y).stroke({ width: 1, color: PARCHMENT });
    for (const dx of [-12, 12]) g.moveTo(x + dx, y - 17).lineTo(x + dx, y + 6).stroke({ width: 3, color: TIMBER });
  },
  scales: (g, x, y, tint) => {
    g.moveTo(x, y + 6).lineTo(x, y - 15).moveTo(x - 11, y - 12).lineTo(x + 11, y - 12).stroke({ width: 2.5, color: TIMBER });
    for (const dx of [-11, 11]) g.poly([x + dx - 6, y - 4, x + dx + 6, y - 4, x + dx, y]).fill(tint).stroke(outline);
    g.rect(x - 5, y + 3, 10, 3).fill(TIMBER);
  },
  granary: (g, x, y, tint) => {
    for (const dx of [-8, 8]) g.rect(x + dx - 2, y, 4, 6).fill(TIMBER);
    g.rect(x - 11, y - 10, 22, 10).fill(tint).stroke(outline);
    g.poly([x - 14, y - 10, x, y - 19, x + 14, y - 10]).fill(0xa98a4e).stroke(outline);
  },
  wheel: (g, x, y, tint) => {
    g.circle(x, y - 6, 12).stroke({ width: 3.5, color: TIMBER });
    for (const [dx, dy] of [[12, 0], [0, 12], [8.5, 8.5], [8.5, -8.5]] as const) {
      g.moveTo(x - dx, y - 6 - dy).lineTo(x + dx, y - 6 + dy).stroke({ width: 1.8, color: TIMBER });
    }
    g.circle(x, y - 6, 3.5).fill(tint).stroke(outline);
  },
  stables: (g, x, y, tint) => {
    g.rect(x - 12, y - 10, 24, 16).fill(0x1d140e).stroke(outline);
    g.poly([x - 15, y - 10, x - 10, y - 17, x + 10, y - 17, x + 15, y - 10]).fill(tint).stroke(outline);
    g.moveTo(x - 12, y - 2).lineTo(x + 12, y - 2).moveTo(x - 12, y + 3).lineTo(x + 12, y + 3).stroke({ width: 2, color: TIMBER });
  },
  cellar: (g, x, y, tint) => {
    g.poly([x - 13, y + 6, x - 9, y - 11, x + 9, y - 11, x + 13, y + 6]).fill(0x857b6c).stroke(outline);
    g.roundRect(x - 7, y - 7, 14, 13, 6).fill(tint).stroke(outline);
    g.moveTo(x, y - 7).lineTo(x, y + 6).stroke(outline);
  },
  beehives: (g, x, y) => {
    for (const dx of [-7, 7]) {
      g.roundRect(x + dx - 6, y - 12, 12, 18, 6).fill(0xc99b45).stroke(outline);
      g.moveTo(x + dx - 6, y - 6).lineTo(x + dx + 6, y - 6).moveTo(x + dx - 6, y - 1).lineTo(x + dx + 6, y - 1).stroke({ width: 1, color: INK });
      g.circle(x + dx, y + 2, 1.6).fill(INK);
    }
  },
  headframe: (g, x, y, tint) => {
    g.moveTo(x - 12, y + 6).lineTo(x, y - 17).lineTo(x + 12, y + 6).moveTo(x - 7, y - 3).lineTo(x + 7, y - 3).stroke({ width: 2.5, color: TIMBER });
    g.circle(x, y - 15, 4).stroke({ width: 2, color: INK });
    g.rect(x - 5, y - 1, 10, 7).fill(tint).stroke(outline);
  },
  herb_still: (g, x, y, tint) => {
    g.circle(x - 5, y - 2, 8).fill(0xb87333).stroke(outline);
    g.moveTo(x - 5, y - 10).quadraticCurveTo(x + 6, y - 20, x + 9, y - 4).stroke({ width: 2.5, color: 0xb87333 });
    g.roundRect(x + 5, y - 4, 8, 10, 2).fill(tint).stroke(outline);
  },
  banner: (g, x, y, tint) => {
    g.moveTo(x - 8, y + 6).lineTo(x - 8, y - 18).stroke({ width: 2.5, color: TIMBER });
    g.poly([x - 7, y - 17, x + 11, y - 17, x + 11, y - 3, x + 2, y - 8, x - 7, y - 3]).fill(tint).stroke(outline);
  },
  master_crest: (g, x, y, tint) => {
    g.poly([x - 8, y - 18, x + 8, y - 18, x + 8, y - 8, x, y, x - 8, y - 8]).fill(tint).stroke({ width: 2, color: GOLD_LEAF });
    g.poly([x - 7, y - 19, x - 7, y - 25, x - 3, y - 21, x, y - 26, x + 3, y - 21, x + 7, y - 25, x + 7, y - 19]).fill(GOLD_LEAF).stroke(outline);
  },
};

/** One specialization slot: an empty timber frame, or installed equipment. */
export function drawYardSlot(g: Graphics, at: Vec2, kind: WorkshopKind, optionId: string | null, slotIndex: number): void {
  const { x, y } = at;
  const style = optionId === null ? null : slotPropStyle(optionId, slotIndex);
  if (style === null) {
    g.rect(x - 11, y - 5, 22, 10).stroke({ width: 1, color: TIMBER, alpha: 0.5 });
    for (const dx of [-11, 11]) g.moveTo(x + dx, y + 5).lineTo(x + dx, y - 14).stroke({ width: 2.5, color: TIMBER });
    g.moveTo(x - 11, y - 14).lineTo(x + 11, y - 14).moveTo(x - 11, y - 4).lineTo(x - 2, y - 14).stroke({ width: 2, color: TIMBER });
    return;
  }
  g.ellipse(x, y + 5, 13, 4).fill({ color: INK, alpha: 0.25 });
  const master = slotIndex === MASTER_SLOT_INDEX;
  // The master module stands raised on a gilded pedestal.
  if (master) g.rect(x - 15, y + 3, 30, 6).fill(GOLD_LEAF).stroke(outline);
  PROPS[style](g, x, master ? y - 3 : y, SLOT_TINTS[kind]);
}

const MAX_WARES_SHOWN = 12;

const WARES: Readonly<Record<WorkshopKind, (g: Graphics, x: number, y: number, i: number) => void>> = {
  bakery: (g, x, y) => g.ellipse(x, y, 4, 3).fill(0xc98b45).stroke(outline),
  brewery: (g, x, y) => g.roundRect(x - 3, y - 4, 6, 7, 2).fill(0x8f5f2c).stroke(outline),
  smithy: (g, x, y) => g.poly([x - 3.5, y + 3, x, y - 4, x + 3.5, y + 3]).fill(0x9aa0a8).stroke(outline),
  weavery: (g, x, y, i) => g.rect(x - 3.5, y - 3, 7, 6).fill(i % 2 === 0 ? 0x8e3350 : 0x33518e).stroke(outline),
  // Foaming tankard.
  tavern: (g, x, y) => g.rect(x - 3, y - 3, 5, 6).fill(0x6e4524).stroke(outline).rect(x - 3, y - 5, 5, 2).fill(PARCHMENT),
  // Corked green glass bottle.
  apothecary: (g, x, y) => g.roundRect(x - 2.5, y - 2, 5, 5, 2).fill(0x3f9a6a).stroke(outline).rect(x - 1, y - 6, 2, 4).fill(0x8fd0a8),
  pasture: (g, x, y) => g.ellipse(x, y, 4, 3).fill(0xe8e0cc).stroke(outline),
  mine: (g, x, y) => g.poly([x - 4, y + 3, x - 1, y - 3, x + 4, y + 3]).fill(0x6b5a4c).stroke(outline),
  farmstead: (g, x, y) => g.roundRect(x - 3.5, y - 3, 7, 6, 3).fill(0xd6b45c).stroke(outline),
  // Corded bale.
  trading_house: (g, x, y) => g.rect(x - 3.5, y - 3, 7, 6).fill(0xa9814f).stroke(outline).moveTo(x, y - 3).lineTo(x, y + 3).stroke(outline),
};

/** Counter wares by the gate, proportional to the finished stock. */
export function drawCounterWares(g: Graphics, at: Vec2, kind: WorkshopKind, stock: number, maxStock: number): void {
  g.clear();
  g.rect(at.x - 24, at.y, 48, 7).fill(0x8a6540).stroke(outline);
  const shown = stock <= 0 || maxStock <= 0 ? 0 : Math.max(1, Math.round((Math.min(stock, maxStock) / maxStock) * MAX_WARES_SHOWN));
  for (let i = 0; i < shown; i++) {
    const x = at.x - 20 + (i % 6) * 8;
    const y = at.y - 3 - Math.floor(i / 6) * 7;
    WARES[kind](g, x, y, i);
  }
}
