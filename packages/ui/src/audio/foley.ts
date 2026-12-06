import { acquireFoleyDestination } from "./audioBus";

export const FOLEY_CUES = ["parchment", "coin", "seal", "gavel", "dice", "horn", "anvil", "bell"] as const;
export type FoleyCue = (typeof FOLEY_CUES)[number];

function envelope(ctx: AudioContext, output: AudioNode, peak: number, seconds: number, delay = 0): GainNode {
  const gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  gain.gain.setValueAtTime(peak, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  gain.connect(output);
  return gain;
}

function tone(
  ctx: AudioContext,
  output: AudioNode,
  from: number,
  to: number,
  peak: number,
  seconds: number,
  delay = 0,
  type: OscillatorType = "sine"
): void {
  const osc = ctx.createOscillator();
  const start = ctx.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
  osc.connect(envelope(ctx, output, peak, seconds, delay));
  osc.start(start);
  osc.stop(start + seconds + 0.01);
}

/** Deterministic noise burst with linear fade, avoiding Math.random(). */
function noiseBurst(
  ctx: AudioContext,
  output: AudioNode,
  seconds: number,
  filterType: BiquadFilterType,
  frequency: number,
  q: number,
  peak: number,
  delay = 0,
  seedInit = 0x1a2b3c4d
): void {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = seedInit >>> 0;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const sample = (seed / 0xffffffff) * 2 - 1;
    data[i] = sample * (1 - i / data.length);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  source.connect(filter);
  filter.connect(envelope(ctx, output, peak, seconds, delay));
  source.start(ctx.currentTime + delay);
}

/** Subtle tactile cue routed through the audio bus. Silently does nothing when muted or WebAudio is absent. */
export function playFoley(cue: FoleyCue): void {
  try {
    const dest = acquireFoleyDestination();
    if (!dest) return;
    const { ctx, output } = dest;

    switch (cue) {
      case "parchment":
        noiseBurst(ctx, output, 0.16, "bandpass", 2400, 0.7, 0.06, 0, 0x918273);
        break;
      case "coin":
        tone(ctx, output, 2093, 2050, 0.05, 0.12);
        tone(ctx, output, 2794, 2740, 0.035, 0.16, 0.05);
        break;
      case "seal":
        tone(ctx, output, 150, 55, 0.18, 0.22);
        break;
      case "gavel":
        tone(ctx, output, 320, 95, 0.15, 0.14);
        noiseBurst(ctx, output, 0.045, "highpass", 1100, 0.9, 0.07, 0.005, 0x44332211);
        break;
      case "dice":
        noiseBurst(ctx, output, 0.03, "highpass", 1800, 1.2, 0.07, 0, 0x11223344);
        noiseBurst(ctx, output, 0.03, "highpass", 2100, 1.2, 0.06, 0.045, 0x55667788);
        noiseBurst(ctx, output, 0.035, "highpass", 1950, 1.1, 0.055, 0.095, 0x99aabbcc);
        break;
      case "horn":
        tone(ctx, output, 220, 226, 0.08, 0.36, 0, "triangle");
        tone(ctx, output, 330, 338, 0.06, 0.38, 0.02, "triangle");
        break;
      case "anvil":
        tone(ctx, output, 880, 860, 0.1, 0.22, 0, "triangle");
        tone(ctx, output, 1340, 1310, 0.075, 0.18, 0.01, "sine");
        noiseBurst(ctx, output, 0.04, "bandpass", 3200, 2.0, 0.05, 0, 0x771199);
        break;
      case "bell":
        tone(ctx, output, 523.25, 521, 0.09, 0.62, 0, "sine");
        tone(ctx, output, 1046.5, 1042, 0.055, 0.52, 0.01, "sine");
        tone(ctx, output, 1568, 1560, 0.03, 0.42, 0.015, "triangle");
        break;
    }
  } catch (error) {
    console.warn("foley unavailable", error);
  }
}
