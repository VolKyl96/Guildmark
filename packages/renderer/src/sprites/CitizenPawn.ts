import type { CustomerStratum, DynastyHeraldry, TravelState, Vec2 } from "@guildmark/core";
import { Container, Graphics } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT } from "../paint";
import { drawCustomer, drawHero, drawParcel } from "./pawnArt";
import { approach, pawnTarget } from "./pawnMotion";

const BOB_RAD_PER_SEC = 13;
const BOB_HEIGHT_PX = 2.4;
const WALKING_EPSILON_PX_PER_SEC = 6;
const RING_Y = -44;

export type PawnKind =
  | { readonly type: "hero"; readonly heraldry: DynastyHeraldry; readonly isViewer: boolean }
  | { readonly type: "customer"; readonly stratum: CustomerStratum };

export interface TaskProgress {
  readonly startMinute: number;
  readonly endMinute: number;
}

export interface PawnSnapshot {
  readonly position: Vec2;
  readonly travel: TravelState | null;
  readonly carrying: boolean;
  /** Busy heroes show a ring; only the viewer's own task carries real timing. */
  readonly busy: boolean;
  readonly task: TaskProgress | null;
}

/** A hero or townsperson, interpolated between simulation snapshots. */
export class CitizenPawn extends Container {
  private readonly body = new Container();
  private readonly parcel = new Graphics();
  private readonly ring = new Graphics();
  private snapshot: PawnSnapshot;
  private groundPos: Vec2;
  private clock = 0;

  constructor(readonly kind: PawnKind, first: PawnSnapshot) {
    super();
    this.eventMode = "none";
    this.snapshot = first;
    this.groundPos = first.position;

    if (kind.type === "hero" && kind.isViewer) {
      this.addChild(
        new Graphics()
          .ellipse(0, 0, 19, 8)
          .fill({ color: 0xffd98a, alpha: 0.35 })
          .stroke({ width: 2, color: GOLD_LEAF })
      );
    }
    const art = new Graphics();
    if (kind.type === "hero") drawHero(art, kind.heraldry);
    else drawCustomer(art, kind.stratum);
    drawParcel(this.parcel);
    this.body.addChild(art, this.parcel);
    this.addChild(this.body, this.ring);
    this.setSnapshot(first);
    this.place();
  }

  /** Smoothed ground position (without the walking bob). */
  get foot(): Vec2 {
    return this.groundPos;
  }

  setSnapshot(next: PawnSnapshot): void {
    // A reappearing pawn must not glide in from where it was last seen.
    if (!this.visible) this.groundPos = next.position;
    this.snapshot = next;
    this.parcel.visible = next.carrying;
  }

  update(dtSeconds: number, leadMinutes: number, worldMinute: number): void {
    this.clock += dtSeconds;
    const { travel, position } = this.snapshot;
    const prev = this.groundPos;
    this.groundPos = approach(prev, pawnTarget(position, travel, leadMinutes), dtSeconds);
    const dx = this.groundPos.x - prev.x;
    const speed = Math.hypot(dx, this.groundPos.y - prev.y) / Math.max(dtSeconds, 1e-3);
    const walking = speed > WALKING_EPSILON_PX_PER_SEC;
    this.body.y = walking ? -Math.abs(Math.sin(this.clock * BOB_RAD_PER_SEC)) * BOB_HEIGHT_PX : 0;
    this.body.rotation = walking ? Math.sin(this.clock * BOB_RAD_PER_SEC) * 0.05 : 0;
    if (Math.abs(dx) > 0.05) this.body.scale.x = dx < 0 ? -1 : 1;
    this.place();
    this.drawRing(worldMinute);
  }

  private place(): void {
    this.position.set(this.groundPos.x, this.groundPos.y);
    this.zIndex = this.groundPos.y;
  }

  private drawRing(worldMinute: number): void {
    const { busy, task } = this.snapshot;
    if (!busy) {
      if (this.ring.visible) this.ring.clear().visible = false;
      return;
    }
    this.ring.clear().visible = true;
    this.ring.circle(0, RING_Y, 8).fill({ color: INK, alpha: 0.75 }).stroke({ width: 2, color: PARCHMENT, alpha: 0.35 });
    let from = -Math.PI / 2;
    let sweep: number;
    if (task) {
      const total = Math.max(1, task.endMinute - task.startMinute);
      sweep = Math.min(1, Math.max(0, (worldMinute - task.startMinute) / total)) * Math.PI * 2;
    } else {
      from += this.clock * 3;
      sweep = Math.PI * 0.6;
    }
    if (sweep <= 0.01) return;
    this.ring
      .moveTo(Math.cos(from) * 8, RING_Y + Math.sin(from) * 8)
      .arc(0, RING_Y, 8, from, from + sweep)
      .stroke({ width: 3, color: GOLD_LEAF });
  }
}
