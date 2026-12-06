import type { Season, TownId } from "@guildmark/core";

export type AudioChannel = "master" | "ambience" | "foley";

export interface AudioSettings {
  readonly master: number;
  readonly ambience: number;
  readonly foley: number;
  readonly muted: boolean;
}

export const AUDIO_STORAGE_KEY = "guildmark:audio:v1";

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.75,
  ambience: 0.55,
  foley: 0.8,
  muted: false,
};

function clamp01(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function loadSettings(): AudioSettings {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_AUDIO_SETTINGS;
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      master: clamp01(parsed.master, DEFAULT_AUDIO_SETTINGS.master),
      ambience: clamp01(parsed.ambience, DEFAULT_AUDIO_SETTINGS.ambience),
      foley: clamp01(parsed.foley, DEFAULT_AUDIO_SETTINGS.foley),
      muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_AUDIO_SETTINGS.muted,
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

function saveSettings(next: AudioSettings): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

let settings: AudioSettings = loadSettings();
const listeners = new Set<() => void>();

interface AmbienceState {
  active: boolean;
  townId: TownId;
  season: Season;
  darkness: number;
}

let ambienceState: AmbienceState = {
  active: false,
  townId: "kronburg",
  season: "spring",
  darkness: 0,
};

interface BusNodes {
  readonly ctx: AudioContext;
  readonly masterGain: GainNode;
  readonly ambienceGain: GainNode;
  readonly foleyGain: GainNode;
  readonly waterFilter: BiquadFilterNode;
  readonly waterGain: GainNode;
  readonly windFilter: BiquadFilterNode;
  readonly windGain: GainNode;
}

let nodes: BusNodes | null = null;
let lastSeasonChime: string | null = null;

function createNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x51a7c3d9;
  let pink = 0;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    pink = pink * 0.94 + white * 0.06;
    data[i] = Math.max(-1, Math.min(1, pink * 3.2));
  }
  return buffer;
}

function ensureGraph(): BusNodes | null {
  if (typeof AudioContext === "undefined") return null;
  if (nodes) {
    if (nodes.ctx.state === "suspended") void nodes.ctx.resume().catch(() => {});
    return nodes;
  }
  const ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});

  const masterGain = ctx.createGain();
  const ambienceGain = ctx.createGain();
  const foleyGain = ctx.createGain();
  ambienceGain.connect(masterGain);
  foleyGain.connect(masterGain);
  masterGain.connect(ctx.destination);

  // Continuous filtered water & gentle wind bed using loopable deterministic noise.
  const noiseBuffer = createNoiseBuffer(ctx, 4);
  const waterSrc = ctx.createBufferSource();
  waterSrc.buffer = noiseBuffer;
  waterSrc.loop = true;
  const waterFilter = ctx.createBiquadFilter();
  waterFilter.type = "bandpass";
  waterFilter.frequency.value = 460;
  waterFilter.Q.value = 0.65;
  const waterGain = ctx.createGain();
  waterGain.gain.value = 0.28;
  waterSrc.connect(waterFilter);
  waterFilter.connect(waterGain);
  waterGain.connect(ambienceGain);
  waterSrc.start();

  const windSrc = ctx.createBufferSource();
  windSrc.buffer = noiseBuffer;
  windSrc.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "lowpass";
  windFilter.frequency.value = 340;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.16;
  const windLfo = ctx.createOscillator();
  windLfo.frequency.value = 0.12;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.07;
  windLfo.connect(lfoDepth);
  lfoDepth.connect(windGain.gain);
  windSrc.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(ambienceGain);
  windSrc.start();
  windLfo.start();

  nodes = { ctx, masterGain, ambienceGain, foleyGain, waterFilter, waterGain, windFilter, windGain };
  applyGains();
  return nodes;
}

const SEASON_CHIMES: Readonly<Record<Season, readonly [number, number]>> = {
  spring: [392.0, 493.88],
  summer: [440.0, 554.37],
  autumn: [329.63, 440.0],
  winter: [293.66, 392.0],
};

function applyGains(): void {
  if (!nodes) return;
  const t = nodes.ctx.currentTime;
  const effectiveMaster = settings.muted ? 0 : settings.master;
  nodes.masterGain.gain.setTargetAtTime(effectiveMaster, t, 0.04);
  nodes.foleyGain.gain.setTargetAtTime(settings.foley, t, 0.04);
  nodes.ambienceGain.gain.setTargetAtTime(ambienceState.active ? settings.ambience : 0, t, 0.12);

  // Kronburg features a brisk narrow millstream brook; Nebelsteg has wider deep river channels.
  const isNebelsteg = ambienceState.townId === "nebelsteg";
  const nightCutoff = 1 - Math.min(0.6, Math.max(0, ambienceState.darkness)) * 0.45;
  nodes.waterFilter.type = isNebelsteg ? "lowpass" : "bandpass";
  nodes.waterFilter.frequency.setTargetAtTime((isNebelsteg ? 260 : 480) * nightCutoff, t, 0.25);
  nodes.waterGain.gain.setTargetAtTime(isNebelsteg ? 0.34 : 0.22, t, 0.25);
  nodes.windFilter.frequency.setTargetAtTime(360 * nightCutoff, t, 0.25);
}

function playSeasonMotif(bus: BusNodes, season: Season): void {
  const [f1, f2] = SEASON_CHIMES[season];
  const now = bus.ctx.currentTime;
  for (const [idx, freq] of [f1, f2].entries()) {
    const osc = bus.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now + idx * 0.26);
    const gain = bus.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now + idx * 0.26);
    gain.gain.linearRampToValueAtTime(0.04, now + idx * 0.26 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.26 + 0.75);
    osc.connect(gain);
    gain.connect(bus.ambienceGain);
    osc.start(now + idx * 0.26);
    osc.stop(now + idx * 0.26 + 0.8);
  }
}

export function getAudioSettings(): AudioSettings {
  return settings;
}

export function subscribeAudioSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateAudioSettings(patch: Partial<AudioSettings>): AudioSettings {
  settings = {
    master: patch.master !== undefined ? clamp01(patch.master, settings.master) : settings.master,
    ambience: patch.ambience !== undefined ? clamp01(patch.ambience, settings.ambience) : settings.ambience,
    foley: patch.foley !== undefined ? clamp01(patch.foley, settings.foley) : settings.foley,
    muted: typeof patch.muted === "boolean" ? patch.muted : settings.muted,
  };
  saveSettings(settings);
  applyGains();
  for (const listener of listeners) listener();
  return settings;
}

export function toggleAudioMute(): AudioSettings {
  return updateAudioSettings({ muted: !settings.muted });
}

/** Acquires the routed foley output node when WebAudio is available and audible. */
export function acquireFoleyDestination(): { ctx: AudioContext; output: AudioNode } | null {
  if (settings.muted || settings.master <= 0 || settings.foley <= 0) return null;
  const bus = ensureGraph();
  return bus ? { ctx: bus.ctx, output: bus.foleyGain } : null;
}

/** Updates continuous procedural town ambience & plays subtle sparse season chimes cleanly. */
export function syncTownAmbience(next: AmbienceState): void {
  ambienceState = next;
  if (typeof AudioContext === "undefined") return;
  if (!next.active || settings.muted || settings.master <= 0 || settings.ambience <= 0) {
    applyGains();
    return;
  }
  const bus = ensureGraph();
  if (!bus) return;
  applyGains();
  const motifKey = `${next.townId}:${next.season}`;
  if (motifKey !== lastSeasonChime) {
    lastSeasonChime = motifKey;
    playSeasonMotif(bus, next.season);
  }
}
