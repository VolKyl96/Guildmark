import { t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton } from "../kit/Buttons";
import { useSelector, useStore, type BookTab } from "../store/store";
import { CaravansTab } from "./book/CaravansTab";
import { CoalitionsTab } from "./book/CoalitionsTab";
import { LineageTab } from "./book/LineageTab";
import { MagistratTab } from "./book/MagistratTab";
import { PactsTab } from "./book/PactsTab";
import { SeasonsTab } from "./book/SeasonsTab";

const TABS: readonly BookTab[] = ["lineage", "seasons", "caravans", "coalitions", "magistrat", "pacts"];
const PAGES = {
  lineage: LineageTab,
  seasons: SeasonsTab,
  caravans: CaravansTab,
  coalitions: CoalitionsTab,
  magistrat: MagistratTab,
  pacts: PactsTab,
};

/** The manuscript spread of the House. */
export function DynastyBook() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const tab = useSelector((s) => s.openBookTab);
  if (!tab) return null;
  const Page = PAGES[tab];

  return (
    <section class="gm-window gm-card gm-book">
      <header class="gm-window-head">
        <h2 class="gm-title">{t("book.title", locale)}</h2>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>
      <div class="gm-tabs" role="tablist">
        {TABS.map((id) => (
          <CodexButton
            key={id}
            variant="ghost"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              playFoley("parchment");
              store.openBook(id);
            }}
          >
            {t(`book.tab.${id}`, locale)}
          </CodexButton>
        ))}
      </div>
      <div class="gm-book-page" role="tabpanel">
        <Page />
      </div>
    </section>
  );
}
