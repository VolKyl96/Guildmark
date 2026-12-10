import type { Vec2 } from "@guildmark/core";

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.25;
export const CAMERA_MARGIN_PX = 80;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Pure camera math: `screen = world * zoom + offset`. No DOM, no PixiJS. */
export class CameraTransform {
  zoom = 1;
  offsetX = 0;
  offsetY = 0;
  viewWidth = 0;
  viewHeight = 0;

  constructor(
    public worldWidth: number,
    public worldHeight: number,
    readonly margin: number = CAMERA_MARGIN_PX
  ) {}

  setWorldSize(width: number, height: number): void {
    this.worldWidth = width;
    this.worldHeight = height;
    this.clamp();
  }

  setViewport(width: number, height: number): void {
    this.viewWidth = width;
    this.viewHeight = height;
  }

  worldToScreen(p: Vec2): Vec2 {
    return { x: p.x * this.zoom + this.offsetX, y: p.y * this.zoom + this.offsetY };
  }

  screenToWorld(p: Vec2): Vec2 {
    return { x: (p.x - this.offsetX) / this.zoom, y: (p.y - this.offsetY) / this.zoom };
  }

  /** Changes zoom while the world point under `anchor` (screen px) stays put. */
  zoomAt(anchor: Vec2, zoom: number): void {
    const world = this.screenToWorld(anchor);
    this.zoom = clampZoom(zoom);
    this.offsetX = anchor.x - world.x * this.zoom;
    this.offsetY = anchor.y - world.y * this.zoom;
  }

  panBy(dx: number, dy: number): void {
    this.offsetX += dx;
    this.offsetY += dy;
  }

  centerOn(p: Vec2, zoom: number = this.zoom): void {
    this.zoom = clampZoom(zoom);
    this.offsetX = this.viewWidth / 2 - p.x * this.zoom;
    this.offsetY = this.viewHeight / 2 - p.y * this.zoom;
  }

  /** Keeps the view inside the map (plus margin); centres an axis the map cannot fill. */
  clamp(): void {
    this.offsetX = this.clampAxis(this.offsetX, this.viewWidth, this.worldWidth);
    this.offsetY = this.clampAxis(this.offsetY, this.viewHeight, this.worldHeight);
  }

  private clampAxis(offset: number, view: number, world: number): number {
    if (view <= 0) return offset;
    if ((world + 2 * this.margin) * this.zoom <= view) return (view - world * this.zoom) / 2;
    const min = view - (world + this.margin) * this.zoom;
    const max = this.margin * this.zoom;
    return Math.min(max, Math.max(min, offset));
  }
}
