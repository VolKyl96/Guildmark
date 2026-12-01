import {
  resolveMsg,
  SOUND_HOME_CONDITION,
  type DynastyHeraldry,
  type DynastyView,
  type Locale,
  type PlotSpot,
  type Season,
  type Vec2,
  type Workshop,
} from "@guildmark/core";
import { Container, Graphics, Text } from "pixi.js";
import { GOLD_LEAF, INK, PARCHMENT, SEASON_PALETTES } from "../paint";
import { drawShield } from "./heraldry";
import { drawLeaseSign, drawManorYardUpgrade } from "./manorProps";
import { drawBuilding, type BuildingAnchors, type ManorOccupancy } from "./silhouettes";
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
  private buildKey = "";
  private house: DynastyView | null = null;
  private occupancy: ManorOccupancy = "home";
  private homeSmoking = false;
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
    this.season = season;
    this.redraw();
  }

  setWorkshop(workshop: Workshop | null, owner: DynastyHeraldry | null): void {
    this.workshop = workshop;
    this.redraw();
    const propsKey = workshop
      ? `${workshop.kind}|${workshop.slots.join(",")}|${workshop.finishedStock}/${workshop.maxFinishedStock}|${workshop.visualState}`
      : "";
    if (propsKey !== this.propsKey) {
      this.propsKey = propsKey;
      this.slots.clear();
      this.wares.clear();
      if (workshop) {
        workshop.slots.forEach((optionId, i) => drawYardSlot(this.slots, this.plot.yardSlots[i], workshop.kind, optionId, i));
        drawCounterWares(this.wares, this.counterAt(), workshop.kind, workshop.finishedStock, workshop.maxFinishedStock);
      }
      drawStatusEmblem(this.emblem, workshop?.visualState ?? "working");
      this.setWheel();
      this.setSmoke();
    }
    this.setOwner(owner);
  }

  /** Manor plots: `house` is the resident household, the landlord when leased, or null when vacant. */
  setManor(house: DynastyView | null, occupancy: ManorOccupancy, hearthSmoking: boolean): void {
    this.house = house;
    this.occupancy = occupancy;
    this.homeSmoking = occupancy === "home" && hearthSmoking;
    this.redraw();
    this.setSmoke();
    this.setYardUpgrades();
    this.setOwner(house?.heraldry ?? null);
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

  /** Repaints ground and building only when their visible inputs change. */
  private redraw(): void {
    if (!this.season) return;
    const kind = this.workshop?.kind ?? (this.plot.kind === "workshop" ? null : (this.plot.defaultWorkshopType ?? null));
    // A tenant cottage ignores the landlord's own home tier and upkeep.
    const home = this.occupancy === "home" ? this.house?.homestead : undefined;
    const level = home?.level ?? (this.occupancy === "leased" ? 2 : 1);
    const condition = home?.homeCondition ?? 100;
    const buildKey = `${this.season}|${kind}|${level}|${condition < SOUND_HOME_CONDITION}|${this.occupancy}`;
    if (buildKey === this.buildKey) return;
    this.buildKey = buildKey;
    const snow = SEASON_PALETTES[this.season].roofSnow;
    this.ground.clear();
    const unbuilt = (this.plot.kind === "workshop" && kind === null) || this.occupancy === "vacant";
    drawCourtyard(this.ground, this.plot, snow, unbuilt);
    if (this.plot.kind === "tavern") drawTavernTables(this.ground, this.plot);
    this.anchors = drawBuilding(this.building.clear(), this.plot, snow, level, condition, kind, this.occupancy);
    this.setSmoke();
  }

  /** Only a resident household furnishes the courtyard. */
  private setYardUpgrades(): void {
    const house = this.occupancy === "home" ? this.house : null;
    const ids = house?.homestead.yardUpgrades ?? [];
    const propsKey = house ? `${ids.join(",")}|${house.heraldry.primaryHex}|${house.heraldry.accentHex}` : "";
    if (propsKey === this.propsKey) return;
    this.propsKey = propsKey;
    this.slots.clear();
    ids.forEach((id, i) => drawManorYardUpgrade(this.slots, this.plot.yardSlots[i], id, house?.heraldry ?? null));
  }

  private setOwner(owner: DynastyHeraldry | null): void {
    const heraldryKey = owner ? `${owner.primaryHex}|${owner.accentHex}|${owner.sigil}|${this.occupancy}` : "";
    if (heraldryKey !== this.heraldryKey) {
      this.heraldryKey = heraldryKey;
      this.shield.clear();
      if (owner) this.drawGate(owner);
    }
    this.shield.visible = owner !== null;
  }

  /** The wheel is created lazily, only for brook yards that get a workshop. */
  private setWheel(): void {
    if (this.plot.hasWaterwheel && this.workshop && !this.wheel) {
      this.wheel = createWaterwheel();
      this.wheel.position.set(this.plot.center.x - this.plot.size.w * 0.38, this.anchors.baseY - 14);
      this.structure.addChild(this.wheel);
    }
    if (this.wheel) this.wheel.visible = this.workshop !== null;
  }

  /** Workshops smoke while working; manors while the hearth is lit. */
  private setSmoke(): void {
    const { chimney } = this.anchors;
    const lit = chimney !== null && (this.plot.kind === "manor" ? this.homeSmoking : this.isWorking);
    if (lit && !this.smoke) {
      this.smoke = new SmokePlume(chimney);
      this.smoke.eventMode = "none";
      this.structure.addChild(this.smoke);
    }
    if (!this.smoke) return;
    if (chimney) this.smoke.position.set(chimney.x, chimney.y);
    this.smoke.visible = lit;
  }

  /** Gate posts at the street doorway carrying the owner's shield. */
  private drawGate(owner: DynastyHeraldry): void {
    const { x, y } = this.plot.doorway;
    const gate = this.shield;
    drawShield(owner, gate);
    gate.position.set(x, y - 30);
    for (const dx of [-18, 18]) gate.rect(dx - 2.5, -6, 5, 34).fill(0x5a3d24).stroke({ width: 1, color: INK });
    gate.moveTo(-20, -15).lineTo(20, -15).stroke({ width: 4, color: 0x5a3d24 });
    if (this.occupancy === "leased") drawLeaseSign(gate);
  }
}
