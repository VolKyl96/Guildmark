import type { CustomerStratum, DynastyHeraldry } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK, parseHex } from "../paint";

const SKIN = 0xd9ad86;
const outline = { width: 1.2, color: INK } as const;

/** All figures are drawn with their feet at (0, 0). */
function figure(g: Graphics, robe: number, height: number, halfWidth: number): void {
  g.ellipse(0, 0, halfWidth + 2, 3).fill({ color: INK, alpha: 0.3 });
  g.poly([-halfWidth, 0, -halfWidth * 0.55, -height, halfWidth * 0.55, -height, halfWidth, 0]).fill(robe).stroke(outline);
  g.circle(0, -height - 4, 4.5).fill(SKIN).stroke(outline);
}

export function drawHero(g: Graphics, heraldry: DynastyHeraldry): void {
  const cloak = parseHex(heraldry.primaryHex, 0x5a4a3a);
  const trim = parseHex(heraldry.accentHex, GOLD_LEAF);
  g.clear();
  figure(g, cloak, 20, 9);
  g.moveTo(-9, -1).lineTo(9, -1).stroke({ width: 2.5, color: trim });
  g.moveTo(0, -20).lineTo(0, -2).stroke({ width: 1.5, color: trim });
  g.poly([-6, -27, -4, -33, -1.5, -29, 0, -34, 1.5, -29, 4, -33, 6, -27]).fill(trim).stroke(outline);
}

export function drawCustomer(g: Graphics, stratum: CustomerStratum): void {
  g.clear();
  switch (stratum) {
    case "folk":
      figure(g, 0x7d6648, 13, 6);
      g.moveTo(-5, -17).quadraticCurveTo(0, -27, 5, -17).fill(0x5c4630);
      break;
    case "burghers":
      figure(g, 0x2f5a5c, 16, 7);
      g.ellipse(0, -24, 6.5, 2.8).fill(0x233f52).stroke(outline);
      g.moveTo(-5, -8).lineTo(5, -8).stroke({ width: 1.5, color: 0x1d140e });
      break;
    case "patricians":
      figure(g, 0x7a1f2a, 19, 8);
      g.moveTo(-8, -1).lineTo(8, -1).moveTo(-4, -19).lineTo(0, -12).lineTo(4, -19).stroke({ width: 1.8, color: GOLD_LEAF });
      g.roundRect(-4.5, -31, 9, 5, 2).fill(0x3a1420).stroke(outline);
      g.moveTo(3, -31).quadraticCurveTo(12, -38, 11, -28).stroke({ width: 2, color: 0xefe4cc });
      break;
    case "caravans":
      figure(g, 0xb07a2c, 15, 8);
      g.roundRect(-13, -17, 7, 11, 3).fill(0x6a4a2c).stroke(outline);
      g.ellipse(0, -22, 10, 2.8).fill(0x6a4a2c).stroke(outline);
      g.roundRect(-4, -27, 8, 5, 2).fill(0x6a4a2c).stroke(outline);
      break;
  }
}

export function drawParcel(g: Graphics): void {
  g.rect(4, -11, 8, 7).fill(0xd8c397).stroke(outline);
  g.moveTo(8, -11).lineTo(8, -4).moveTo(4, -8).lineTo(12, -8).stroke({ width: 1, color: 0x8a3322 });
}

/** Cloaked Wharfside Syndicate operative (rendered ONLY for the viewer's own operatives). */
export function drawOperative(g: Graphics, heraldry: DynastyHeraldry): void {
  const clasp = parseHex(heraldry.accentHex, GOLD_LEAF);
  g.clear();
  g.ellipse(0, 0, 9, 2.8).fill({ color: INK, alpha: 0.35 });
  // Deep shadow cloak & cowl hiding the face.
  g.poly([-8, 0, -6, -18, 0, -25, 6, -18, 8, 0]).fill(0x1f1c26).stroke(outline);
  g.poly([-5, -17, 0, -27, 5, -17]).fill(0x14121a).stroke(outline);
  g.circle(0, -16, 2).fill(clasp).stroke({ width: 0.9, color: INK });
}
