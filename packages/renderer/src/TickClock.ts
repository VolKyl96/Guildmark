import type { WorldPace } from "@guildmark/core";

const DEFAULT_MS_PER_MINUTE = 500;

/**
 * Estimates how far (in game minutes) the render frame is past the latest
 * snapshot, learning the real tick rate from snapshot spacing. Never leads by
 * more than the size of the last tick, and not at all while paused.
 */
export class TickClock {
  private minute: number | null = null;
  private receivedAtMs = 0;
  private msPerMinute = DEFAULT_MS_PER_MINUTE;
  private lastStepMinutes = 1;
  private hasSample = false;
  private pace: WorldPace = 1;

  observe(minute: number, pace: WorldPace, nowMs: number): void {
    if (pace !== this.pace) {
      if (pace !== 0 && this.pace !== 0) this.msPerMinute *= this.pace / pace;
      this.pace = pace;
      // A pause or speed change makes the previous spacing meaningless.
      this.receivedAtMs = nowMs;
      this.minute = minute;
      return;
    }
    if (this.minute !== null && minute === this.minute) return;
    if (this.minute !== null && minute > this.minute) {
      const step = minute - this.minute;
      const sample = (nowMs - this.receivedAtMs) / step;
      // Ignore stalls (hidden window, host hiccup) so they don't poison the estimate.
      if (sample > 5 && sample < 5000) {
        this.msPerMinute = this.hasSample ? this.msPerMinute * 0.5 + sample * 0.5 : sample;
        this.hasSample = true;
      }
      this.lastStepMinutes = Math.min(step, 10);
    }
    this.minute = minute;
    this.receivedAtMs = nowMs;
  }

  leadMinutes(nowMs: number): number {
    if (this.pace === 0 || this.minute === null) return 0;
    return Math.min(this.lastStepMinutes, Math.max(0, nowMs - this.receivedAtMs) / this.msPerMinute);
  }
}
