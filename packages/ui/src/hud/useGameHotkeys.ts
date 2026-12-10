import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";
import type { WorldPace } from "@guildmark/core";
import type { StageEngine } from "@guildmark/renderer";
import { playFoley } from "../audio/foley";
import { useStore } from "../store/store";

const PACE_KEYS: Readonly<Record<string, WorldPace>> = { Digit1: 1, Digit2: 2, Digit3: 4 };

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLElement && target.isContentEditable);

/**
 * Game-screen shortcuts. They match `event.code` (the physical key), so Ukrainian
 * and English keyboard layouts behave identically.
 */
export function useGameHotkeys(engine: RefObject<StageEngine>): void {
  const store = useStore();

  useEffect(() => {
    const setPace = (pace: WorldPace) => {
      playFoley("parchment");
      store.dispatchCommand({ type: "setPace", pace });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      const { code } = event;
      // Suppress page scroll, focused-button activation and reload, even on auto-repeat.
      if (code === "Space" || code === "F5") event.preventDefault();
      if (event.repeat) return;
      if (code === "Space") {
        if (store.getState().isGuest) return;
        setPace(store.getState().worldView.pace === 0 ? 1 : 0);
      } else if (Object.hasOwn(PACE_KEYS, code)) {
        if (store.getState().isGuest) return;
        setPace(PACE_KEYS[code]);
      } else if (code === "KeyB") {
        playFoley("parchment");
        if (store.getState().openBookTab !== null) store.closeOverlays();
        else store.openBook("lineage");
      } else if (code === "KeyC" || code === "Home") {
        engine.current?.centerOnViewerHero();
      } else if (code === "F5") {
        if (store.getState().isGuest) return;
        void store.saveGame("quicksave").then((ok) => {
          if (ok) playFoley("seal");
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, engine]);
}
