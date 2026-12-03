import { getTownGraph, type AmbientLightState, type Season, type TownId } from "@guildmark/core";
import { Container, Graphics, type Sprite, type Texture } from "pixi.js";
import { jitter, walkPolyline } from "../paint";
import { glowSprite } from "./glowTexture";

const DAWN_MINUTE = 360;
const MIST_SPAN_MINUTES = 110;
const CLOUD_COUNT = 6;
const PARTICLE_COUNT = 140;
const WRAP_PAD_PX = 300;

interface ParticleStyle {
  readonly colors: readonly number[];
  readonly count: number;
  readonly fallPxPerSec: number;
  readonly driftPxPerSec: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly spin: number;
}

const PARTICLES: Readonly<Record<Season, ParticleStyle>> = {
  spring: { colors: [0xf4e7a1, 0xf6d9de], count: 80, fallPxPerSec: 8, driftPxPerSec: 18, radiusX: 2, radiusY: 2, spin: 0 },
  summer: { colors: [0xf7e7b0], count: 40, fallPxPerSec: -4, driftPxPerSec: 10, radiusX: 1.5, radiusY: 1.5, spin: 0 },
  autumn: { colors: [0xc26a28, 0x9c3f1e, 0xd39a33], count: 90, fallPxPerSec: 34, driftPxPerSec: 28, radiusX: 4.5, radiusY: 2.5, spin: 2.2 },
  winter: { colors: [0xffffff, 0xdfe8f0], count: PARTICLE_COUNT, fallPxPerSec: 28, driftPxPerSec: 9, radiusX: 2.4, radiusY: 2.4, spin: 0 },
};

function wrap(v: number, span: number): number {
  return ((v % span) + span) % span;
}

/**
 * Atmosphere in two planes: `this` (cloud shadows, river/brook mist) sits under the
 * night veil, `particles` drift above the scene.
 */
export class WeatherLayer extends Container {
  readonly particles = new Container();
  private readonly clouds: Sprite[] = [];
  private readonly mist = new Container();
  private readonly flakes: Graphics[] = [];
  private season: Season | null = null;
  private clock = 0;

  constructor(glow: Texture, private readonly townId: TownId = "kronburg") {
    super();
    this.eventMode = "none";
    this.particles.eventMode = "none";
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const cloud = glowSprite(glow, 0x1c2430, 520 + jitter("cloud-w", i) * 320, 240 + jitter("cloud-h", i) * 160);
      this.clouds.push(cloud);
      this.addChild(cloud);
    }
    for (const brook of getTownGraph(this.townId).barriers.filter((b) => b.kind === "brook")) {
      walkPolyline(brook.polyline, 160, (pt, tangent, i) => {
        const ribbon = glowSprite(glow, 0xe8eef0, 270, 62);
        ribbon.position.set(pt.x, pt.y + (jitter(`${brook.id}-mist`, i) - 0.5) * 30);
        ribbon.rotation = Math.atan2(tangent.y, tangent.x) + (tangent.x < 0 ? Math.PI : 0);
        this.mist.addChild(ribbon);
      });
    }
    this.addChild(this.mist);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const flake = new Graphics();
      this.flakes.push(flake);
      this.particles.addChild(flake);
    }
    this.setSeason("spring");
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    const style = PARTICLES[season];
    this.flakes.forEach((flake, i) => {
      flake.clear().ellipse(0, 0, style.radiusX, style.radiusY).fill(style.colors[i % style.colors.length]);
      flake.visible = i < style.count;
      flake.alpha = 0.55 + jitter("flake-a", i) * 0.4;
    });
  }

  update(dtSeconds: number, ambient: AmbientLightState, minuteOfDay: number): void {
    this.clock += dtSeconds;
    const { width, height } = getTownGraph(this.townId);
    const daylight = Math.max(0, 1 - ambient.darkness * 2.5);
    this.clouds.forEach((cloud, i) => {
      cloud.visible = daylight > 0.01;
      cloud.alpha = 0.2 * daylight;
      cloud.x = wrap(jitter("cloud-x", i) * width + this.clock * (9 + i * 2), width + 2 * WRAP_PAD_PX) - WRAP_PAD_PX;
      cloud.y = jitter("cloud-y", i) * height;
    });

    const mistSpan = this.townId === "nebelsteg" ? MIST_SPAN_MINUTES * 1.4 : MIST_SPAN_MINUTES;
    const mist = Math.max(0, 1 - Math.abs(minuteOfDay - DAWN_MINUTE) / mistSpan);
    this.mist.visible = mist > 0.01;
    this.mist.alpha = mist * (this.townId === "nebelsteg" ? 0.78 : 0.65);
    if (this.mist.visible) this.mist.x = Math.sin(this.clock * 0.18) * 26;

    const style = PARTICLES[this.season!];
    for (let i = 0; i < style.count; i++) {
      const flake = this.flakes[i];
      const sway = Math.sin(this.clock * 1.3 + i) * 12;
      flake.x = wrap(jitter("flake-x", i) * width + this.clock * style.driftPxPerSec, width) + sway;
      flake.y = wrap(jitter("flake-y", i) * height + this.clock * style.fallPxPerSec * (0.7 + (i % 5) * 0.15), height);
      flake.rotation = this.clock * style.spin + i;
    }
  }
}
