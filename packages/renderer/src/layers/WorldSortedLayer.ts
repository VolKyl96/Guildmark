import { KRONBURG_TOWN, type DynastyView, type Locale, type PlayerWorldView, type Season, type Vec2 } from "@guildmark/core";
import { Container } from "pixi.js";
import { CaravanCart } from "../sprites/CaravanCart";
import { roadCaravans } from "../sprites/caravanMotion";
import { CitizenPawn, type PawnKind, type PawnSnapshot } from "../sprites/CitizenPawn";
import { paintTrees, plantTrees } from "../sprites/trees";
import { conditionBadge, isHearthSmoking, pawnMark } from "../sprites/visualState";
import { WorkshopYard } from "../sprites/WorkshopYard";

/** Lanterns closer than this merge, so a gathered household does not blaze. */
const LANTERN_MERGE_PX = 14;

/** Depth-sorted scene (`zIndex = footY`): yards, landmark trees, pawns and caravans. */
export class WorldSortedLayer extends Container {
  /** Unsorted yard overlays; the engine places this above the night veil. */
  readonly overlay = new Container();
  readonly yards = new Map<string, WorkshopYard>();
  private readonly pawns = new Map<string, CitizenPawn>();
  private readonly carts = new Map<string, CaravanCart>();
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
    const households = new Map(view.dynasties.map((d) => [d.manorPlotId, d]));
    const leasedBy = new Map<string, DynastyView>(
      view.dynasties.flatMap((d) => d.homestead.leasedPlotIds.map((id) => [id, d] as const))
    );
    for (const [plotId, yard] of this.yards) {
      if (yard.plot.kind === "manor") {
        const house = households.get(plotId);
        const landlord = leasedBy.get(plotId);
        if (house) yard.setManor(house, "home", isHearthSmoking(house, view.minute));
        else if (landlord) yard.setManor(landlord, "leased", false);
        else yard.setManor(null, "vacant", false);
        continue;
      }
      const workshop = byPlot.get(plotId) ?? null;
      yard.setWorkshop(workshop, workshop ? (heraldry.get(workshop.ownerDynastyId) ?? null) : null);
    }

    const alive = new Set<string>();
    for (const d of view.dynasties) {
      for (const p of d.pawns) {
        const key = `pawn:${d.id}:${p.memberId}`;
        alive.add(key);
        const member = d.members.find((mem) => mem.id === p.memberId);
        this.upsertPawn(
          key,
          { type: "hero", heraldry: d.heraldry },
          {
            position: p.position,
            travel: p.travel,
            carrying: false,
            busy: p.busyWith !== null,
            task: p.activeTask,
            mark: pawnMark(view, d, p),
            badge: member ? conditionBadge(member.conditions) : null,
          },
          true
        );
      }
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
    this.syncCarts(view);
  }

  /** Drops every pawn and cart, e.g. when a different world or viewer is loaded. */
  clearPawns(): void {
    for (const cart of this.carts.values()) cart.destroy({ children: true });
    this.carts.clear();
    for (const pawn of this.pawns.values()) pawn.destroy({ children: true });
    this.pawns.clear();
  }

  setSelectedPlot(plotId: string | null): void {
    for (const [id, yard] of this.yards) yard.setSelected(id === plotId);
  }

  setLocale(locale: Locale): void {
    for (const yard of this.yards.values()) yard.setLocale(locale);
  }

  heroPawn(dynastyId: string, memberId: string): CitizenPawn | null {
    return this.pawns.get(`pawn:${dynastyId}:${memberId}`) ?? null;
  }

  /** Foot positions of everyone who should carry a lantern after dark. */
  lanternPositions(): Vec2[] {
    const out: Vec2[] = [];
    const add = (at: Vec2) => {
      if (!out.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < LANTERN_MERGE_PX)) out.push(at);
    };
    for (const pawn of this.pawns.values()) if (pawn.visible) add(pawn.foot);
    for (const cart of this.carts.values()) add(cart.foot);
    return out;
  }

  update(dtSeconds: number, leadMinutes: number, worldMinute: number): void {
    for (const yard of this.yards.values()) yard.update(dtSeconds);
    for (const pawn of this.pawns.values()) {
      if (pawn.visible) pawn.update(dtSeconds, leadMinutes, worldMinute);
    }
    for (const cart of this.carts.values()) cart.update(dtSeconds, leadMinutes);
  }

  private syncCarts(view: PlayerWorldView): void {
    const onRoad = new Map(roadCaravans(view.caravans).map((c) => [c.id, c]));
    for (const [id, cart] of this.carts) {
      if (onRoad.has(id)) continue;
      cart.destroy({ children: true });
      this.carts.delete(id);
    }
    for (const [id, caravan] of onRoad) {
      const cart = this.carts.get(id);
      if (cart) {
        cart.setSnapshot(caravan);
        continue;
      }
      const owner = view.dynasties.find((d) => d.id === caravan.ownerDynastyId);
      const added = new CaravanCart(caravan, owner?.heraldry ?? null);
      this.carts.set(id, added);
      this.addChild(added);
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
