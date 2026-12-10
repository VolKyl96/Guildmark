import {
  ambientLightAt,
  findWalkRoute,
  getTownGraph,
  minuteOfDay,
  type Locale,
  type PlayerWorldView,
  type TownId,
  type Vec2,
} from "@guildmark/core";
import "pixi.js/unsafe-eval";
import { Application, type Ticker } from "pixi.js";
import { Camera2D } from "./Camera2D";
import { SaleTracker } from "./SaleTracker";
import { viewerPawnOf } from "./sprites/visualState";
import { StageScene } from "./StageScene";
import { TickClock } from "./TickClock";

export interface StageEngineOptions {
  readonly locale?: Locale;
  readonly onGroundClick?: (worldPt: Vec2) => void;
  readonly onSelectWorkshop?: (workshopId: string, plotId: string) => void;
  readonly onSelectPlot?: (plotId: string) => void;
}

const MAX_FRAME_SECONDS = 0.1;

/**
 * Owns the PixiJS application. Camera motion and animation run entirely on the
 * ticker; the host only pushes snapshots in and receives click callbacks.
 */
export class StageEngine {
  private locale: Locale;
  private townId: TownId = "kronburg";
  private app: Application | null = null;
  private scene: StageScene | null = null;
  private camera: Camera2D | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private view: PlayerWorldView | null = null;
  private selectedPlotId: string | null = null;
  private pendingCenter: { point: Vec2; zoom?: number } | null = null;
  private pendingPlotPress: string | null = null;
  private hoverPoint: Vec2 | null = null;
  private hoverDirty = false;
  private hostCentered = false;
  private mountStarted = false;
  private destroyed = false;
  private readonly clock = new TickClock();
  private readonly sales = new SaleTracker();

  constructor(private readonly options: StageEngineOptions = {}) {
    this.locale = options.locale ?? "uk";
  }

  async mount(container: HTMLElement): Promise<void> {
    if (this.destroyed || this.mountStarted) return;
    this.mountStarted = true;
    const app = new Application();
    await app.init({
      resizeTo: container,
      antialias: true,
      background: 0x171310,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    // destroy() may have run while init was pending; only now is teardown safe.
    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }
    this.app = app;
    container.appendChild(app.canvas);

    const town = getTownGraph(this.townId);
    this.scene = this.buildScene(this.townId);
    app.stage.addChild(this.scene);

    this.camera = new Camera2D({
      worldWidth: town.width,
      worldHeight: town.height,
      onWorldClick: (point) => this.handleClick(point),
      onWorldHover: (point) => {
        this.hoverPoint = point;
        this.hoverDirty = true;
      },
      onDragEnd: () => {
        this.pendingPlotPress = null;
      },
    });
    this.camera.setViewport(app.screen.width, app.screen.height);
    this.camera.attach(app.canvas);

    // Pixi's resizeTo only follows window resizes, not container layout changes.
    this.resizeObserver = new ResizeObserver(() => app.resize());
    this.resizeObserver.observe(container);

    this.scene.sorted.setSelectedPlot(this.selectedPlotId);
    if (this.view) this.applyView(this.view);
    const start = this.pendingCenter;
    if (start) this.camera.centerOn(start.point, start.zoom);
    else if (!this.centerOnViewerHero()) {
      this.camera.centerOn({ x: town.width / 2, y: town.height / 2 }, 1);
    }
    this.pendingCenter = null;
    app.ticker.add(this.tick);
  }

  setWorldView(view: PlayerWorldView): void {
    if (this.destroyed) return;
    const previous = this.view;
    const townChanged = view.townId !== this.townId;
    const replaced =
      previous !== null &&
      (townChanged || previous.id !== view.id || previous.viewerDynastyId !== view.viewerDynastyId || view.minute < previous.minute);
    this.townId = view.townId;
    if (replaced || townChanged) {
      this.sales.reset();
      this.pendingPlotPress = null;
      this.hoverPoint = null;
      this.hoverDirty = true;
    }
    const town = getTownGraph(this.townId);
    if (townChanged) {
      this.camera?.setWorldSize(town.width, town.height);
    }
    if (townChanged && this.app && this.scene) {
      const old = this.scene;
      this.app.stage.removeChild(old);
      old.destroy({ children: true });
      old.disposeTextures();
      this.scene = this.buildScene(this.townId);
      this.scene.sorted.setSelectedPlot(this.selectedPlotId);
      this.app.stage.addChild(this.scene);
    } else if (replaced) {
      this.scene?.sorted.clearPawns();
    }
    this.view = view;
    this.clock.observe(view.minute, view.pace, performance.now());
    if (!this.scene) return;
    this.applyView(view);
    if ((previous === null && !this.hostCentered) || townChanged) {
      if (!this.centerOnViewerHero()) this.moveCamera({ x: town.width / 2, y: town.height / 2 }, 1);
    }
  }

  private buildScene(townId: TownId): StageScene {
    return new StageScene(
      this.locale,
      (plotId) => {
        this.pendingPlotPress = plotId;
      },
      townId
    );
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    this.scene?.setLocale(locale);
  }

  setSelectedPlot(plotId: string | null): void {
    this.selectedPlotId = plotId;
    this.scene?.sorted.setSelectedPlot(plotId);
  }

  centerOn(worldPt: Vec2, zoom?: number): void {
    this.hostCentered = true;
    this.moveCamera(worldPt, zoom);
  }

  private moveCamera(worldPt: Vec2, zoom?: number): void {
    if (this.camera) this.camera.centerOn(worldPt, zoom);
    else this.pendingCenter = { point: worldPt, zoom };
  }

  /** Returns false when the view holds no hero for this viewer. */
  centerOnViewerHero(): boolean {
    const mine = this.view && viewerPawnOf(this.view);
    if (!mine) return false;
    this.moveCamera(this.scene?.sorted.heroPawn(mine.dynasty.id, mine.pawn.memberId)?.foot ?? mine.pawn.position);
    return true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.camera?.destroy();
    this.camera = null;
    const app = this.app;
    this.app = null;
    if (!app) return;
    app.ticker.remove(this.tick);
    const scene = this.scene;
    this.scene = null;
    app.destroy(true, { children: true });
    scene?.disposeTextures();
  }

  private applyView(view: PlayerWorldView): void {
    this.scene!.applyView(view);
    for (const sale of this.sales.collect(view.recentSales)) {
      const workshop = view.workshops.find((w) => w.id === sale.workshopId);
      if (workshop) this.scene!.sorted.yards.get(workshop.plotId)?.spawnSale(sale.goldPaid);
    }
    this.hoverDirty = true;
  }

  /** A press on a yard selects it; anywhere else is a walk order. */
  private handleClick(point: Vec2): void {
    const plotId = this.pendingPlotPress;
    this.pendingPlotPress = null;
    if (plotId === null) {
      this.options.onGroundClick?.(point);
      return;
    }
    const workshop = this.view?.workshops.find((w) => w.plotId === plotId);
    if (workshop && this.options.onSelectWorkshop) this.options.onSelectWorkshop(workshop.id, plotId);
    else this.options.onSelectPlot?.(plotId);
  }

  private readonly tick = (ticker: Ticker): void => {
    const { app, scene, camera } = this;
    if (!app || !scene || !camera) return;
    const dt = Math.min(MAX_FRAME_SECONDS, ticker.deltaMS / 1000);
    camera.setViewport(app.screen.width, app.screen.height);
    camera.update(dt);
    camera.applyToContainer(scene);

    const lead = this.clock.leadMinutes(performance.now());
    const minute = (this.view?.minute ?? 12 * 60) + lead;
    scene.update(dt, lead, minute, ambientLightAt(minuteOfDay(minute)));
    this.updateRoutes(scene);
  };

  /** At most one path search per frame, and only after the pointer or world moved. */
  private updateRoutes(scene: StageScene): void {
    const mine = this.view && viewerPawnOf(this.view);
    const hero = mine ? scene.sorted.heroPawn(mine.dynasty.id, mine.pawn.memberId) : null;
    if (mine && hero) scene.roads.setTravelPath(mine.pawn.travel, hero.foot);
    if (!this.hoverDirty) return;
    this.hoverDirty = false;
    const target = this.hoverPoint;
    scene.roads.setHoverRoute(target && hero ? findWalkRoute(getTownGraph(this.townId), hero.foot, target) : null);
  }
}
