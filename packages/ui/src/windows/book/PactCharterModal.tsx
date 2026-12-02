import { useState } from "preact/hooks";
import {
  MAX_PACT_COLLATERAL_GOLD,
  MAX_WERGILD_GOLD,
  MINUTES_PER_DAY,
  PACT_CLAUSE_KINDS,
  t,
  WORKSHOP_RECIPES,
  type Locale,
  type PactClauseKind,
  type PactClauseOffer,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Choice } from "../../kit/Choice";
import { WaxSeal } from "../../kit/WaxSeal";
import { houseNameOf, viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

function SealColumn({ house, locale }: { house: string; locale: Locale }) {
  return (
    <figure class="gm-stack">
      <WaxSeal status="sealed" locale={locale} />
      <figcaption class="gm-aux">{house}</figcaption>
    </figure>
  );
}

/** Smart two-seal charter composer, open proposals, and Blood Vendetta / Wergild settlements. */
export function PactCharterModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [partnerId, setPartnerId] = useState("");
  const [clauseKind, setClauseKind] = useState<PactClauseKind>("supply_route");
  const [collateral, setCollateral] = useState(20);
  const [units, setUnits] = useState(4);
  const [unitPrice, setUnitPrice] = useState(6);
  const [principal, setPrincipal] = useState(60);
  const [repayTotal, setRepayTotal] = useState(75);
  const [boycottId, setBoycottId] = useState("");
  const [wergildGold, setWergildGold] = useState(40);

  const me = viewerOf(view);
  if (!me) return null;

  const house = (id: string) => houseNameOf(view, id, locale);
  const rivals = view.dynasties.filter((d) => d.id !== me.id);
  const partner = rivals.find((d) => d.id === partnerId) ?? rivals[0];
  const thirdHouses = rivals.filter((d) => d.id !== partner?.id);
  const boycottTarget = thirdHouses.find((d) => d.id === boycottId) ?? thirdHouses[0];

  const myYards = view.workshops.filter((w) => w.ownerDynastyId === me.id);
  const partnerYards = partner ? view.workshops.filter((w) => w.ownerDynastyId === partner.id) : [];

  const buildOffer = (): PactClauseOffer | null => {
    if (!partner) return null;
    if (clauseKind === "caravan_convoy") return { kind: "caravan_convoy" };
    if (clauseKind === "trade_boycott") {
      return boycottTarget ? { kind: "trade_boycott", targetDynastyId: boycottTarget.id } : null;
    }
    if (clauseKind === "counter_loan") {
      return {
        kind: "counter_loan",
        lenderDynastyId: me.id,
        borrowerDynastyId: partner.id,
        principalGold: principal,
        repayTotalGold: Math.max(principal, repayTotal),
        revenueCutRate: 0.25,
      };
    }
    if (clauseKind === "supply_route") {
      for (const sup of myYards) {
        const outGood = WORKSHOP_RECIPES[sup.kind].outputGood;
        const buy = partnerYards.find((w) => WORKSHOP_RECIPES[w.kind].inputGood === outGood);
        if (buy) {
          return {
            kind: "supply_route",
            supplierDynastyId: me.id,
            supplierWorkshopId: sup.id,
            buyerDynastyId: partner.id,
            buyerWorkshopId: buy.id,
            goodId: outGood,
            unitPriceGold: unitPrice,
            minUnitsPerSeason: units,
          };
        }
      }
      for (const sup of partnerYards) {
        const outGood = WORKSHOP_RECIPES[sup.kind].outputGood;
        const buy = myYards.find((w) => WORKSHOP_RECIPES[w.kind].inputGood === outGood);
        if (buy) {
          return {
            kind: "supply_route",
            supplierDynastyId: partner.id,
            supplierWorkshopId: sup.id,
            buyerDynastyId: me.id,
            buyerWorkshopId: buy.id,
            goodId: outGood,
            unitPriceGold: unitPrice,
            minUnitsPerSeason: units,
          };
        }
      }
      return null;
    }
    const craft = partnerYards.find((w) => WORKSHOP_RECIPES[w.kind].inputGood !== null);
    if (!craft) return null;
    const recipe = WORKSHOP_RECIPES[craft.kind];
    return {
      kind: "tolling_order",
      clientDynastyId: me.id,
      craftsmanDynastyId: partner.id,
      craftsmanWorkshopId: craft.id,
      inputGood: recipe.inputGood!,
      outputGood: recipe.outputGood,
      units: Math.min(8, units),
      feeEscrowGold: unitPrice * Math.min(8, units),
      deadlineMinute: view.minute + 4 * MINUTES_PER_DAY,
    };
  };

  const offer = buildOffer();

  return (
    <div class="gm-stack">
      {view.vendettas.length > 0 && (
        <section class="gm-stack" data-section="vendettas">
          <Rubric>{t("vendetta.title", locale)}</Rubric>
          {view.vendettas.map((v) => {
            const involved = v.aggrievedDynastyId === me.id || v.culpritDynastyId === me.id;
            return (
              <article key={v.id} class="vellum-doc gm-pact">
                <SealColumn house={house(v.aggrievedDynastyId)} locale={locale} />
                <div class="gm-pact-text">
                  <h3 class="gm-title">{t("vendetta.between", locale, { a: house(v.aggrievedDynastyId), b: house(v.culpritDynastyId) })}</h3>
                  {involved && (
                    <div class="gm-row">
                      <label class="gm-choice">
                        <span class="gm-aux">{t("wergild.gold", locale)}</span>
                        <input
                          type="range"
                          min={10}
                          max={MAX_WERGILD_GOLD}
                          step={10}
                          value={wergildGold}
                          onInput={(e) => setWergildGold(Number(e.currentTarget.value))}
                        />
                        <strong class="gm-num">{wergildGold}</strong>
                      </label>
                      <CodexButton
                        variant="primary"
                        disabled={me.gold < wergildGold}
                        onClick={() => {
                          if (store.dispatchCommand({ type: "proposeWergild", vendettaId: v.id, goldOffered: wergildGold })) {
                            playFoley("seal");
                          }
                        }}
                      >
                        {t("wergild.offer", locale)}
                      </CodexButton>
                    </div>
                  )}
                  {view.wergildProposals
                    .filter((wp) => wp.vendettaId === v.id && wp.targetDynastyId === me.id)
                    .map((wp) => (
                      <div key={wp.id} class="gm-pact-actions">
                        <span class="gm-num">{wp.escrowGold}</span>
                        <CodexButton
                          variant="primary"
                          onClick={() => {
                            if (store.dispatchCommand({ type: "respondWergild", proposalId: wp.id, accept: true })) playFoley("seal");
                          }}
                        >
                          {t("wergild.accept", locale)}
                        </CodexButton>
                        <CodexButton
                          onClick={() => {
                            if (store.dispatchCommand({ type: "respondWergild", proposalId: wp.id, accept: false })) playFoley("parchment");
                          }}
                        >
                          {t("wergild.decline", locale)}
                        </CodexButton>
                      </div>
                    ))}
                </div>
                <SealColumn house={house(v.culpritDynastyId)} locale={locale} />
              </article>
            );
          })}
        </section>
      )}

      {view.pactProposals.length > 0 && (
        <section class="gm-stack" data-section="pact-proposals">
          <Rubric>{t("pact.proposals_title", locale)}</Rubric>
          {view.pactProposals.map((pp) => (
            <article key={pp.id} class="vellum-doc gm-pact" data-pact-proposal={pp.id}>
              <SealColumn house={house(pp.proposerDynastyId)} locale={locale} />
              <div class="gm-pact-text">
                <h3 class="gm-title">{t(`pact.clause.${pp.clause.kind}`, locale)}</h3>
                <div class="gm-aux gm-num">{t("pact.collateral", locale, { gold: pp.collateralGold })}</div>
                <div class="gm-pact-actions">
                  {pp.targetDynastyId === me.id ? (
                    <>
                      <CodexButton
                        variant="primary"
                        onClick={() => {
                          if (store.dispatchCommand({ type: "respondPact", proposalId: pp.id, accept: true })) playFoley("seal");
                        }}
                      >
                        {t("pact.accept", locale)}
                      </CodexButton>
                      <CodexButton
                        onClick={() => {
                          if (store.dispatchCommand({ type: "respondPact", proposalId: pp.id, accept: false })) playFoley("parchment");
                        }}
                      >
                        {t("pact.reject", locale)}
                      </CodexButton>
                    </>
                  ) : (
                    <CodexButton
                      onClick={() => {
                        if (store.dispatchCommand({ type: "cancelPactProposal", proposalId: pp.id })) playFoley("parchment");
                      }}
                    >
                      {t("pact.cancel", locale)}
                    </CodexButton>
                  )}
                </div>
              </div>
              <SealColumn house={house(pp.targetDynastyId)} locale={locale} />
            </article>
          ))}
        </section>
      )}

      {partner && (
        <article class="vellum-doc gm-pact" data-charter-composer="true">
          <SealColumn house={house(me.id)} locale={locale} />
          <div class="gm-pact-text">
            <h3 class="gm-title">{t("pact.compose", locale)}</h3>
            <div class="gm-row">
              <Choice
                label={t("pact.partner", locale)}
                value={partner.id}
                options={rivals.map((d) => [d.id, house(d.id)] as const)}
                onChange={setPartnerId}
              />
              <Choice
                label={t("pact.clause_label", locale)}
                value={clauseKind}
                options={PACT_CLAUSE_KINDS.map((k) => [k, t(`pact.clause.${k}`, locale)] as const)}
                onChange={setClauseKind}
              />
              <label class="gm-choice">
                <span class="gm-aux">{t("pact.collateral_label", locale)}</span>
                <input
                  type="range"
                  min={0}
                  max={MAX_PACT_COLLATERAL_GOLD}
                  step={10}
                  value={collateral}
                  onInput={(e) => setCollateral(Number(e.currentTarget.value))}
                />
                <strong class="gm-num">{collateral}</strong>
              </label>
            </div>

            {(clauseKind === "supply_route" || clauseKind === "tolling_order") && (
              <div class="gm-row">
                <label class="gm-choice">
                  <span class="gm-aux">{t("pact.units_label", locale)}</span>
                  <input type="range" min={2} max={8} value={units} onInput={(e) => setUnits(Number(e.currentTarget.value))} />
                  <strong class="gm-num">{units}</strong>
                </label>
                <label class="gm-choice">
                  <span class="gm-aux">{t("pact.price_label", locale)}</span>
                  <input type="range" min={2} max={25} value={unitPrice} onInput={(e) => setUnitPrice(Number(e.currentTarget.value))} />
                  <strong class="gm-num">{unitPrice}</strong>
                </label>
              </div>
            )}

            {clauseKind === "counter_loan" && (
              <div class="gm-row">
                <label class="gm-choice">
                  <span class="gm-aux">{t("pact.principal_label", locale)}</span>
                  <input type="range" min={20} max={240} step={10} value={principal} onInput={(e) => setPrincipal(Number(e.currentTarget.value))} />
                  <strong class="gm-num">{principal}</strong>
                </label>
                <label class="gm-choice">
                  <span class="gm-aux">{t("pact.repay_label", locale)}</span>
                  <input
                    type="range"
                    min={principal}
                    max={principal * 2}
                    step={5}
                    value={Math.max(principal, repayTotal)}
                    onInput={(e) => setRepayTotal(Number(e.currentTarget.value))}
                  />
                  <strong class="gm-num">{Math.max(principal, repayTotal)}</strong>
                </label>
              </div>
            )}

            {clauseKind === "trade_boycott" && boycottTarget && (
              <Choice
                label={t("pact.boycott_target", locale)}
                value={boycottTarget.id}
                options={thirdHouses.map((d) => [d.id, house(d.id)] as const)}
                onChange={setBoycottId}
              />
            )}

            <div class="gm-pact-actions">
              <CodexButton
                variant="primary"
                disabled={!offer}
                onClick={() => {
                  if (!offer) return;
                  if (
                    store.dispatchCommand({
                      type: "proposePact",
                      targetDynastyId: partner.id,
                      clause: offer,
                      collateralGold: collateral,
                    })
                  ) {
                    playFoley("seal");
                  }
                }}
              >
                {t("pact.propose", locale)}
              </CodexButton>
            </div>
          </div>
          <SealColumn house={house(partner.id)} locale={locale} />
        </article>
      )}
    </div>
  );
}
