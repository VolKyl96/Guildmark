import type { ComponentChildren } from "preact";
import {
  resolveMsg,
  t,
  type DistrictId,
  type Locale,
  type NavGraph,
  type PlotKind,
  type SurfaceClass,
  type TownFairnessReport,
  type TownValidationReport,
  type TriggerGateType,
  type Vec2,
} from "@guildmark/core";
import { CodexButton, Rubric } from "../kit/Buttons";
import { Choice } from "../kit/Choice";
import { clampToTown, deleteEntity, dragTo, moveNode, type Selection } from "./draft";

export interface EditorInspectorProps {
  readonly graph: NavGraph;
  readonly selected: Selection | null;
  readonly validation: TownValidationReport;
  readonly fairness: TownFairnessReport;
  readonly locale: Locale;
  readonly onChange: (graph: NavGraph, select?: Selection | null) => void;
}

const DISTRICTS: readonly DistrictId[] = ["upper_terrace", "mill_valley", "market_suburb", "outskirts"];
const SURFACES: readonly SurfaceClass[] = ["paved", "cobble_climb", "lane", "trail", "ford"];
const PLOT_KINDS: readonly PlotKind[] = ["civic", "manor", "workshop", "tavern", "resource"];
const TRIGGER_TYPES: readonly TriggerGateType[] = ["gate_toll", "syndicate_alley"];
const fmt = (n: number, digits = 1) => (Number.isFinite(n) ? n.toFixed(digits) : "—");

function NumberField({ label, value, onSet }: { label: string; value: number; onSet: (v: number) => void }) {
  return (
    <label class="gm-choice">
      <span class="gm-aux">{label}</span>
      <input
        type="number"
        value={Math.round(value)}
        onChange={(e) => {
          const v = Number(e.currentTarget.value);
          if (Number.isFinite(v)) onSet(v);
        }}
      />
    </label>
  );
}

function Toggle({ label, checked, onSet }: { label: string; checked: boolean; onSet: (v: boolean) => void }) {
  return (
    <label class="gm-check">
      <input type="checkbox" checked={checked} onChange={(e) => onSet(e.currentTarget.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Property sheet for the selected entity, live validation report and manor fairness table. */
export function EditorInspector({ graph, selected, validation, fairness, locale, onChange }: EditorInspectorProps) {
  const L = (key: Parameters<typeof t>[0], params?: Readonly<Record<string, string | number>>) => t(key, locale, params);
  const opts = <T extends string>(ids: readonly T[], prefix: string) =>
    ids.map((id) => [id, L(`${prefix}.${id}` as Parameters<typeof t>[0])] as const);
  const patch = <K extends "plots" | "splines" | "plazas" | "triggers">(list: K, value: object) =>
    onChange({ ...graph, [list]: (graph[list] as readonly { id: string }[]).map((e) => (e.id === selected?.id ? { ...e, ...value } : e)) });
  const xy = (at: Vec2, onSet: (p: Vec2) => void) => (
    <div class="gm-row">
      <NumberField label="X" value={at.x} onSet={(x) => onSet(clampToTown(graph, { x, y: at.y }))} />
      <NumberField label="Y" value={at.y} onSet={(y) => onSet(clampToTown(graph, { x: at.x, y }))} />
    </div>
  );

  let sheet: ComponentChildren = <p class="gm-note">{L("editor.nothing")}</p>;
  if (selected?.kind === "plot") {
    const p = graph.plots.find((x) => x.id === selected.id);
    if (p)
      sheet = (
        <>
          <Choice label={L("editor.kind")} value={p.kind} options={opts(PLOT_KINDS, "plot_kind")} onChange={(kind) => patch("plots", { kind })} />
          <Choice label={L("editor.district")} value={p.district} options={opts(DISTRICTS, "district")} onChange={(district) => patch("plots", { district })} />
          <Toggle label={L("editor.waterwheel")} checked={!!p.hasWaterwheel} onSet={(hasWaterwheel) => patch("plots", { hasWaterwheel })} />
          {xy(p.center, (to) => onChange(dragTo(graph, selected, "plot", to)))}
        </>
      );
  } else if (selected?.kind === "spline") {
    const sp = graph.splines.find((x) => x.id === selected.id);
    if (sp)
      sheet = (
        <>
          <Choice label={L("editor.surface")} value={sp.surface} options={opts(SURFACES, "surface")} onChange={(surface) => patch("splines", { surface })} />
          <NumberField label={L("editor.width")} value={sp.widthPx} onSet={(w) => patch("splines", { widthPx: Math.max(8, Math.min(80, w)) })} />
          <Toggle label={L("editor.bridge")} checked={!!sp.isBridge} onSet={(isBridge) => patch("splines", { isBridge })} />
          <p class="gm-aux" data-trips={sp.id}>
            {L("editor.trips", { n: fairness.splineTrips[sp.id] ?? 0, pct: Math.round((fairness.splineHeat[sp.id] ?? 0) * 100) })}
          </p>
        </>
      );
  } else if (selected?.kind === "plaza") {
    const pl = graph.plazas.find((x) => x.id === selected.id);
    if (pl)
      sheet = (
        <>
          <Choice label={L("editor.district")} value={pl.district} options={opts(DISTRICTS, "district")} onChange={(district) => patch("plazas", { district })} />
          <Choice label={L("editor.surface")} value={pl.surface} options={opts(SURFACES, "surface")} onChange={(surface) => patch("plazas", { surface })} />
        </>
      );
  } else if (selected?.kind === "trigger") {
    const g = graph.triggers.find((x) => x.id === selected.id);
    if (g)
      sheet = <Choice label={L("editor.kind")} value={g.type} options={opts(TRIGGER_TYPES, "trigger")} onChange={(type) => patch("triggers", { type })} />;
  } else if (selected?.kind === "node") {
    const n = graph.nodes.find((x) => x.id === selected.id);
    if (n) sheet = xy(n, (to) => onChange(moveNode(graph, n.id, to)));
  }

  const plotName = (id: string) => {
    const p = graph.plots.find((x) => x.id === id);
    return p ? resolveMsg(p.name, locale) : id;
  };

  return (
    <aside class="gm-editor-inspector">
      <Rubric>{L("editor.inspector")}</Rubric>
      {selected && <p class="gm-aux gm-num">{selected.id}</p>}
      {sheet}
      {selected && (
        <CodexButton variant="ghost" data-delete onClick={() => onChange(deleteEntity(graph, selected), null)}>
          {L("editor.delete")}
        </CodexButton>
      )}

      <Rubric>{L("editor.validation")}</Rubric>
      {validation.errors.length === 0 ? (
        <p class="gm-note">{L("editor.no_errors")}</p>
      ) : (
        <ul class="gm-editor-errors">
          {validation.errors.map((error, i) => (
            <li key={i}>{error}</li>
          ))}
        </ul>
      )}

      <Rubric>{L("editor.fairness")}</Rubric>
      <table class="gm-editor-table">
        <thead>
          <tr>
            <th>{L("editor.col_manor")}</th>
            <th>{L("editor.col_plaza")}</th>
            <th>{L("editor.col_civic")}</th>
            <th>{L("editor.col_score")}</th>
          </tr>
        </thead>
        <tbody>
          {fairness.manors.map((m) => (
            <tr key={m.plotId} data-manor-fairness={m.plotId}>
              <td>{plotName(m.plotId)}</td>
              <td class="gm-num">{fmt(m.plazaMeanMinutes)}</td>
              <td class="gm-num">{fmt(m.civicMeanMinutes)}</td>
              <td class="gm-num">{fmt(m.fairnessScore, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="gm-aux">{L("editor.spread", { r: fmt(fairness.spreadRatio, 2) })}</p>
    </aside>
  );
}
