import { useState } from "preact/hooks";
import { dayOf, resolveMsg, t, type Pact } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { WaxSeal } from "../../kit/WaxSeal";
import { houseNameOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";
import { PactCharterModal } from "./PactCharterModal";

function clauseProgress(pact: Pact, locale: "uk" | "en"): string | null {
  const c = pact.clause;
  if (!c) return null;
  if (c.kind === "supply_route") {
    return t("pact.progress_supply", locale, { done: c.deliveredThisSeason, min: c.minUnitsPerSeason });
  }
  if (c.kind === "counter_loan") {
    return t("pact.progress_loan", locale, { done: c.repaidGold, total: c.repayTotalGold });
  }
  if (c.kind === "tolling_order") {
    return t("pact.progress_tolling", locale, { done: c.deliveredUnits, total: c.units });
  }
  return null;
}

/** Sealed charters: true documents, so they are written on Aged Vellum. */
export function PactsTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  // Breaking one's word is irreversible, so it takes a second, explicit press.
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div class="gm-pacts">
      <PactCharterModal />

      <Rubric>{t("dock.pacts", locale)}</Rubric>
      {view.pacts.length === 0 && <p class="gm-note">{t("book.no_pacts", locale)}</p>}
      {view.pacts.map((pact) => {
        const party = [pact.partyADynastyId, pact.partyBDynastyId].includes(view.viewerDynastyId ?? "");
        const progress = clauseProgress(pact, locale);
        const canBreak = party && pact.status === "sealed" && pact.fulfilled !== true;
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
              {progress && <div class="gm-aux gm-num">{progress}</div>}
              {(pact.collateralEscrowGold ?? 0) > 0 && (
                <div class="gm-aux gm-num">{t("pact.collateral", locale, { gold: pact.collateralEscrowGold ?? 0 })}</div>
              )}
              <div class="gm-aux">
                {t("pact.sealed_day", locale, { day: dayOf(pact.sealedAtMinute) })} ·{" "}
                {pact.fulfilled ? t("pact.fulfilled", locale) : t(pact.status === "sealed" ? "pact.sealed" : "pact.broken", locale)}
              </div>
              {pact.brokenByDynastyId !== undefined && (
                <div class="gm-aux">
                  {t("pact.broken_by", locale, { house: houseNameOf(view, pact.brokenByDynastyId, locale) })}
                </div>
              )}
              {canBreak && (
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
