import type { DynastyHeraldry, TravelState, Vec2 } from "@guildmark/core";
import { Container, Graphics } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, parseHex } from "../paint";
import { wheelTurn } from "./caravanMotion";
import { approach, pawnTarget } from "./pawnMotion";
import { drawSupplyWagon } from "./sprint04Props";

export interface CartMotionSnapshot {
  readonly position: Vec2;
  readonly travel: TravelState | null;
  readonly phase?: string;
}

const WHEEL_RADIUS = 9;
const TIMBER = 0x5a3d24;
const CANVAS = 0xd9ccab;
const OX_HIDE = 0x7a5a3e;
const outline = { width: 1.3, color: INK } as const;

function spokedWheel(x: number): Graphics {
  const g = new Graphics();
  g.circle(0, 0, WHEEL_RADIUS).stroke({ width: 3, color: INK });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    const dx = Math.cos(a) * WHEEL_RADIUS;
    const dy = Math.sin(a) * WHEEL_RADIUS;
    g.moveTo(-dx, -dy).lineTo(dx, dy).stroke({ width: 1.4, color: TIMBER });
  }
  g.circle(0, 0, 2.2).fill(GOLD_LEAF);
  g.position.set(x, -WHEEL_RADIUS);
  return g;
}

/** Wagon bed, canvas tilt, hitched ox and the house pennant; faces +x, origin at the ground. */
function drawWagon(g: Graphics, owner: DynastyHeraldry | null): void {
  const field = parseHex(owner?.primaryHex ?? "", 0x5a4a3a);
  const accent = parseHex(owner?.accentHex ?? "", GOLD_LEAF);
  g.ellipse(6, 0, 40, 6).fill({ color: INK, alpha: 0.22 });
  // Shaft and ox.
  g.moveTo(18, -13).lineTo(32, -12).stroke({ width: 2.5, color: TIMBER });
  for (const x of [29, 34, 42, 46]) g.rect(x, -9, 3, 9).fill(INK);
  g.roundRect(27, -21, 24, 13, 6).fill(OX_HIDE).stroke(outline);
  g.roundRect(47, -25, 11, 10, 4).fill(OX_HIDE).stroke(outline);
  g.moveTo(50, -25).lineTo(47, -31).moveTo(55, -25).lineTo(59, -31).stroke({ width: 1.6, color: PARCHMENT });
  // Bed and hooped canvas tilt.
  g.rect(-24, -20, 44, 10).fill(TIMBER).stroke(outline);
  g.moveTo(-22, -20).bezierCurveTo(-22, -46, 18, -46, 18, -20).closePath().fill(CANVAS).stroke(outline);
  for (const x of [-10, 4]) g.moveTo(x, -20).quadraticCurveTo(x - 2, -34, x + 1, -39).stroke({ width: 1, color: INK, alpha: 0.5 });
  // Pennant.
  g.moveTo(-24, -20).lineTo(-24, -54).stroke({ width: 2, color: TIMBER });
  g.poly([-24, -54, -42, -49, -24, -44]).fill(field).stroke({ width: 1.5, color: accent });
}

/** A depth-sorted merchant or inter-guild supply wagon, interpolated between simulation snapshots. */
export class CaravanCart extends Container {
  private readonly body = new Container();
  private readonly wheels = [spokedWheel(-14), spokedWheel(10)];
  private snapshot: CartMotionSnapshot;
  private groundPos: Vec2;

  constructor(
    first: CartMotionSnapshot,
    owner: DynastyHeraldry | null,
    partner: DynastyHeraldry | null = null,
    isSupplyCart = false
  ) {
    super();
    this.eventMode = "none";
    this.snapshot = first;
    this.groundPos = first.position;
    const wagon = new Graphics();
    if (isSupplyCart) drawSupplyWagon(wagon, owner, partner);
    else drawWagon(wagon, owner);
    this.body.addChild(wagon, ...this.wheels);
    // Carts leaving for the gate head east before their first movement.
    this.body.scale.x = first.phase === "returning_from_gate" ? -1 : 1;
    this.addChild(this.body);
    this.place();
  }

  /** Smoothed ground position. */
  get foot(): Vec2 {
    return this.groundPos;
  }

  setSnapshot(next: CartMotionSnapshot): void {
    this.snapshot = next;
  }

  update(dtSeconds: number, leadMinutes: number): void {
    const prev = this.groundPos;
    const target = pawnTarget(this.snapshot.position, this.snapshot.travel, leadMinutes);
    this.groundPos = approach(prev, target, dtSeconds);
    const turn = wheelTurn(prev, this.groundPos, WHEEL_RADIUS);
    for (const wheel of this.wheels) wheel.rotation += turn;
    const dx = this.groundPos.x - prev.x;
    if (Math.abs(dx) > 0.05) this.body.scale.x = dx < 0 ? -1 : 1;
    this.place();
  }

  private place(): void {
    this.position.set(this.groundPos.x, this.groundPos.y);
    this.zIndex = this.groundPos.y;
  }
}
