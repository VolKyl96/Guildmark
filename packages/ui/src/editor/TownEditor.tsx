import { useMemo, useState } from "preact/hooks";
import { getTownGraph, t, TOWN_IDS, type NavGraph, type TownId } from "@guildmark/core";
import { CodexButton, LocaleToggle } from "../kit/Buttons";
import { useSelector, useStore } from "../store/store";
import { EditorCanvas } from "./EditorCanvas";
import { EditorInspector } from "./EditorInspector";
import { analyze, EDITOR_TOOLS, type EditorTool, type Selection } from "./draft";

/** `#editor`: draw town streets, plazas, plots and gates against live validation and a fairness heatmap. */
export function TownEditor() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const [townId, setTownId] = useState<TownId>("kronburg");
  const [graph, setGraph] = useState<NavGraph>(() => getTownGraph("kronburg"));
  const [tool, setTool] = useState<EditorTool>("select");
  const [selected, setSelected] = useState<Selection | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [exported, setExported] = useState<string | null>(null);

  const { validation, fairness } = useMemo(() => analyze(graph), [graph]);

  const change = (next: NavGraph, select?: Selection | null) => {
    setGraph(next);
    if (select !== undefined) setSelected(select);
    setExported(null);
  };

  const switchTown = (nextTown: TownId) => {
    setTownId(nextTown);
    change(getTownGraph(nextTown), null);
  };

  return (
    <section class="gm-editor" data-window="editor">
      <header class="gm-window-head gm-editor-head">
        <h1 class="gm-title">{t("lobby.editor", locale)}</h1>
        <div class="gm-segment" role="group" aria-label={t("lobby.town", locale)}>
          {TOWN_IDS.map((id) => (
            <CodexButton key={id} variant="ghost" data-editor-town={id} aria-pressed={townId === id} onClick={() => switchTown(id)}>
              {t(`town.${id}`, locale)}
            </CodexButton>
          ))}
        </div>
        <div class="gm-segment" role="group" aria-label={t("editor.tools", locale)}>
          {EDITOR_TOOLS.map((id) => (
            <CodexButton key={id} variant="ghost" data-tool={id} aria-pressed={tool === id} onClick={() => setTool(id)}>
              {t(`editor.tool.${id}`, locale)}
            </CodexButton>
          ))}
        </div>
        <CodexButton variant="ghost" data-heatmap={String(showHeatmap)} aria-pressed={showHeatmap} onClick={() => setShowHeatmap(!showHeatmap)}>
          {t("editor.heatmap", locale)}
        </CodexButton>
        <span class={`gm-editor-badge ${validation.valid ? "is-valid" : "is-invalid"}`} data-valid={String(validation.valid)} role="status">
          {validation.valid ? t("editor.valid", locale) : t("editor.errors", locale, { n: validation.errors.length })}
        </span>
        <CodexButton
          onClick={() => {
            const json = JSON.stringify(graph, null, 2);
            setExported(json);
            void navigator.clipboard?.writeText(json).catch(() => undefined);
          }}
        >
          {t("editor.export", locale)}
        </CodexButton>
        <CodexButton variant="ghost" onClick={() => change(getTownGraph(townId), null)}>
          {t("editor.reset", locale)}
        </CodexButton>
        <LocaleToggle locale={locale} onChange={store.setLocale} />
        <CodexButton onClick={() => store.setScreen("lobby")}>{t("gallery.back", locale)}</CodexButton>
      </header>

      <div class="gm-editor-body">
        <EditorCanvas
          graph={graph}
          tool={tool}
          selected={selected}
          showHeatmap={showHeatmap}
          fairness={fairness}
          onChange={change}
          onSelect={setSelected}
        />
        <EditorInspector graph={graph} selected={selected} validation={validation} fairness={fairness} locale={locale} onChange={change} />
      </div>

      {exported !== null && (
        <textarea class="gm-editor-export" readOnly value={exported} aria-label={t("editor.export", locale)} />
      )}
    </section>
  );
}
