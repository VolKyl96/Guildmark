export type FoleyCue = "parchment" | "coin" | "seal";

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => {});
  return context;
}

function envelope(ctx: AudioContext, peak: number, seconds: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  gain.connect(ctx.destination);
  return gain;
}

function tone(ctx: AudioContext, from: number, to: number, peak: number, seconds: number, delay = 0): void {
  const osc = ctx.createOscillator();
  const start = ctx.currentTime + delay;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + seconds);
  osc.connect(envelope(ctx, peak, seconds + delay));
  osc.start(start);
  osc.stop(start + seconds);
}

/** A short band-passed noise burst: a page turning. */
function rustle(ctx: AudioContext): void {
  const seconds = 0.16;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2400;
  filter.Q.value = 0.7;
  source.connect(filter);
  filter.connect(envelope(ctx, 0.06, seconds));
  source.start();
}

/** Subtle tactile cue. Silently does nothing where WebAudio is unavailable. */
export function playFoley(cue: FoleyCue): void {
  try {
    const ctx = audio();
    if (!ctx) return;
    if (cue === "parchment") rustle(ctx);
    else if (cue === "coin") {
      tone(ctx, 2093, 2050, 0.05, 0.12);
      tone(ctx, 2794, 2740, 0.035, 0.16, 0.05);
    } else {
      tone(ctx, 150, 55, 0.18, 0.22);
    }
  } catch (error) {
    console.warn("foley unavailable", error);
  }
}
