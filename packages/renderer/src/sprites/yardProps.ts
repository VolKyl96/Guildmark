import type { PlotSpot, Vec2, WorkshopKind } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { INK } from "../paint";

const TIMBER = 0x5a3d24;
const outline = { width: 1.2, color: INK } as const;

/** Courtyard floor and, for craft yards, the enclosing wattle fence. */
export function drawCourtyard(g: Graphics, plot: PlotSpot, snow: number): void {
  const { x, y } = plot.center;
  const { w, h } = plot.size;
  const enclosed = plot.kind === "workshop" || plot.kind === "manor";
  g.roundRect(x - w / 2, y - h / 2 + 12, w, h - 4, 10)
    .fill({ color: snow > 0 ? 0xcfc9bb : plot.kind === "tavern" ? 0xc19a66 : 0xb39c78, alpha: 0.92 })
    .stroke({ width: 1.5, color: INK, alpha: 0.45 });
  if (!enclosed) return;
  const top = y - h / 2 + 14;
  const bottom = y + h / 2 + 8;
  for (const side of [x - w / 2, x + w / 2]) {
    g.moveTo(side, top).lineTo(side, bottom).stroke({ width: 2.5, color: TIMBER });
    for (let py = top; py <= bottom; py += 14) g.circle(side, py, 2.5).fill(TIMBER);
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

/** One specialization slot: an empty timber frame, or installed equipment. */
export function drawYardSlot(g: Graphics, at: Vec2, kind: WorkshopKind, optionId: string | null): void {
  const { x, y } = at;
  if (optionId === null) {
    g.rect(x - 11, y - 5, 22, 10).stroke({ width: 1, color: TIMBER, alpha: 0.5 });
    for (const dx of [-11, 11]) g.moveTo(x + dx, y + 5).lineTo(x + dx, y - 14).stroke({ width: 2.5, color: TIMBER });
    g.moveTo(x - 11, y - 14).lineTo(x + 11, y - 14).moveTo(x - 11, y - 4).lineTo(x - 2, y - 14).stroke({ width: 2, color: TIMBER });
    return;
  }
  const tint = SLOT_TINTS[kind];
  g.ellipse(x, y + 5, 13, 4).fill({ color: INK, alpha: 0.25 });
  // The option id picks one of three equipment shapes so neighbours differ.
  let hash = 0;
  for (let i = 0; i < optionId.length; i++) hash = (hash * 31 + optionId.charCodeAt(i)) >>> 0;
  if (hash % 3 === 0) {
    g.roundRect(x - 11, y - 14, 22, 20, 9).fill(tint).stroke(outline);
    g.roundRect(x - 4, y - 4, 8, 10, 3).fill(0x1d140e);
  } else if (hash % 3 === 1) {
    for (const dx of [-6, 6]) {
      g.roundRect(x + dx - 6, y - 13, 12, 18, 4).fill(tint).stroke(outline);
      g.moveTo(x + dx - 6, y - 8).lineTo(x + dx + 6, y - 8).moveTo(x + dx - 6, y).lineTo(x + dx + 6, y).stroke(outline);
    }
  } else {
    g.rect(x - 12, y - 6, 24, 6).fill(tint).stroke(outline);
    for (const dx of [-9, 9]) g.rect(x + dx - 2, y, 4, 6).fill(TIMBER);
    g.poly([x - 7, y - 6, x - 2, y - 16, x + 4, y - 6]).fill(tint).stroke(outline);
  }
}

const MAX_WARES_SHOWN = 12;

/** Counter wares by the gate, proportional to the finished stock. */
export function drawCounterWares(g: Graphics, at: Vec2, kind: WorkshopKind, stock: number, maxStock: number): void {
  g.clear();
  g.rect(at.x - 24, at.y, 48, 7).fill(0x8a6540).stroke(outline);
  const shown = stock <= 0 || maxStock <= 0 ? 0 : Math.max(1, Math.round((Math.min(stock, maxStock) / maxStock) * MAX_WARES_SHOWN));
  for (let i = 0; i < shown; i++) {
    const x = at.x - 20 + (i % 6) * 8;
    const y = at.y - 3 - Math.floor(i / 6) * 7;
    if (kind === "bakery") g.ellipse(x, y, 4, 3).fill(0xc98b45).stroke(outline);
    else if (kind === "brewery") g.roundRect(x - 3, y - 4, 6, 7, 2).fill(0x8f5f2c).stroke(outline);
    else if (kind === "smithy") g.poly([x - 3.5, y + 3, x, y - 4, x + 3.5, y + 3]).fill(0x9aa0a8).stroke(outline);
    else if (kind === "weavery") g.rect(x - 3.5, y - 3, 7, 6).fill(i % 2 === 0 ? 0x8e3350 : 0x33518e).stroke(outline);
    else if (kind === "tavern") g.roundRect(x - 3, y - 4, 6, 7, 2).fill(0x6e4524).stroke(outline);
    else if (kind === "apothecary") g.roundRect(x - 2.5, y - 4, 5, 7, 2).fill(0x5f8a6a).stroke(outline);
    else if (kind === "pasture") g.ellipse(x, y, 4, 3).fill(0xe8e0cc).stroke(outline);
    else if (kind === "mine") g.poly([x - 4, y + 3, x - 1, y - 3, x + 4, y + 3]).fill(0x6b5a4c).stroke(outline);
    else g.rect(x - 3.5, y - 3, 7, 6).fill(kind === "farmstead" ? 0xd6b45c : 0xa9814f).stroke(outline);
  }
}
