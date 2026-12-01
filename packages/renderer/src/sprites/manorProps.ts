/** Homestead courtyard upgrades and the landlord's lease sign. Never `clear()`: callers share the layer. */
import type { DynastyHeraldry, HomesteadYardId, Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK, parseHex, VERMILION } from "../paint";
import { gableRoof, STONE, THATCH, TILE, TIMBER } from "./buildingParts";

const outline = { width: 1.2, color: INK } as const;
const HOUND = 0x6e4a2c;
const STEED = 0x7a4a2e;

type UpgradeDraw = (g: Graphics, x: number, y: number, heraldry: DynastyHeraldry | null) => void;

/** Each upgrade stands on (x, y + 6), like the workshop yard props. */
const UPGRADES: Readonly<Record<HomesteadYardId, UpgradeDraw>> = {
  watch_kennel: (g, x, y) => {
    g.rect(x - 14, y - 7, 16, 13).fill(0x8a6540).stroke(outline);
    gableRoof(g, x - 6, y - 7, 12, 10, TIMBER, 0);
    g.roundRect(x - 10, y - 3, 8, 9, 4).fill(0x1d140e);
    // Sitting hound, ears pricked.
    g.poly([x + 6, y + 6, x + 9, y - 5, x + 13, y - 4, x + 15, y + 6]).fill(HOUND).stroke(outline);
    g.circle(x + 10, y - 8, 3.5).fill(HOUND).stroke(outline);
    g.poly([x + 8, y - 10, x + 8, y - 15, x + 11, y - 11]).fill(HOUND).stroke(outline);
    g.rect(x + 5, y - 8, 4, 2.5).fill(HOUND);
  },
  orchard_well: (g, x, y) => {
    g.ellipse(x - 6, y + 1, 9, 5).fill(STONE).stroke(outline);
    g.ellipse(x - 6, y - 1, 6, 3).fill(0x2f4a5a);
    for (const dx of [-14, 2]) g.moveTo(x + dx, y).lineTo(x + dx, y - 15).stroke({ width: 2, color: TIMBER });
    gableRoof(g, x - 6, y - 15, 12, 8, TILE, 0);
    g.moveTo(x - 6, y - 15).lineTo(x - 6, y - 8).stroke({ width: 1, color: INK });
    g.rect(x - 9, y - 8, 6, 5).fill(0x8a6540).stroke(outline);
    // Blossoming fruit tree.
    g.rect(x + 9, y - 8, 3, 14).fill(TIMBER);
    g.circle(x + 10.5, y - 14, 9).fill(0x7f9a55).stroke(outline);
    for (const [dx, dy] of [[6, -17], [14, -15], [10, -10], [11, -20]] as const) g.circle(x + dx, y + dy, 1.8).fill(0xf3d3da);
  },
  heraldic_wall: (g, x, y, heraldry) => {
    g.rect(x - 15, y - 6, 30, 12).fill(STONE).stroke(outline);
    for (const dx of [-15, -3.5, 8]) g.rect(x + dx, y - 11, 7, 5).fill(STONE).stroke(outline);
    // Own miniature plaque: `drawShield` clears its target.
    const field = heraldry ? parseHex(heraldry.primaryHex, 0x5a4a3a) : 0x857b6c;
    const accent = heraldry ? parseHex(heraldry.accentHex, GOLD_LEAF) : GOLD_LEAF;
    g.poly([x - 6, y - 5, x + 6, y - 5, x + 5, y + 1, x, y + 5, x - 5, y + 1]).fill(field).stroke({ width: 1.5, color: accent });
    g.circle(x, y - 1, 1.8).fill(accent);
  },
  swift_stable: (g, x, y) => {
    g.rect(x - 16, y - 12, 18, 18).fill(0x1d140e).stroke(outline);
    for (const dx of [-16, 2]) g.moveTo(x + dx, y + 6).lineTo(x + dx, y - 12).stroke({ width: 2.5, color: TIMBER });
    gableRoof(g, x - 7, y - 12, 18, 10, THATCH, 0);
    // Saddled steed tied at the hitching rail.
    for (const dx of [1, 4, 10, 13]) g.moveTo(x + dx, y - 2).lineTo(x + dx, y + 6).stroke({ width: 1.8, color: STEED });
    g.ellipse(x + 7, y - 4, 9, 5).fill(STEED).stroke(outline);
    g.poly([x + 12, y - 6, x + 15, y - 15, x + 20, y - 11, x + 15, y - 3]).fill(STEED).stroke(outline);
    g.rect(x + 4, y - 10, 6, 4).fill(VERMILION).stroke(outline);
    g.moveTo(x + 17, y + 6).lineTo(x + 17, y - 1).moveTo(x + 14, y - 1).lineTo(x + 22, y - 1).stroke({ width: 2, color: TIMBER });
  },
};

export function drawManorYardUpgrade(g: Graphics, at: Vec2, id: HomesteadYardId, heraldry: DynastyHeraldry | null): void {
  g.ellipse(at.x, at.y + 6, 16, 4).fill({ color: INK, alpha: 0.25 });
  UPGRADES[id](g, at.x, at.y, heraldry);
}

/** Rent plaque with a brass key, hung from the right gatepost; drawn in gate-local coordinates. */
export function drawLeaseSign(g: Graphics): void {
  g.moveTo(20, -4).lineTo(39, -4).stroke({ width: 2, color: TIMBER });
  g.moveTo(25, -4).lineTo(25, 1).moveTo(33, -4).lineTo(33, 1).stroke({ width: 1, color: INK });
  g.roundRect(21, 1, 16, 18, 3).fill(0x8a6540).stroke(outline);
  g.circle(29, 6, 3).stroke({ width: 1.8, color: GOLD_LEAF });
  g.moveTo(29, 9).lineTo(29, 16).moveTo(29, 13).lineTo(33, 13).moveTo(29, 16).lineTo(32, 16).stroke({ width: 1.8, color: GOLD_LEAF });
}
