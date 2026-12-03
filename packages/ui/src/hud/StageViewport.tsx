import { useEffect, useRef, useState } from "preact/hooks";
import { getTownGraph, t, type TownId, type Vec2 } from "@guildmark/core";
import type { StageEngine } from "@guildmark/renderer";
import { activeKinsman } from "../play";
import { useSelector, useStore, type AppState } from "../store/store";

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

const clampToTown = (pt: Vec2, townId: TownId): Vec2 => {
  const town = getTownGraph(townId);
  return {
    x: clamp(pt.x, town.width),
    y: clamp(pt.y, town.height),
  };
};

/**
 * Hosts the PixiJS town. Snapshots are pushed imperatively from a plain store
 * subscription, so neither world ticks nor camera motion re-render this tree.
 */
export function StageViewport({ onEngine }: { readonly onEngine?: (engine: StageEngine | null) => void }) {
  const store = useStore();
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let engine: StageEngine | null = null;
    let unsubscribe: (() => void) | null = null;

    const start = async () => {
      // Loaded lazily: PixiJS needs a real browser and stays out of server renders.
      const { StageEngine } = await import("@guildmark/renderer");
      if (disposed || !host.current) return;
      let pushed: AppState = store.getState();
      engine = new StageEngine({
        locale: pushed.locale,
        onGroundClick: (pt) => {
          const { worldView, selectedMemberId } = store.getState();
          const memberId = activeKinsman(worldView, selectedMemberId)?.member.id;
          store.dispatchCommand({ type: "moveHero", target: clampToTown(pt, worldView.townId), ...(memberId ? { memberId } : {}) });
        },
        onSelectWorkshop: (workshopId) => store.openWorkshop(workshopId),
        onSelectPlot: (plotId) => store.selectPlot(plotId),
      });
      engine.setWorldView(pushed.worldView);
      engine.setSelectedPlot(pushed.selectedPlotId);
      const live = engine;
      unsubscribe = store.subscribe(() => {
        const next = store.getState();
        if (next.worldView !== pushed.worldView) live.setWorldView(next.worldView);
        if (next.locale !== pushed.locale) live.setLocale(next.locale);
        if (next.selectedPlotId !== pushed.selectedPlotId) live.setSelectedPlot(next.selectedPlotId);
        pushed = next;
      });
      await live.mount(host.current);
      if (!disposed) onEngine?.(live);
    };

    start().catch((error: unknown) => {
      console.error("stage failed to start", error);
      if (!disposed) setFailed(true);
    });

    return () => {
      disposed = true;
      unsubscribe?.();
      onEngine?.(null);
      engine?.destroy();
    };
  }, [store]);

  return (
    <div class="gm-stage">
      <div class="gm-stage-host" ref={host} />
      {failed && <StageFailure />}
    </div>
  );
}

function StageFailure() {
  const locale = useSelector((s) => s.locale);
  return (
    <p class="gm-card gm-stage-error" role="alert">
      {t("stage.error", locale)}
    </p>
  );
}
