import type { Vec2 } from "@guildmark/core";
import type { Container } from "pixi.js";
import { CameraTransform, clampZoom } from "./CameraTransform";

export { CameraTransform, MIN_ZOOM, MAX_ZOOM, CAMERA_MARGIN_PX, clampZoom } from "./CameraTransform";

export const CLICK_DRAG_THRESHOLD_PX = 6;
const ZOOM_RATE = 18;
const PAN_DAMPING = 6;
const STOP_SPEED_PX_PER_SEC = 8;
const MAX_FLICK_PX_PER_SEC = 4000;
const FLICK_STALE_MS = 80;
const WHEEL_SENSITIVITY = 0.0015;
const WHEEL_LINE_PX = 16;

export interface Camera2DOptions {
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly onWorldClick?: (worldPt: Vec2) => void;
  /** `null` when the pointer leaves the canvas or a pan begins. */
  readonly onWorldHover?: (worldPt: Vec2 | null) => void;
  /** Fired when a gesture ends without producing a click. */
  readonly onDragEnd?: () => void;
}

interface Gesture {
  readonly id: number;
  readonly button: number;
  last: Vec2;
  lastTimeMs: number;
  totalDragPx: number;
  pendingX: number;
  pendingY: number;
  panning: boolean;
}

export class Camera2D {
  readonly transform: CameraTransform;
  private gesture: Gesture | null = null;
  private velocityX = 0;
  private velocityY = 0;
  private zoomTarget: number | null = null;
  private zoomAnchor: Vec2 = { x: 0, y: 0 };
  private detachListeners: (() => void) | null = null;

  constructor(private readonly options: Camera2DOptions) {
    this.transform = new CameraTransform(options.worldWidth, options.worldHeight);
  }

  setWorldSize(width: number, height: number): void {
    this.gesture = null;
    this.stopMotion();
    this.transform.setWorldSize(width, height);
  }

  setViewport(width: number, height: number): void {
    const t = this.transform;
    if (t.viewWidth === width && t.viewHeight === height) return;
    // Keep the same world point in the middle across window resizes.
    const mid = t.viewWidth > 0 ? t.screenToWorld({ x: t.viewWidth / 2, y: t.viewHeight / 2 }) : null;
    t.setViewport(width, height);
    if (mid) t.centerOn(mid);
    t.clamp();
  }

  centerOn(worldPt: Vec2, zoom?: number): void {
    this.stopMotion();
    this.transform.centerOn(worldPt, zoom);
    this.transform.clamp();
  }

  wheel(screenPt: Vec2, deltaY: number): void {
    const from = this.zoomTarget ?? this.transform.zoom;
    this.zoomTarget = clampZoom(from * Math.exp(-deltaY * WHEEL_SENSITIVITY));
    this.zoomAnchor = screenPt;
    this.velocityX = 0;
    this.velocityY = 0;
  }

  pointerDown(id: number, screenPt: Vec2, button: number, timeMs: number): void {
    if (this.gesture) return;
    this.velocityX = 0;
    this.velocityY = 0;
    this.gesture = {
      id,
      button,
      last: screenPt,
      lastTimeMs: timeMs,
      totalDragPx: 0,
      pendingX: 0,
      pendingY: 0,
      panning: false,
    };
  }

  pointerMove(id: number, screenPt: Vec2, timeMs: number): void {
    const g = this.gesture;
    if (!g) {
      this.options.onWorldHover?.(this.transform.screenToWorld(screenPt));
      return;
    }
    if (g.id !== id) return;
    let dx = screenPt.x - g.last.x;
    let dy = screenPt.y - g.last.y;
    const dtSec = Math.max(1, timeMs - g.lastTimeMs) / 1000;
    g.last = screenPt;
    g.lastTimeMs = timeMs;
    g.totalDragPx += Math.hypot(dx, dy);
    if (!g.panning) {
      g.pendingX += dx;
      g.pendingY += dy;
      if (g.totalDragPx < CLICK_DRAG_THRESHOLD_PX) return;
      g.panning = true;
      dx = g.pendingX;
      dy = g.pendingY;
      this.options.onWorldHover?.(null);
    }
    this.transform.panBy(dx, dy);
    this.transform.clamp();
    this.velocityX = this.velocityX * 0.4 + clampSpeed(dx / dtSec) * 0.6;
    this.velocityY = this.velocityY * 0.4 + clampSpeed(dy / dtSec) * 0.6;
  }

  pointerUp(id: number, screenPt: Vec2, timeMs: number): void {
    const g = this.gesture;
    if (!g || g.id !== id) return;
    this.gesture = null;
    if (!g.panning || timeMs - g.lastTimeMs > FLICK_STALE_MS) {
      this.velocityX = 0;
      this.velocityY = 0;
    }
    if (!g.panning && g.button === 0) {
      this.options.onWorldClick?.(this.transform.screenToWorld(screenPt));
    } else {
      this.options.onDragEnd?.();
    }
  }

  pointerCancel(id: number): void {
    if (this.gesture?.id !== id) return;
    this.gesture = null;
    this.velocityX = 0;
    this.velocityY = 0;
    this.options.onDragEnd?.();
  }

  /** Advances smooth zoom and inertial pan. */
  update(dtSeconds: number): void {
    const t = this.transform;
    if (this.zoomTarget !== null) {
      const k = 1 - Math.exp(-ZOOM_RATE * dtSeconds);
      const done = Math.abs(this.zoomTarget - t.zoom) < 0.001;
      t.zoomAt(this.zoomAnchor, done ? this.zoomTarget : t.zoom + (this.zoomTarget - t.zoom) * k);
      if (done) this.zoomTarget = null;
      t.clamp();
    }
    if (!this.gesture && (this.velocityX !== 0 || this.velocityY !== 0)) {
      t.panBy(this.velocityX * dtSeconds, this.velocityY * dtSeconds);
      t.clamp();
      const decay = Math.exp(-PAN_DAMPING * dtSeconds);
      this.velocityX *= decay;
      this.velocityY *= decay;
      if (Math.hypot(this.velocityX, this.velocityY) < STOP_SPEED_PX_PER_SEC) {
        this.velocityX = 0;
        this.velocityY = 0;
      }
    }
  }

  applyToContainer(worldContainer: Container): void {
    worldContainer.scale.set(this.transform.zoom);
    worldContainer.position.set(this.transform.offsetX, this.transform.offsetY);
  }

  /** Binds Pointer Events and the wheel to a canvas element. */
  attach(element: HTMLElement): void {
    this.detachListeners?.();
    const local = (e: MouseEvent): Vec2 => {
      const r = element.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      element.setPointerCapture(e.pointerId);
      this.pointerDown(e.pointerId, local(e), e.button, e.timeStamp);
    };
    const move = (e: PointerEvent) => this.pointerMove(e.pointerId, local(e), e.timeStamp);
    const up = (e: PointerEvent) => this.pointerUp(e.pointerId, local(e), e.timeStamp);
    const cancel = (e: PointerEvent) => this.pointerCancel(e.pointerId);
    const leave = () => this.options.onWorldHover?.(null);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.wheel(local(e), e.deltaMode === 1 ? e.deltaY * WHEEL_LINE_PX : e.deltaY);
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    element.addEventListener("lostpointercapture", cancel);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("wheel", wheel, { passive: false });
    element.style.touchAction = "none";
    this.detachListeners = () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
      element.removeEventListener("lostpointercapture", cancel);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("wheel", wheel);
    };
  }

  destroy(): void {
    this.detachListeners?.();
    this.detachListeners = null;
    this.gesture = null;
    this.stopMotion();
  }

  private stopMotion(): void {
    this.velocityX = 0;
    this.velocityY = 0;
    this.zoomTarget = null;
  }
}

function clampSpeed(v: number): number {
  return Math.max(-MAX_FLICK_PX_PER_SEC, Math.min(MAX_FLICK_PX_PER_SEC, v));
}
