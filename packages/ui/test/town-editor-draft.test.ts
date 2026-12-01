import { describe, expect, it } from "vitest";
import { KRONBURG_TOWN, SAFE_ID_PATTERN } from "@guildmark/core";
import { addPlaza, addPlot, addSpline, addTrigger, analyze, deleteEntity, moveNode } from "../src/editor/draft";

describe("Town editor draft edits", () => {
  it("re-anchors spline ends when a node moves and drops dangling refs on delete", () => {
    const sp = KRONBURG_TOWN.splines[0];
    const moved = moveNode(KRONBURG_TOWN, sp.fromNodeId, { x: 10, y: 20 });
    expect(moved.splines[0].controlPoints[0]).toEqual({ x: 10, y: 20 });
    const gone = deleteEntity(KRONBURG_TOWN, { kind: "node", id: sp.fromNodeId });
    expect(gone.splines.some((s) => s.fromNodeId === sp.fromNodeId || s.toNodeId === sp.fromNodeId)).toBe(false);
    expect(gone.plazas.flatMap((p) => p.entryNodeIds)).not.toContain(sp.fromNodeId);
  });

  it("places valid-id entities and keeps every analysis number finite", () => {
    let [g] = addPlaza(KRONBURG_TOWN, { x: 2200, y: 200 }); // isolated from the street network
    [g] = addPlot(g, { x: 1900, y: 300 });
    [g] = addTrigger(g, { x: 1000, y: 1000 });
    const [n1, n2] = g.nodes.slice(-2);
    [g] = addSpline(g, n1.id, n2.id)!;
    for (const e of [...g.nodes, ...g.splines, ...g.plazas, ...g.plots, ...g.triggers]) expect(e.id).toMatch(SAFE_ID_PATTERN);
    const { fairness } = analyze(g);
    const numbers = [fairness.spreadRatio, ...Object.values(fairness.splineHeat), ...fairness.manors.flatMap((m) => [m.plazaMeanMinutes, m.civicMeanMinutes, m.fairnessScore])];
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect(g.plazas.at(-1)!.entryNodeIds).toHaveLength(4);
  });

  it("never reuses an id after a plaza is deleted and placed again", () => {
    const [once, sel] = addPlaza(KRONBURG_TOWN, { x: 2200, y: 200 });
    const [again] = addPlaza(deleteEntity(once, sel), { x: 2200, y: 200 });
    const ids = again.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("turns an unwalkable draft into a validation error instead of throwing", () => {
    const empty = { ...KRONBURG_TOWN, splines: [], plazas: [] };
    const { validation } = analyze(empty);
    expect(validation.valid).toBe(false);
    expect(validation.errors.length).toBeGreaterThan(0);
  });
});
