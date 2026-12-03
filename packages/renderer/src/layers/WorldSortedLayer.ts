import {
  getTownGraph,
  getTownProfile,
  type DynastyView,
  type Locale,
  type PlayerWorldView,
  type Season,
  type TownId,
  type Vec2,
} from "@guildmark/core";
import { Container, Graphics, Rectangle } from "pixi.js";
import { CaravanCart } from "../sprites/CaravanCart";
import { roadCaravans } from "../sprites/caravanMotion";
import { CitizenPawn, type PawnKind, type PawnSnapshot } from "../sprites/CitizenPawn";
import { drawAuctionPavilion } from "../sprites/sprint04Props";
import { paintTrees, plantTrees, type Tree } from "../sprites/trees";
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
  private readonly auctionPavilion = new Container();
  private readonly auctionSpot: Vec2;
  private readonly trees: Tree[];
  private season: Season | null = null;

  constructor(locale: Locale, onPlotPress: (plotId: string) => void, townId: TownId = "kronburg") {
    super();
    this.sortableChildren = true;
    this.overlay.eventMode = "none";
    const town = getTownGraph(townId);
    this.auctionSpot = getTownProfile(townId).auctionPavilionSpot;
    this.trees = plantTrees(townId);
    for (const plot of town.plots) {
      const yard = new WorkshopYard(plot, locale, onPlotPress);
      this.yards.set(plot.id, yard);
      this.addChild(...yard.parts);
      this.overlay.addChild(yard.overlay);
    }
    for (const tree of this.trees) this.addChild(tree.g);
    const pavilionArt = new Graphics();
    drawAuctionPavilion(pavilionArt);
    this.auctionPavilion.addChild(pavilionArt);
    this.auctionPavilion.position.set(this.auctionSpot.x, this.auctionSpot.y);
    this.auctionPavilion.zIndex = this.auctionSpot.y;
    this.auctionPavilion.eventMode = "static";
    this.auctionPavilion.cursor = "pointer";
    this.auctionPavilion.hitArea = new Rectangle(-42, -78, 84, 86);
    this.auctionPavilion.on("pointertap", () => onPlotPress("plaza_market"));
    this.auctionPavilion.visible = false;
    this.addChild(this.auctionPavilion);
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
    // Cloaked Syndicate operatives: `viewFor` projects ONLY the viewer's own operatives.
    for (const op of view.ownOperatives) {
      const key = `op:${op.id}`;
      alive.add(key);
      const ownerHeraldry = heraldry.get(op.ownerDynastyId) ?? { primaryHex: "#1f1c26", accentHex: "#c9a24a", sigil: "raven" as const };
      this.upsertPawn(
        key,
        { type: "operative", heraldry: ownerHeraldry },
        { position: op.position, travel: op.travel, carrying: op.opKind === "smuggle_cargo", busy: false, task: null, mark: "self" },
        true
      );
    }
    for (const [key, pawn] of this.pawns) {
      if (alive.has(key)) continue;
      pawn.destroy({ children: true });
      this.pawns.delete(key);
    }
    this.auctionPavilion.visible = view.activeAuction !== null && !view.activeAuction.settled;
    this.syncCarts(view, heraldry);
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

  /** Foot positions of everyone who should carry a lantern after dark (stealth operatives never carry lanterns). */
  lanternPositions(): Vec2[] {
    const out: Vec2[] = [];
    const add = (at: Vec2) => {
      if (!out.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < LANTERN_MERGE_PX)) out.push(at);
    };
    for (const pawn of this.pawns.values()) {
      if (pawn.visible && pawn.kind.type !== "operative") add(pawn.foot);
    }
    for (const cart of this.carts.values()) add(cart.foot);
    if (this.auctionPavilion.visible) add(this.auctionSpot);
    return out;
  }

  update(dtSeconds: number, leadMinutes: number, worldMinute: number): void {
    for (const yard of this.yards.values()) yard.update(dtSeconds);
    for (const pawn of this.pawns.values()) {
      if (pawn.visible) pawn.update(dtSeconds, leadMinutes, worldMinute);
    }
    for (const cart of this.carts.values()) cart.update(dtSeconds, leadMinutes);
  }

  private syncCarts(view: PlayerWorldView, heraldry: ReadonlyMap<string, DynastyView["heraldry"]>): void {
    const onRoad = new Map<string, { snap: { position: Vec2; travel: PlayerWorldView["caravans"][number]["travel"]; phase?: string }; ownerId: string; partnerId: string | null; supply: boolean }>();
    for (const c of roadCaravans(view.caravans)) {
      onRoad.set(c.id, { snap: c, ownerId: c.ownerDynastyId, partnerId: null, supply: false });
    }
    for (const sc of view.supplyCarts) {
      onRoad.set(sc.id, { snap: sc, ownerId: sc.supplierDynastyId, partnerId: sc.buyerDynastyId, supply: true });
    }
    for (const [id, cart] of this.carts) {
      if (onRoad.has(id)) continue;
      cart.destroy({ children: true });
      this.carts.delete(id);
    }
    for (const [id, entry] of onRoad) {
      const cart = this.carts.get(id);
      if (cart) {
        cart.setSnapshot(entry.snap);
        continue;
      }
      const added = new CaravanCart(
        entry.snap,
        heraldry.get(entry.ownerId) ?? null,
        entry.partnerId ? (heraldry.get(entry.partnerId) ?? null) : null,
        entry.supply
      );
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
