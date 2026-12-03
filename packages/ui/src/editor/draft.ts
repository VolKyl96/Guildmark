import {
  analyzeTownFairness,
  getSampledSplines,
  getTownProfile,
  isTownId,
  m,
  snapToWalkable,
  t,
  validateTown,
  type I18nKey,
  type NavGraph,
  type PlotSpot,
  type TownFairnessReport,
  type TownValidationReport,
  type Vec2,
} from "@guildmark/core";

/** Pure draft-graph edits for the town editor. Every helper returns a new graph. */

export type EditorTool = "select" | "add_node" | "add_spline" | "add_plaza" | "add_plot" | "add_trigger";
export const EDITOR_TOOLS: readonly EditorTool[] = ["select", "add_node", "add_spline", "add_plaza", "add_plot", "add_trigger"];

export type EntityKind = "node" | "spline" | "plaza" | "plot" | "trigger";
export interface Selection {
  readonly kind: EntityKind;
  readonly id: string;
}

/** Which handle a pointer drag moves. */
export type DragPart = "node" | "plot" | "doorway" | "trigger_a" | "trigger_b";

const msg = (key: I18nKey) => m(t(key, "uk"), t(key, "en"));

/** Counter ids (`ed_node_3`) stay inside SAFE_ID_PATTERN and keep renders deterministic. */
export function nextId(graph: NavGraph, prefix: string): string {
  const used = new Set(
    [graph.nodes, graph.splines, graph.plazas, graph.plots, graph.triggers].flatMap((list) => list.map((e) => e.id))
  );
  let n = 1;
  const taken = (id: string) => used.has(id) || [...used].some((u) => u.startsWith(`${id}_`)); // plaza entry nodes derive from it
  while (taken(`ed_${prefix}_${n}`)) n += 1;
  return `ed_${prefix}_${n}`;
}

export const clampToTown = (graph: NavGraph, p: Vec2): Vec2 => ({
  x: Math.round(Math.max(0, Math.min(graph.width, p.x))),
  y: Math.round(Math.max(0, Math.min(graph.height, p.y))),
});

/** Analysis must never crash the editor: an unwalkable draft becomes a validation error. */
export function analyze(graph: NavGraph): { validation: TownValidationReport; fairness: TownFairnessReport } {
  try {
    return { validation: validateTown(graph), fairness: analyzeTownFairness(graph) };
  } catch (error) {
    return {
      validation: { valid: false, errors: [error instanceof Error ? error.message : String(error)], manorMeanMinutes: {} },
      fairness: { manors: [], spreadRatio: 1, splineHeat: {}, splineTrips: {} },
    };
  }
}

export function addNode(graph: NavGraph, at: Vec2): [NavGraph, Selection] {
  const id = nextId(graph, "node");
  return [{ ...graph, nodes: [...graph.nodes, { id, ...at }] }, { kind: "node", id }];
}

export function addSpline(graph: NavGraph, fromId: string, toId: string): [NavGraph, Selection] | null {
  const from = graph.nodes.find((n) => n.id === fromId);
  const to = graph.nodes.find((n) => n.id === toId);
  if (!from || !to || from === to) return null;
  const id = nextId(graph, "street");
  const a = { x: from.x, y: from.y };
  const b = { x: to.x, y: to.y };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const spline = { id, fromNodeId: fromId, toNodeId: toId, controlPoints: [a, mid, b], surface: "paved" as const, widthPx: 26 };
  return [{ ...graph, splines: [...graph.splines, spline] }, { kind: "spline", id }];
}

export function addPlaza(graph: NavGraph, at: Vec2): [NavGraph, Selection] {
  const id = nextId(graph, "plaza");
  const [hw, hh, inset] = [80, 55, 6];
  const polygon = [
    { x: at.x - hw, y: at.y - hh },
    { x: at.x + hw, y: at.y - hh },
    { x: at.x + hw, y: at.y + hh },
    { x: at.x - hw, y: at.y + hh },
  ];
  // Entry nodes sit just inside each edge so the validator sees them inside the polygon.
  const entries = [
    ["n", 0, -hh + inset],
    ["e", hw - inset, 0],
    ["s", 0, hh - inset],
    ["w", -hw + inset, 0],
  ] as const;
  const nodes = entries.map(([side, dx, dy]) => ({ id: `${id}_${side}`, x: at.x + dx, y: at.y + dy, plazaId: id }));
  const district = getTownProfile(isTownId(graph.id) ? graph.id : "kronburg").defaultPatrolDistrict;
  const plaza = { id, name: msg("editor.new_plaza"), district, polygon, entryNodeIds: nodes.map((n) => n.id), surface: "paved" as const };
  return [{ ...graph, nodes: [...graph.nodes, ...nodes], plazas: [...graph.plazas, plaza] }, { kind: "plaza", id }];
}

function nearestStreet(graph: NavGraph, at: Vec2): { point: Vec2; tangent: Vec2 } | null {
  try {
    const snap = snapToWalkable(graph, at);
    if (snap.kind === "plaza") return { point: snap.point, tangent: { x: 1, y: 0 } };
    const pts = getSampledSplines(graph).get(snap.splineId)!.points;
    let best = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      if (Math.hypot(pts[i].x - snap.point.x, pts[i].y - snap.point.y) < Math.hypot(pts[best].x - snap.point.x, pts[best].y - snap.point.y)) best = i;
    }
    const a = pts[Math.min(best, pts.length - 2)];
    const b = pts[Math.min(best, pts.length - 2) + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { point: snap.point, tangent: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } };
  } catch {
    return null; // an empty draft has no street to snap to
  }
}

export function addPlot(graph: NavGraph, at: Vec2): [NavGraph, Selection] {
  const id = nextId(graph, "plot");
  const [w, h] = [120, 86];
  const street = nearestStreet(graph, at)?.point ?? { x: at.x, y: at.y + h / 2 };
  // The doorway is the plot edge point closest to the street.
  const doorway = {
    x: Math.round(Math.max(at.x - w / 2, Math.min(at.x + w / 2, street.x))),
    y: Math.round(Math.max(at.y - h / 2, Math.min(at.y + h / 2, street.y))),
  };
  const q = (dx: number, dy: number) => ({ x: at.x + dx * w * 0.25, y: at.y + dy * h * 0.25 });
  const plot: PlotSpot = {
    id,
    name: msg("editor.new_plot"),
    kind: "workshop",
    district: getTownProfile(isTownId(graph.id) ? graph.id : "kronburg").defaultPatrolDistrict,
    center: at,
    size: { w, h },
    doorway,
    yardSlots: [q(-1, -1), q(1, -1), q(-1, 1), q(1, 1)],
  };
  return [{ ...graph, plots: [...graph.plots, plot] }, { kind: "plot", id }];
}

export function addTrigger(graph: NavGraph, at: Vec2): [NavGraph, Selection] {
  const id = nextId(graph, "gate");
  const street = nearestStreet(graph, at) ?? { point: at, tangent: { x: 1, y: 0 } };
  // The gate line runs across the street: perpendicular to its tangent.
  const half = 30;
  const [nx, ny] = [-street.tangent.y * half, street.tangent.x * half];
  const p = street.point;
  const gate = { id, type: "gate_toll" as const, a: { x: p.x - nx, y: p.y - ny }, b: { x: p.x + nx, y: p.y + ny }, label: msg("editor.new_gate") };
  return [{ ...graph, triggers: [...graph.triggers, gate] }, { kind: "trigger", id }];
}

/** Moves a node and re-anchors the spline ends that start or stop on it. */
export function moveNode(graph: NavGraph, id: string, to: Vec2): NavGraph {
  const end = { x: to.x, y: to.y };
  return {
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...end } : n)),
    splines: graph.splines.map((sp) => {
      if (sp.fromNodeId !== id && sp.toNodeId !== id) return sp;
      const cps = [...sp.controlPoints];
      if (sp.fromNodeId === id) cps[0] = end;
      if (sp.toNodeId === id) cps[cps.length - 1] = end;
      return { ...sp, controlPoints: cps };
    }),
  };
}

export function dragTo(graph: NavGraph, sel: Selection, part: DragPart, to: Vec2): NavGraph {
  if (part === "node") return moveNode(graph, sel.id, to);
  if (part === "trigger_a" || part === "trigger_b") {
    const key = part === "trigger_a" ? "a" : "b";
    return { ...graph, triggers: graph.triggers.map((g) => (g.id === sel.id ? { ...g, [key]: to } : g)) };
  }
  return {
    ...graph,
    plots: graph.plots.map((p) => {
      if (p.id !== sel.id) return p;
      if (part === "doorway") return { ...p, doorway: to };
      const shift = (v: Vec2) => ({ x: v.x + to.x - p.center.x, y: v.y + to.y - p.center.y });
      const [s0, s1, s2, s3] = p.yardSlots.map(shift);
      return { ...p, center: to, doorway: shift(p.doorway), yardSlots: [s0, s1, s2, s3] };
    }),
  };
}

/** Removes an entity and every reference that would dangle without it. */
export function deleteEntity(graph: NavGraph, sel: Selection): NavGraph {
  const keep = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id !== sel.id);
  switch (sel.kind) {
    case "node":
      return {
        ...graph,
        nodes: keep(graph.nodes),
        splines: graph.splines.filter((sp) => sp.fromNodeId !== sel.id && sp.toNodeId !== sel.id),
        plazas: graph.plazas.map((pl) => ({ ...pl, entryNodeIds: pl.entryNodeIds.filter((n) => n !== sel.id) })),
      };
    case "spline":
      return { ...graph, splines: keep(graph.splines) };
    case "plaza":
      return {
        ...graph,
        plazas: keep(graph.plazas),
        nodes: graph.nodes.map((n) => (n.plazaId === sel.id ? { id: n.id, x: n.x, y: n.y } : n)),
      };
    case "plot":
      return { ...graph, plots: keep(graph.plots) };
    case "trigger":
      return { ...graph, triggers: keep(graph.triggers) };
  }
}
