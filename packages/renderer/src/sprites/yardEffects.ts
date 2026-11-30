import { m, resolveMsg, type Locale, type Vec2, type YardVisualState } from "@guildmark/core";
import { Container, Graphics, Text } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, VERMILION } from "../paint";

export function createWaterwheel(radius = 24): Graphics {
  const g = new Graphics();
  g.circle(0, 0, radius).stroke({ width: 4, color: 0x5a3d24 });
  g.circle(0, 0, radius * 0.7).stroke({ width: 2, color: 0x5a3d24 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    g.moveTo(0, 0).lineTo(c * radius, s * radius).stroke({ width: 2.5, color: 0x6e4b2c });
    g.moveTo(c * radius, s * radius).lineTo(c * (radius + 7), s * (radius + 7)).stroke({ width: 5, color: 0x4a321e });
  }
  g.circle(0, 0, 4).fill(INK);
  return g;
}

/** A fixed pool of pre-drawn puffs recycled along a rising path. */
export class SmokePlume extends Container {
  private clock = 0;
  private readonly puffs: Graphics[] = [];

  constructor(origin: Vec2) {
    super();
    this.position.set(origin.x, origin.y);
    for (let i = 0; i < 6; i++) {
      const puff = new Graphics().circle(0, 0, 7).fill(0xd9d2c4).circle(5, -3, 5).fill(0xc7bfb0);
      puff.alpha = 0;
      this.puffs.push(puff);
      this.addChild(puff);
    }
  }

  update(dtSeconds: number): void {
    this.clock += dtSeconds * 0.3;
    this.puffs.forEach((puff, i) => {
      const k = (this.clock + i / this.puffs.length) % 1;
      puff.position.set(k * k * 30 + Math.sin((k + i) * 6) * 3, -k * 62);
      puff.scale.set(0.45 + k * 1.15);
      puff.alpha = Math.min(1, k * 6) * (1 - k) * 0.75;
    });
  }
}

/** Doorway badge naming why a yard stands idle. Centred on (0, 0). */
export function drawStatusEmblem(g: Graphics, state: YardVisualState): void {
  g.clear();
  g.visible = state !== "working";
  if (!g.visible) return;
  g.poly([-6, 12, 0, 22, 6, 12]).fill(PARCHMENT);
  g.circle(0, 0, 15).fill(PARCHMENT).stroke({ width: 3, color: state === "full_output" ? GOLD_LEAF : VERMILION });
  if (state === "starved_input") {
    // Empty sack.
    g.poly([-8, 8, -6, -2, -2, -5, 2, -5, 6, -2, 8, 8]).fill(0x8a6a48).stroke({ width: 1.2, color: INK });
    g.moveTo(-4, -8).lineTo(4, -5).moveTo(4, -8).lineTo(-4, -5).stroke({ width: 1.5, color: INK });
    g.moveTo(-9, -9).lineTo(9, 9).stroke({ width: 2.5, color: VERMILION });
  } else if (state === "full_output") {
    // Stacked crates.
    for (const [x, y] of [[-8, 0], [0, 0], [-4, -8]] as const) {
      g.rect(x, y, 8, 8).fill(0xa9814f).stroke({ width: 1.2, color: INK });
    }
  } else {
    // Cracked hammer.
    g.moveTo(-6, 8).lineTo(4, -3).stroke({ width: 3, color: 0x6e4b2c });
    g.poly([-1, -8, 3, -11, 10, -4, 7, 0]).fill(0x6b6f76).stroke({ width: 1.2, color: INK });
    g.moveTo(-8, -6).lineTo(-4, -2).lineTo(-8, 1).stroke({ width: 1.5, color: VERMILION });
  }
}

const COIN_LABEL = m("+{n} зл.", "+{n} g.");
const COIN_LIFETIME_SEC = 1.8;
const COIN_RISE_PX = 42;

export class CoinPopup extends Container {
  private age = 0;
  private readonly coinText: Text;
  private readonly startY: number;

  constructor(origin: Vec2, private readonly gold: number, locale: Locale) {
    super();
    this.startY = origin.y;
    this.position.set(origin.x, origin.y);
    const coin = new Graphics().circle(0, 0, 7).fill(GOLD_LEAF).stroke({ width: 1.5, color: INK }).circle(0, 0, 3).stroke({ width: 1, color: INK });
    this.coinText = new Text({
      text: "",
      style: { fontFamily: "EB Garamond, serif", fontSize: 18, fontWeight: "700", fill: 0xffe29a, stroke: { color: INK, width: 4 } },
    });
    this.coinText.anchor.set(0, 0.5);
    this.coinText.position.set(11, 0);
    this.addChild(coin, this.coinText);
    this.setLocale(locale);
  }

  setLocale(locale: Locale): void {
    this.coinText.text = resolveMsg(COIN_LABEL, locale).replace("{n}", String(this.gold));
    this.pivot.x = (this.coinText.width + 11) / 2;
  }

  /** Returns false once the popup has fully faded. */
  update(dtSeconds: number): boolean {
    this.age += dtSeconds;
    const k = Math.min(1, this.age / COIN_LIFETIME_SEC);
    this.y = this.startY - COIN_RISE_PX * (1 - (1 - k) * (1 - k));
    this.alpha = k < 0.65 ? 1 : (1 - k) / 0.35;
    return k < 1;
  }
}
