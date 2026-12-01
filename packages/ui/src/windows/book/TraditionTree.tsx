import { canAdoptTradition, resolveMsg, t, TRADITION_DEFINITIONS, TRADITION_IDS, type TraditionBranch } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

const BRANCHES: readonly TraditionBranch[] = ["craft", "trade", "hearth"];

/** Three branches of three tiers around the hearth. */
export function TraditionTree() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const me = useSelector((s) => viewerOf(s.worldView));
  if (!me) return null;

  return (
    <>
      <Rubric>{t("book.traditions", locale)}</Rubric>
      <div class="gm-room-pair">
        {BRANCHES.map((branch) => (
          <section key={branch} class="gm-stack">
            <strong>{t(`tradition.branch.${branch}`, locale)}</strong>
            {TRADITION_IDS.filter((id) => TRADITION_DEFINITIONS[id].branch === branch).map((id) => {
              const def = TRADITION_DEFINITIONS[id];
              const held = me.traditions.includes(id);
              return (
                <article key={id} class="gm-room" data-tradition={id} data-adopted={held}>
                  <strong>{resolveMsg(def.name, locale)}</strong>
                  <div class="gm-note">{resolveMsg(def.desc, locale)}</div>
                  {held ? (
                    <div class="gm-aux">✓ {t("tradition.adopted", locale)}</div>
                  ) : (
                    <CodexButton
                      disabled={!canAdoptTradition(me, id)}
                      onClick={() => {
                        if (store.dispatchCommand({ type: "adoptTradition", traditionId: id })) playFoley("seal");
                      }}
                    >
                      {t("tradition.adopt", locale, { renown: def.requiredRenown })}
                    </CodexButton>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </>
  );
}
