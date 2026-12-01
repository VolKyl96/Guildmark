import type { DynastyHeraldry } from "@guildmark/core";
import { Graphics } from "pixi.js";
import { GOLD_LEAF, INK, parseHex } from "../paint";

/** Heater shield with the dynasty sigil, centred on (0, 0). */
export function drawShield(heraldry: DynastyHeraldry, g: Graphics = new Graphics()): Graphics {
  const field = parseHex(heraldry.primaryHex, 0x5a4a3a);
  const accent = parseHex(heraldry.accentHex, GOLD_LEAF);
  g.clear()
    .moveTo(-11, -12)
    .lineTo(11, -12)
    .lineTo(11, 0)
    .quadraticCurveTo(10, 9, 0, 15)
    .quadraticCurveTo(-10, 9, -11, 0)
    .closePath()
    .fill(field)
    .stroke({ width: 2, color: accent });

  switch (heraldry.sigil) {
    case "anvil":
      g.poly([-7, -4, 7, -4, 4, 0, 2, 0, 3, 5, 5, 7, -5, 7, -3, 5, -2, 0, -4, 0]).fill(accent);
      break;
    case "scales":
      g.moveTo(0, -7).lineTo(0, 7).moveTo(-7, -4).lineTo(7, -4).moveTo(-4, 7).lineTo(4, 7).stroke({ width: 1.5, color: accent });
      g.poly([-10, 1, -4, 1, -7, 4]).fill(accent);
      g.poly([4, 1, 10, 1, 7, 4]).fill(accent);
      break;
    case "wheatsheaf":
      for (const dx of [-6, -3, 0, 3, 6]) {
        g.moveTo(0, 8).lineTo(dx, -4).stroke({ width: 1.2, color: accent });
        g.ellipse(dx, -6, 1.6, 3).fill(accent);
      }
      g.rect(-4, 2, 8, 2).fill(accent);
      break;
    case "raven":
      g.ellipse(-1, 0, 6, 4).fill(accent);
      g.circle(5, -3, 2.8).fill(accent);
      g.poly([7, -4, 11, -2, 7, -1]).fill(accent);
      g.poly([-5, -1, -10, 5, -3, 3]).fill(accent);
      g.moveTo(-1, 3).lineTo(-2, 8).moveTo(2, 3).lineTo(2, 8).stroke({ width: 1.2, color: accent });
      break;
    case "scroll":
      g.rect(-6, -5, 12, 10).fill(accent);
      for (const y of [-6, 6]) g.roundRect(-8, y - 2, 16, 4, 2).fill(accent).stroke({ width: 1, color: INK });
      // Quill laid diagonally across the parchment.
      g.moveTo(-6, 8).lineTo(7, -9).stroke({ width: 1.5, color: INK });
      g.poly([3, -4, 10, -11, 7, -2]).fill(accent).stroke({ width: 0.8, color: INK });
      break;
  }
  g.moveTo(-11, -13.5).lineTo(11, -13.5).stroke({ width: 1, color: INK });
  return g;
}
