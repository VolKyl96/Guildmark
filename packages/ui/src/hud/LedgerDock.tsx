import type { ComponentChildren } from "preact";
import { resolveMsg, t, type Workshop } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, Rubric } from "../kit/Buttons";
import { viewerOf } from "../selectors";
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
  const desktop = useSelector((s) => s.connectionInfo.mode === "desktop");
  const isGuest = useSelector((s) => s.isGuest);
  const dockNotice = useSelector((s) => s.dockNotice);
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

  const onSave = () => {
    if (isGuest) return;
    void store.saveGame().then((ok) => {
      if (ok) playFoley("seal");
    });
  };
  const onInvite = () => {
    playFoley("parchment");
    void store.requestInviteUri().then((uri) => {
      if (uri) navigator.clipboard?.writeText(uri)?.catch(() => {});
    });
  };

  return (
    <nav class="gm-card gm-dock">
      <Cluster title={t("hud.cluster.dynasty", locale)}>
        <CodexButton onClick={book("lineage")}>{t("dock.house_book", locale)}</CodexButton>
        <CodexButton
          onClick={open(() => {
            const manor = viewerOf(store.getState().worldView)?.manorPlotId;
            if (manor) store.selectPlot(manor);
          })}
        >
          {t("hud.home", locale)}
        </CodexButton>
        {yards(true)}
      </Cluster>
      <Cluster title={t("hud.cluster.market", locale)}>
        <CodexButton onClick={book("seasons")}>{t("dock.market", locale)}</CodexButton>
        <CodexButton onClick={book("caravans")}>{t("book.tab.caravans", locale)}</CodexButton>
        {yards(false)}
      </Cluster>
      <Cluster title={t("hud.cluster.town", locale)}>
        <CodexButton onClick={book("magistrat")}>{t("book.tab.magistrat", locale)}</CodexButton>
        <CodexButton onClick={book("pacts")}>{t("dock.pacts", locale)}</CodexButton>
        <CodexButton onClick={book("coalitions")}>{t("book.tab.coalitions", locale)}</CodexButton>
        <CodexButton variant="ghost" onClick={open(() => store.openModal("syndicate"))}>
          {t("syndicate.title", locale)}
        </CodexButton>
        <CodexButton variant="ghost" onClick={open(() => store.openModal("scenes"))}>
          {t("scene.title", locale)}
        </CodexButton>
        <CodexButton variant="ghost" onClick={open(() => store.openModal("folio"))}>
          {t("folio.button", locale)}
        </CodexButton>
        {desktop && (
          <>
            <CodexButton
              onClick={onSave}
              disabled={isGuest}
              data-host-only={isGuest ? "true" : undefined}
              title={isGuest ? t("dock.host_only_save", locale) : undefined}
            >
              {t(dockNotice === "saved" ? "dock.saved" : "dock.save", locale)}
            </CodexButton>
            <CodexButton variant="ghost" onClick={onInvite}>
              {t(dockNotice === "invite_copied" ? "dock.invite_copied" : "dock.invite", locale)}
            </CodexButton>
          </>
        )}
        <CodexButton variant="ghost" onClick={open(() => store.setScreen("lobby"))}>
          {t("dock.title", locale)}
        </CodexButton>
      </Cluster>
      <div class="gm-aux gm-dock-hint">{t("hud.hotkeys", locale)}</div>
    </nav>
  );
}
