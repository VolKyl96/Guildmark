import { KRONBURG_TOWN, type Locale, type PlayerWorldView, type Season, type Vec2 } from "@guildmark/core";
import { Container } from "pixi.js";
import { CitizenPawn, type PawnKind, type PawnSnapshot } from "../sprites/CitizenPawn";
import { paintTrees, plantTrees } from "../sprites/trees";
import { WorkshopYard } from "../sprites/WorkshopYard";

/** Depth-sorted scene (`zIndex = footY`): yards, landmark trees and pawns. */
export class WorldSortedLayer extends Container {
  /** Unsorted yard overlays; the engine places this above the night veil. */
  readonly overlay = new Container();
  readonly yards = new Map<string, WorkshopYard>();
  private readonly pawns = new Map<string, CitizenPawn>();
  private readonly trees = plantTrees();
  private season: Season | null = null;

  constructor(locale: Locale, onPlotPress: (plotId: string) => void) {
    super();
    this.sortableChildren = true;
    this.overlay.eventMode = "none";
    for (const plot of KRONBURG_TOWN.plots) {
      const yard = new WorkshopYard(plot, locale, onPlotPress);
      this.yards.set(plot.id, yard);
      this.addChild(...yard.parts);
      this.overlay.addChild(yard.overlay);
    }
    for (const tree of this.trees) this.addChild(tree.g);
    this.setSeason("spring");
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    paintTrees(this.trees, season);
    for (const yard of this.yards.values()) yard.setSeason(season);
  }

  sync(view: PlayerWorldView): void {
    const heraldry = new Map(view.dynasties.map((d) => [d.id, d.heraldry]));
    const byPlot = new Map(view.workshops.map((w) => [w.plotId, w]));
    for (const [plotId, yard] of this.yards) {
      const workshop = byPlot.get(plotId) ?? null;
      yard.setWorkshop(workshop, workshop ? (heraldry.get(workshop.ownerDynastyId) ?? null) : null);
    }

    const alive = new Set<string>();
    for (const d of view.dynasties) {
      const key = `hero:${d.id}`;
      alive.add(key);
      this.upsertPawn(
        key,
        { type: "hero", heraldry: d.heraldry, isViewer: d.isViewer },
        {
          position: d.hero.position,
          travel: d.hero.travel,
          carrying: false,
          busy: d.hero.busyWith !== null,
          task: d.hero.activeTask,
        },
        true
      );
    }
    for (const c of view.customers) {
      const key = `cust:${c.id}`;
      alive.add(key);
      this.upsertPawn(
        key,
        { type: "customer", stratum: c.stratum },
        { position: c.position, travel: c.travel, carrying: c.state === "returning_home", busy: false, task: null },
        c.state !== "at_home"
      );
    }
    for (const [key, pawn] of this.pawns) {
      if (alive.has(key)) continue;
      pawn.destroy({ children: true });
      this.pawns.delete(key);
    }
  }

  /** Drops every pawn, e.g. when a different world or viewer is loaded. */
  clearPawns(): void {
    for (const pawn of this.pawns.values()) pawn.destroy({ children: true });
    this.pawns.clear();
  }

  setSelectedPlot(plotId: string | null): void {
    for (const [id, yard] of this.yards) yard.setSelected(id === plotId);
  }

  setLocale(locale: Locale): void {
    for (const yard of this.yards.values()) yard.setLocale(locale);
  }

  heroPawn(dynastyId: string): CitizenPawn | null {
    return this.pawns.get(`hero:${dynastyId}`) ?? null;
  }

  /** Foot positions of everyone who should carry a lantern after dark. */
  lanternPositions(): Vec2[] {
    const out: Vec2[] = [];
    for (const pawn of this.pawns.values()) if (pawn.visible) out.push(pawn.foot);
    return out;
  }

  update(dtSeconds: number, leadMinutes: number, worldMinute: number): void {
    for (const yard of this.yards.values()) yard.update(dtSeconds);
    for (const pawn of this.pawns.values()) {
      if (pawn.visible) pawn.update(dtSeconds, leadMinutes, worldMinute);
    }
  }

  private upsertPawn(key: string, kind: PawnKind, snapshot: PawnSnapshot, visible: boolean): void {
    let pawn = this.pawns.get(key);
    if (!pawn) {
      pawn = new CitizenPawn(kind, snapshot);
      this.pawns.set(key, pawn);
      this.addChild(pawn);
    } else {
      pawn.setSnapshot(snapshot);
    }
    pawn.visible = visible;
  }
}
