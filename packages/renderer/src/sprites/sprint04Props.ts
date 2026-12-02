/** Pure drawing helpers for Sprint 04 supply carts and the Fair Blitz Auction pavilion (type-only pixi import for Node tests). */
import type { DynastyHeraldry, Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, parseHex, VERMILION } from "../paint";

export const AUCTION_PAVILION_SPOT: Vec2 = { x: 1500, y: 1150 };

const TIMBER = 0x5a3d24;
const CRATE_WOOD = 0xb9935a;
const MULE_HIDE = 0x6b533e;
const outline = { width: 1.3, color: INK } as const;

/** Inter-guild contract dray carrying crates/sacks and twin house pennants (supplier + buyer). */
export function drawSupplyWagon(
  g: Graphics,
  supplier: DynastyHeraldry | null,
  buyer: DynastyHeraldry | null
): void {
  const supPrimary = parseHex(supplier?.primaryHex ?? "", 0x5a4a3a);
  const supAccent = parseHex(supplier?.accentHex ?? "", GOLD_LEAF);
  const buyPrimary = parseHex(buyer?.primaryHex ?? "", 0x3b4d5e);
  const buyAccent = parseHex(buyer?.accentHex ?? "", PARCHMENT);

  g.ellipse(4, 0, 34, 5.5).fill({ color: INK, alpha: 0.22 });
  // Shaft and draft mule.
  g.moveTo(15, -12).lineTo(28, -11).stroke({ width: 2.2, color: TIMBER });
  for (const x of [26, 30, 37, 41]) g.rect(x, -8, 2.6, 8).fill(INK);
  g.roundRect(24, -19, 20, 11, 5).fill(MULE_HIDE).stroke(outline);
  g.roundRect(41, -24, 9, 9, 3.5).fill(MULE_HIDE).stroke(outline);
  g.moveTo(44, -24).lineTo(42, -30).moveTo(47, -24).lineTo(49, -30).stroke({ width: 1.4, color: INK });
  // Open flatbed and stacked guild crates & grain sacks.
  g.rect(-22, -18, 38, 8).fill(TIMBER).stroke(outline);
  g.rect(-19, -28, 13, 10).fill(CRATE_WOOD).stroke(outline);
  g.moveTo(-19, -23).lineTo(-6, -23).stroke({ width: 1, color: TIMBER });
  g.roundRect(-4, -27, 14, 9, 4).fill(PARCHMENT).stroke(outline);
  g.roundRect(-12, -35, 13, 8, 3).fill(CRATE_WOOD).stroke(outline);
  // Twin alliance pennants at the rear post.
  g.moveTo(-21, -18).lineTo(-21, -50).stroke({ width: 2, color: TIMBER });
  g.poly([-21, -50, -36, -46, -21, -42]).fill(supPrimary).stroke({ width: 1.3, color: supAccent });
  g.poly([-21, -41, -34, -37, -21, -33]).fill(buyPrimary).stroke({ width: 1.3, color: buyAccent });
}

/** Festive striped Fair Blitz Auction marquee tent and podium on `plaza_market`. */
export function drawAuctionPavilion(g: Graphics): void {
  g.clear();
  g.ellipse(0, 2, 46, 14).fill({ color: INK, alpha: 0.25 });
  // Timber stage & auctioneer podium.
  g.roundRect(-34, -12, 68, 12, 2).fill(TIMBER).stroke(outline);
  g.rect(-10, -24, 20, 12).fill(0x744d2b).stroke(outline);
  g.rect(-12, -26, 24, 3).fill(GOLD_LEAF).stroke(outline);
  // Corner poles.
  for (const x of [-30, -10, 10, 30]) {
    g.moveTo(x, -12).lineTo(x, -42).stroke({ width: 2.2, color: TIMBER });
  }
  // Striped vermilion & parchment canopy + scalloped valance.
  g.poly([-38, -40, 0, -64, 38, -40]).fill(PARCHMENT).stroke(outline);
  g.poly([-38, -40, -19, -40, 0, -64]).fill(VERMILION).stroke(outline);
  g.poly([0, -64, 19, -40, 38, -40]).fill(VERMILION).stroke(outline);
  for (let i = -3; i <= 2; i++) {
    const x = i * 12;
    g.rect(x, -40, 12, 6).fill(i % 2 === 0 ? VERMILION : GOLD_LEAF).stroke({ width: 1, color: INK });
  }
  // Peak finial & pennant.
  g.moveTo(0, -64).lineTo(0, -78).stroke({ width: 2, color: GOLD_LEAF });
  g.circle(0, -64, 3).fill(GOLD_LEAF).stroke(outline);
  g.poly([0, -78, 18, -73, 0, -68]).fill(GOLD_LEAF).stroke(outline);
}
