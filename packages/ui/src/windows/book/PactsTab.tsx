import { useState } from "preact/hooks";
import { dayOf, resolveMsg, t } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton } from "../../kit/Buttons";
import { WaxSeal } from "../../kit/WaxSeal";
import { houseNameOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

/** Sealed charters: true documents, so they are written on Aged Vellum. */
export function PactsTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  // Breaking one's word is irreversible, so it takes a second, explicit press.
  const [confirming, setConfirming] = useState<string | null>(null);

  if (view.pacts.length === 0) return <p class="gm-note">{t("book.no_pacts", locale)}</p>;

  return (
    <div class="gm-pacts">
      {view.pacts.map((pact) => {
        const party = [pact.partyADynastyId, pact.partyBDynastyId].includes(view.viewerDynastyId ?? "");
        return (
          <article key={pact.id} class="vellum-doc gm-pact">
            <div class="gm-pact-text">
              <h3 class="gm-title">{resolveMsg(pact.title, locale)}</h3>
              <div class="gm-pact-parties">
                {t("book.parties", locale, {
                  a: houseNameOf(view, pact.partyADynastyId, locale),
                  b: houseNameOf(view, pact.partyBDynastyId, locale),
                })}
              </div>
              <p>{resolveMsg(pact.terms, locale)}</p>
              <div class="gm-aux">
                {t("pact.sealed_day", locale, { day: dayOf(pact.sealedAtMinute) })} ·{" "}
                {t(pact.status === "sealed" ? "pact.sealed" : "pact.broken", locale)}
              </div>
              {pact.brokenByDynastyId !== undefined && (
                <div class="gm-aux">
                  {t("pact.broken_by", locale, { house: houseNameOf(view, pact.brokenByDynastyId, locale) })}
                </div>
              )}
              {party && pact.status === "sealed" && (
                <div class="gm-pact-actions">
                  {confirming === pact.id ? (
                    <>
                      <CodexButton
                        variant="primary"
                        onClick={() => {
                          setConfirming(null);
                          if (store.dispatchCommand({ type: "breakPact", pactId: pact.id })) playFoley("seal");
                        }}
                      >
                        {t("pact.break_confirm", locale)}
                      </CodexButton>
                      <CodexButton onClick={() => setConfirming(null)}>{t("pact.keep", locale)}</CodexButton>
                    </>
                  ) : (
                    <CodexButton onClick={() => setConfirming(pact.id)}>{t("pact.break_action", locale)}</CodexButton>
                  )}
                </div>
              )}
            </div>
            <WaxSeal status={pact.status} locale={locale} />
          </article>
        );
      })}
    </div>
  );
}
