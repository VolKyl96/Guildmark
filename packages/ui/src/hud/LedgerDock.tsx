import type { ComponentChildren } from "preact";
import { resolveMsg, t, type Workshop } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, Rubric } from "../kit/Buttons";
import { useSelector, useStore, type BookTab } from "../store/store";

function Cluster({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="gm-cluster">
      <Rubric>{title}</Rubric>
      {children}
    </div>
  );
}

/** Yard list changes only with ownership or names, not on every tick. */
const yardKey = (workshops: readonly Workshop[], viewer: string | null) =>
  workshops.map((w) => `${w.id}${w.ownerDynastyId === viewer ? "+" : ""}`).join("|");

export function LedgerDock() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  useSelector((s) => yardKey(s.worldView.workshops, s.worldView.viewerDynastyId));
  const { workshops, viewerDynastyId } = store.getState().worldView;

  const open = (action: () => void) => () => {
    playFoley("parchment");
    action();
  };
  const book = (tab: BookTab) => open(() => store.openBook(tab));
  const yards = (mine: boolean) =>
    workshops
      .filter((w) => (w.ownerDynastyId === viewerDynastyId) === mine)
      .map((w) => (
        <CodexButton key={w.id} variant="ghost" onClick={open(() => store.openWorkshop(w.id))}>
          {resolveMsg(w.name, locale)}
        </CodexButton>
      ));

  return (
    <nav class="gm-card gm-dock">
      <Cluster title={t("hud.cluster.dynasty", locale)}>
        <CodexButton onClick={book("lineage")}>{t("dock.house_book", locale)}</CodexButton>
        {yards(true)}
      </Cluster>
      <Cluster title={t("hud.cluster.market", locale)}>
        <CodexButton onClick={book("seasons")}>{t("dock.market", locale)}</CodexButton>
        {yards(false)}
      </Cluster>
      <Cluster title={t("hud.cluster.town", locale)}>
        <CodexButton onClick={book("pacts")}>{t("dock.pacts", locale)}</CodexButton>
        <CodexButton variant="ghost" onClick={open(() => store.setScreen("lobby"))}>
          {t("dock.title", locale)}
        </CodexButton>
      </Cluster>
    </nav>
  );
}
