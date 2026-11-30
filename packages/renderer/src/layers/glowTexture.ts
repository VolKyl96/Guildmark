import { Sprite, Texture } from "pixi.js";

export const GLOW_TEXTURE_SIZE = 128;

/** White radial falloff baked once on an offscreen canvas; tinted per sprite. */
export function createGlowTexture(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = GLOW_TEXTURE_SIZE;
  canvas.height = GLOW_TEXTURE_SIZE;
  const ctx = canvas.getContext("2d")!;
  const r = GLOW_TEXTURE_SIZE / 2;
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.25, "rgba(255,255,255,0.62)");
  gradient.addColorStop(0.6, "rgba(255,255,255,0.2)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, GLOW_TEXTURE_SIZE, GLOW_TEXTURE_SIZE);
  // skipCache: each engine instance owns (and destroys) its own texture.
  return Texture.from(canvas, true);
}

export function glowSprite(texture: Texture, tint: number, width: number, height: number = width): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.tint = tint;
  sprite.width = width;
  sprite.height = height;
  return sprite;
}
