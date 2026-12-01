import { useRef, useState } from "preact/hooks";
import { getSampledSplines, type NavGraph, type TownFairnessReport, type Vec2 } from "@guildmark/core";
import {
  addNode,
  addPlaza,
  addPlot,
  addSpline,
  addTrigger,
  clampToTown,
  dragTo,
  type DragPart,
  type EditorTool,
  type Selection,
} from "./draft";

export interface EditorCanvasProps {
  readonly graph: NavGraph;
  readonly tool: EditorTool;
  readonly selected: Selection | null;
  readonly showHeatmap: boolean;
  readonly fairness: TownFairnessReport;
  readonly onChange: (graph: NavGraph, select?: Selection | null) => void;
  readonly onSelect: (selection: Selection | null) => void;
}

const COOL = [122, 132, 146]; // slate
const HOT = [217, 72, 43]; // #d9482b vermilion
const heatColor = (heat: number) =>
  `rgb(${COOL.map((c, i) => Math.round(c + (HOT[i] - c) * heat)).join(",")})`;

const PLOT_FILL = { civic: "#3b3127", manor: "#4a3a22", workshop: "#2e2a22", tavern: "#3a2a24", resource: "#28301f" } as const;
const PLACERS: Partial<Record<EditorTool, (graph: NavGraph, at: Vec2) => [NavGraph, Selection]>> = {
  add_node: addNode,
  add_plaza: addPlaza,
  add_plot: addPlot,
  add_trigger: addTrigger,
};
const polyPoints = (pts: readonly Vec2[]) => pts.map((p) => `${p.x},${p.y}`).join(" ");
const finite = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : 0);

/** Interactive SVG town map: click-to-place for `add_*` tools, pointer drag for handles. */
export function EditorCanvas({ graph, tool, selected, showHeatmap, fairness, onChange, onSelect }: EditorCanvasProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ sel: Selection; part: DragPart } | null>(null);
  const [splineFrom, setSplineFrom] = useState<string | null>(null);
  const sampled = getSampledSplines(graph);
  const scores = new Map(fairness.manors.map((m) => [m.plotId, m.fairnessScore]));
  const isSel = (kind: Selection["kind"], id: string) => selected?.kind === kind && selected.id === id;

  const toWorld = (event: PointerEvent): Vec2 => {
    const ctm = svg.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    return clampToTown(graph, p);
  };

  /** Without a `part` the entity is select-only (plazas and streets move via their nodes). */
  const grab = (sel: Selection, part?: DragPart) => (event: PointerEvent) => {
    if (Object.hasOwn(PLACERS, tool)) return; // placement clicks fall through to the background
    event.stopPropagation();
    if (tool === "add_spline" && sel.kind === "node") {
      if (splineFrom === null) return setSplineFrom(sel.id);
      const made = addSpline(graph, splineFrom, sel.id);
      setSplineFrom(null);
      if (made) onChange(made[0], made[1]);
      return;
    }
    onSelect(sel);
    if (tool !== "select" || !part) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    drag.current = { sel, part };
  };

  const onBackground = (event: PointerEvent) => {
    const at = toWorld(event);
    const place = Object.hasOwn(PLACERS, tool) ? PLACERS[tool] : undefined;
    if (place) {
      const [next, sel] = place(graph, at);
      onChange(next, sel);
    } else {
      setSplineFrom(null);
      onSelect(null);
    }
  };

  const onMove = (event: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    onChange(dragTo(graph, d.sel, d.part, toWorld(event)));
  };

  const endDrag = () => {
    drag.current = null;
  };

  return (
    <svg
      ref={svg}
      class="gm-editor-canvas"
      viewBox={`0 0 ${graph.width} ${graph.height}`}
      data-tool={tool}
      onPointerDown={onBackground}
      onPointerMove={onMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <rect x={0} y={0} width={graph.width} height={graph.height} fill="#1d1813" />

      {graph.barriers.map((b) => (
        <polyline
          key={b.id}
          points={polyPoints(b.polyline)}
          fill="none"
          stroke={b.kind === "brook" ? "#3d6f86" : "#5b4a3a"}
          stroke-width={b.kind === "brook" ? 22 : 10}
          stroke-dasharray={b.kind === "cliff" ? "18 10" : undefined}
          pointer-events="none"
        />
      ))}

      {graph.plazas.map((pl) => (
        <polygon
          key={pl.id}
          points={polyPoints(pl.polygon)}
          class="gm-editor-hit"
          fill="#3a3024"
          stroke={isSel("plaza", pl.id) ? "#f0d58a" : "#8a7350"}
          stroke-width={isSel("plaza", pl.id) ? 6 : 3}
          onPointerDown={grab({ kind: "plaza", id: pl.id })}
        />
      ))}

      {graph.splines.map((sp) => {
        const heat = finite(fairness.splineHeat[sp.id]);
        const pts = sampled.get(sp.id)?.points ?? sp.controlPoints;
        return (
          <polyline
            key={sp.id}
            data-heat={showHeatmap ? heat.toFixed(2) : undefined}
            class="gm-editor-hit"
            points={polyPoints(pts)}
            fill="none"
            stroke={isSel("spline", sp.id) ? "#f0d58a" : showHeatmap ? heatColor(heat) : sp.isBridge ? "#a88a55" : "#c9a24a"}
            stroke-width={Math.max(6, sp.widthPx * 0.6)}
            stroke-linecap="round"
            stroke-linejoin="round"
            onPointerDown={grab({ kind: "spline", id: sp.id })}
          />
        );
      })}

      {graph.plots.map((p) => {
        const score = scores.get(p.id);
        return (
          <g key={p.id} data-plot={p.id}>
            <rect
              class="gm-editor-hit"
              x={p.center.x - p.size.w / 2}
              y={p.center.y - p.size.h / 2}
              width={p.size.w}
              height={p.size.h}
              fill={showHeatmap && score !== undefined ? heatColor(1 - score / 100) : PLOT_FILL[p.kind]}
              fill-opacity={showHeatmap && score !== undefined ? 0.45 : 1}
              stroke={isSel("plot", p.id) ? "#f0d58a" : "#8a7350"}
              stroke-width={isSel("plot", p.id) ? 6 : 2}
              onPointerDown={grab({ kind: "plot", id: p.id }, "plot")}
            />
            <circle
              class="gm-editor-hit"
              cx={p.doorway.x}
              cy={p.doorway.y}
              r={10}
              fill="#e0705c"
              onPointerDown={grab({ kind: "plot", id: p.id }, "doorway")}
            />
            {showHeatmap && score !== undefined && (
              <text x={p.center.x} y={p.center.y + 10} text-anchor="middle" fontSize={30} fill={heatColor(1 - score / 100)} pointer-events="none">
                {score}
              </text>
            )}
          </g>
        );
      })}

      {graph.triggers.map((g) => (
        <g key={g.id}>
          <line x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y} stroke={g.type === "gate_toll" ? "#c9a24a" : "#7f9c62"} stroke-width={8} stroke-dasharray="12 6" class="gm-editor-hit" onPointerDown={grab({ kind: "trigger", id: g.id })} />
          {isSel("trigger", g.id) &&
            (["trigger_a", "trigger_b"] as const).map((part) => {
              const end = part === "trigger_a" ? g.a : g.b;
              return <circle key={part} class="gm-editor-hit" cx={end.x} cy={end.y} r={12} fill="#f0d58a" onPointerDown={grab({ kind: "trigger", id: g.id }, part)} />;
            })}
        </g>
      ))}

      {graph.nodes.map((n) => (
        <circle
          key={n.id}
          data-node={n.id}
          class="gm-editor-hit"
          cx={n.x}
          cy={n.y}
          r={isSel("node", n.id) || splineFrom === n.id ? 16 : 11}
          fill={splineFrom === n.id ? "#e0705c" : n.plazaId ? "#8a7350" : "#efe4cc"}
          stroke={isSel("node", n.id) ? "#f0d58a" : "#171310"}
          stroke-width={4}
          onPointerDown={grab({ kind: "node", id: n.id }, "node")}
        />
      ))}
    </svg>
  );
}
