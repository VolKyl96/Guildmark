import {
  computeWorkshopMetrics,
  GUILDMARK_HONOR_PER_RANK,
  MAX_PRICE_GOLD,
  MAX_WEAR,
  resolveMsg,
  resolveSignatureWare,
  SIGNATURE_WARE_DEFS,
  t,
  WORKSHOP_POLICIES,
  type AnyCommand,
  type SlotIndex,
} from "@guildmark/core";
import { playFoley, type FoleyCue } from "../audio/foley";
import { CloseButton, CodexButton, Meter, Rubric } from "../kit/Buttons";
import { houseNameOf, viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";
import { SlotCourtyard } from "./inspector/SlotCourtyard";
import { StratumBars } from "./inspector/StratumBars";
import { VisitorDeeds } from "./inspector/VisitorDeeds";
import { YardMasters } from "./inspector/YardMasters";

const ROMAN = ["I", "II", "III", "IV", "V"];

export function WorkshopInspector({ initialSlot }: { readonly initialSlot?: SlotIndex }) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const id = useSelector((s) => s.selectedWorkshopId);
  const shop = view.workshops.find((w) => w.id === id);
  const owner = view.dynasties.find((d) => d.id === shop?.ownerDynastyId);
  if (!shop || !owner) return null;

  const mine = viewerOf(view)?.id === owner.id;
  const metrics = computeWorkshopMetrics(shop, owner, view.townId);
  const sigWareId = resolveSignatureWare(owner, view.workshops);
  const sigWare = sigWareId && SIGNATURE_WARE_DEFS[sigWareId].workshopKinds.includes(shop.kind) ? SIGNATURE_WARE_DEFS[sigWareId] : null;
  const send = (command: AnyCommand, cue: FoleyCue = "parchment") => {
    if (store.dispatchCommand(command)) playFoley(cue);
  };
  const setPrice = (priceGold: number) => send({ type: "setPrice", workshopId: shop.id, priceGold }, "coin");

  return (
    <aside class="gm-window gm-card gm-inspector" data-visual-state={shop.visualState}>
      <header class="gm-window-head">
        <div>
          <div class="gm-aux">{t(`workshop.${shop.kind}`, locale)}</div>
          <h2 class="gm-title">{resolveMsg(shop.name, locale)}</h2>
          <div class={`gm-status gm-status-${shop.visualState}`}>{t(`workshop.status.${shop.visualState}`, locale)}</div>
          {!mine && <div class="gm-aux">{t("inspector.rival", locale, { house: houseNameOf(view, owner.id, locale) })}</div>}
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      <Rubric>{t("inspector.courtyard", locale)}</Rubric>
      <SlotCourtyard
        key={shop.id}
        shop={shop}
        locale={locale}
        owner={owner}
        townId={view.townId}
        initialSlot={initialSlot}
        editable={mine}
        onEquip={(slotIndex, optionId) => send({ type: "equipSlot", workshopId: shop.id, slotIndex, optionId }, "coin")}
      />

      <Meter
        label={t("inspector.honor", locale, { rank: ROMAN[owner.guildmarkRank - 1] ?? "I" })}
        value={owner.guildmarkHonor}
        max={GUILDMARK_HONOR_PER_RANK}
      />
      {sigWare && (
        <div class="gm-note" data-signature-ware={sigWare.id}>
          <strong>{t("inspector.signature_ware", locale, { ware: resolveMsg(sigWare.name, locale) })}</strong>
          <div class="gm-aux">{resolveMsg(sigWare.desc, locale)}</div>
        </div>
      )}
      <VisitorDeeds shop={shop} mine={mine} />

      <Rubric>{t("inspector.policy", locale)}</Rubric>
      <div class="gm-segment gm-policy" role="group" aria-label={t("inspector.policy", locale)}>
        {WORKSHOP_POLICIES.map((policy) => (
          <CodexButton
            key={policy}
            variant="ghost"
            aria-pressed={shop.policy === policy}
            disabled={!mine}
            onClick={() => send({ type: "setPolicy", workshopId: shop.id, policy })}
          >
            {t(`policy.${policy}`, locale)}
          </CodexButton>
        ))}
      </div>
      <p class="gm-note">{t(`policy.${shop.policy}.desc`, locale)}</p>

      <div class="gm-price">
        <span>{t("inspector.price", locale)}</span>
        <CodexButton
          aria-label={t("inspector.price_down", locale)}
          disabled={!mine || shop.priceGold <= 1}
          onClick={() => setPrice(shop.priceGold - 1)}
        >
          −
        </CodexButton>
        <strong class="gm-num gm-price-value">{shop.priceGold}</strong>
        <CodexButton
          aria-label={t("inspector.price_up", locale)}
          disabled={!mine || shop.priceGold >= MAX_PRICE_GOLD}
          onClick={() => setPrice(shop.priceGold + 1)}
        >
          +
        </CodexButton>
        <span class="gm-aux gm-num">{t("inspector.fair_price", locale, { gold: metrics.suggestedFairPriceGold })}</span>
      </div>

      <dl class="gm-stats">
        <div>
          <dt>{t("inspector.batch", locale)}</dt>
          <dd class="gm-num">
            {t("inspector.batch_value", locale, {
              units: metrics.outputUnits,
              minutes: Math.round(metrics.batchMinutes),
            })}
          </dd>
        </div>
        <div>
          <dt>{t("inspector.quality", locale)}</dt>
          <dd class="gm-num">{metrics.qualityStamp.toFixed(1)} / 10</dd>
        </div>
        <div>
          <dt>{t("inspector.input_save", locale)}</dt>
          <dd class="gm-num">{Math.round(metrics.inputSaveChance * 100)}%</dd>
        </div>
      </dl>

      <Rubric>{t("inspector.demand", locale)}</Rubric>
      <StratumBars view={view} shop={shop} owner={owner} locale={locale} />

      <Meter label={t("inspector.raw", locale)} value={shop.rawStock} max={shop.maxRawStock} />
      <Meter label={t("inspector.finished", locale)} value={shop.finishedStock} max={shop.maxFinishedStock} />
      <Meter label={t("inspector.wear", locale)} value={Math.round(shop.wear)} max={MAX_WEAR} />

      {mine && (
        <>
          <Rubric>{t("inspector.masters", locale)}</Rubric>
          <YardMasters
            members={owner.members}
            workshopId={shop.id}
            locale={locale}
            onAssign={(memberId, workshopId) => send({ type: "assignMember", memberId, workshopId })}
          />
        </>
      )}
    </aside>
  );
}
