import {
  resolveMsg,
  type DynastyHeraldry,
  type Locale,
  type PlotSpot,
  type Season,
  type Vec2,
  type Workshop,
} from "@guildmark/core";
import { Container, Graphics, Text } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, SEASON_PALETTES } from "../paint";
import { drawShield } from "./heraldry";
import { drawBuilding, type BuildingAnchors } from "./silhouettes";
import { CoinPopup, createWaterwheel, drawStatusEmblem, SmokePlume } from "./yardEffects";
import { drawCounterWares, drawCourtyard, drawTavernTables, drawYardSlot } from "./yardProps";

const COURTYARD_Z = -100_000;
const WHEEL_RAD_PER_SEC = 1.4;

/**
 * One plot, split into depth-sorted parts: the courtyard floor sits under every
 * pawn, the building and front props sort by their own foot lines, and the
 * overlay (selection, status, coins) renders above the night veil.
 */
export class WorkshopYard {
  readonly parts: readonly Container[];
  readonly overlay = new Container();
  workshop: Workshop | null = null;
  anchors!: BuildingAnchors;

  private readonly ground = new Graphics();
  private readonly structure = new Container();
  private readonly building = new Graphics();
  private readonly front = new Container();
  private readonly gate = new Container();
  private readonly slots = new Graphics();
  private readonly wares = new Graphics();
  private readonly shield = new Graphics();
  private readonly selection = new Graphics();
  private readonly emblem = new Graphics();
  private readonly nameLabel: Text;
  private wheel: Graphics | null = null;
  private smoke: SmokePlume | null = null;
  private popups: CoinPopup[] = [];
  private heraldryKey = "";
  private propsKey = "";
  private season: Season | null = null;
  private clock = 0;

  constructor(
    readonly plot: PlotSpot,
    private locale: Locale,
    onPress: (plotId: string) => void
  ) {
    this.structure.addChild(this.building);
    this.front.addChild(this.slots, this.wares);
    this.gate.addChild(this.shield);
    // Just north of the doorway line, so a pawn standing in the gate stays visible.
    this.gate.zIndex = plot.doorway.y - 2;
    this.ground.zIndex = COURTYARD_Z;
    this.front.zIndex = plot.center.y + plot.size.h / 2;

    this.nameLabel = new Text({
      text: resolveMsg(plot.name, locale),
      style: { fontFamily: "Cormorant Garamond, serif", fontSize: 17, fontWeight: "700", fill: PARCHMENT, stroke: { color: INK, width: 4 } },
    });
    this.nameLabel.anchor.set(0.5, 0);
    this.nameLabel.position.set(plot.center.x, plot.center.y + plot.size.h / 2 + 14);
    this.nameLabel.visible = false;
    this.selection.visible = false;
    this.selection
      .roundRect(plot.center.x - plot.size.w / 2 - 6, plot.center.y - plot.size.h / 2 + 6, plot.size.w + 12, plot.size.h + 8, 14)
      .stroke({ width: 3, color: GOLD_LEAF });
    this.emblem.position.set(plot.doorway.x, plot.doorway.y - 58);
    this.emblem.visible = false;
    this.overlay.addChild(this.selection, this.nameLabel, this.emblem);

    this.setSeason("spring");
    this.structure.zIndex = this.anchors.baseY;
    this.parts = [this.ground, this.structure, this.front, this.gate];
    for (const part of this.parts) {
      part.eventMode = "static";
      part.cursor = "pointer";
      part.on("pointerdown", () => onPress(plot.id));
    }
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    const snow = SEASON_PALETTES[season].roofSnow;
    this.ground.clear();
    drawCourtyard(this.ground, this.plot, snow);
    if (this.plot.kind === "tavern") drawTavernTables(this.ground, this.plot);
    this.anchors = drawBuilding(this.building.clear(), this.plot, snow);
  }

  setWorkshop(workshop: Workshop | null, owner: DynastyHeraldry | null): void {
    this.workshop = workshop;
    const propsKey = workshop
      ? `${workshop.kind}|${workshop.slots.join(",")}|${workshop.finishedStock}/${workshop.maxFinishedStock}|${workshop.visualState}`
      : "";
    if (propsKey !== this.propsKey) {
      this.propsKey = propsKey;
      this.slots.clear();
      this.wares.clear();
      if (workshop) {
        // Workshops still have 3 slots; the 4th anchor is reserved for the master module.
        for (let i = 0; i < 3; i++) drawYardSlot(this.slots, this.plot.yardSlots[i], workshop.kind, workshop.slots[i]);
        drawCounterWares(this.wares, this.counterAt(), workshop.kind, workshop.finishedStock, workshop.maxFinishedStock);
      }
      drawStatusEmblem(this.emblem, workshop?.visualState ?? "working");
      this.setWorking(workshop?.visualState === "working");
    }
    const heraldryKey = owner ? `${owner.primaryHex}|${owner.accentHex}|${owner.sigil}` : "";
    if (heraldryKey !== this.heraldryKey) {
      this.heraldryKey = heraldryKey;
      this.shield.clear();
      if (owner) this.drawGate(owner);
    }
    this.shield.visible = owner !== null;
  }

  get isWorking(): boolean {
    return this.workshop?.visualState === "working";
  }

  setSelected(selected: boolean): void {
    this.selection.visible = selected;
    this.nameLabel.visible = selected;
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    this.nameLabel.text = resolveMsg(this.plot.name, locale);
    for (const popup of this.popups) popup.setLocale(locale);
  }

  spawnSale(goldPaid: number): void {
    const popup = new CoinPopup(
      { x: this.plot.center.x, y: this.anchors.baseY - 92 - (this.popups.length % 3) * 18 },
      goldPaid,
      this.locale
    );
    this.popups.push(popup);
    this.overlay.addChild(popup);
  }

  update(dtSeconds: number): void {
    this.clock += dtSeconds;
    if (this.wheel && this.isWorking) this.wheel.rotation += WHEEL_RAD_PER_SEC * dtSeconds;
    if (this.smoke?.visible) this.smoke.update(dtSeconds);
    if (this.emblem.visible) this.emblem.y = this.plot.doorway.y - 58 + Math.sin(this.clock * 3) * 3;
    if (this.popups.length === 0) return;
    this.popups = this.popups.filter((popup) => {
      if (popup.update(dtSeconds)) return true;
      popup.destroy({ children: true });
      return false;
    });
  }

  private counterAt(): Vec2 {
    return { x: this.plot.center.x + this.plot.size.w * 0.34, y: this.plot.center.y + 16 };
  }

  /** Wheel and smoke are created lazily, only for yards that actually work. */
  private setWorking(working: boolean): void {
    if (this.plot.hasWaterwheel && this.workshop && !this.wheel) {
      this.wheel = createWaterwheel();
      this.wheel.position.set(this.plot.center.x - this.plot.size.w * 0.38, this.anchors.baseY - 14);
      this.structure.addChild(this.wheel);
    }
    if (this.wheel) this.wheel.visible = this.workshop !== null;
    if (working && !this.smoke && this.anchors.chimney) {
      this.smoke = new SmokePlume(this.anchors.chimney);
      this.smoke.eventMode = "none";
      this.structure.addChild(this.smoke);
    }
    if (this.smoke) this.smoke.visible = working;
  }

  /** Gate posts at the street doorway carrying the owner's shield. */
  private drawGate(owner: DynastyHeraldry): void {
    const { x, y } = this.plot.doorway;
    const gate = this.shield;
    drawShield(owner, gate);
    gate.position.set(x, y - 30);
    for (const dx of [-18, 18]) gate.rect(dx - 2.5, -6, 5, 34).fill(0x5a3d24).stroke({ width: 1, color: INK });
    gate.moveTo(-20, -15).lineTo(20, -15).stroke({ width: 4, color: 0x5a3d24 });
  }
}
