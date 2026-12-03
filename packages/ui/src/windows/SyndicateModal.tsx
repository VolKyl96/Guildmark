import { useState } from "preact/hooks";
import {
  APPROACH_ROUTES,
  districtsForTown,
  DISTRICT_WATCH_GOLD,
  isDuskOrNight,
  NIGHT_ONLY_OPS,
  resolveMsg,
  SMUGGLED_UNIT_GOLD,
  SYNDICATE_OP_FEES,
  SYNDICATE_OP_KINDS,
  t,
  type ApproachRouteId,
  type SyndicateOpKind,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { Choice } from "../kit/Choice";
import { houseNameOf, viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

/** Wharfside Syndicate panel: day & night operations, approach routes, scouted peril, and neighbourhood watch. */
export function SyndicateModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [opKind, setOpKind] = useState<SyndicateOpKind>("spy_ledger");
  const [route, setRoute] = useState<ApproachRouteId>("wharf_alley");
  const [rivalId, setRivalId] = useState("");
  const [yardId, setYardId] = useState("");
  const me = viewerOf(view);
  if (!me) return null;

  const bag = me.ownSecretBag ?? { smuggledGoods: 0, secretPlotTargetId: null, nightStamina: 0 };
  const dusk = isDuskOrNight(view.minute);
  const nightLocked = NIGHT_ONLY_OPS.has(opKind) && !dusk;
  const fee = SYNDICATE_OP_FEES[opKind];

  const rivals = view.dynasties.filter((d) => d.id !== me.id);
  const higherRivals = rivals.filter((d) => d.guildmarkRank > me.guildmarkRank);
  const targetPool = opKind === "forge_guildmark" ? higherRivals : rivals;
  const rival = targetPool.find((d) => d.id === rivalId) ?? targetPool[0];

  const myYards = view.workshops.filter((w) => w.ownerDynastyId === me.id);
  const rivalYards = view.workshops.filter((w) => w.ownerDynastyId !== me.id);
  const yardPool = opKind === "forge_guildmark" ? myYards : opKind === "sabotage_yard" ? rivalYards : [];
  const targetYard = yardPool.find((w) => w.id === yardId) ?? yardPool[0];

  const needsRival = opKind === "spy_ledger" || opKind === "forge_guildmark" || opKind === "night_poison";
  const needsYard = opKind === "forge_guildmark" || opKind === "sabotage_yard";
  const canLaunch =
    !nightLocked &&
    bag.nightStamina >= 1 &&
    me.gold >= fee &&
    (!needsRival || !!rival) &&
    (!needsYard || !!targetYard);

  const scouted = view.scoutedDisaster;

  return (
    <section class="gm-window gm-card gm-modal" data-window="syndicate">
      <header class="gm-window-head">
        <div>
          <Rubric>{t("syndicate.title", locale)}</Rubric>
          <h2 class="gm-title">{t("syndicate.title", locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      {scouted && (
        <div class="gm-alert-banner" data-scouted-disaster={scouted.kind}>
          ⚠{" "}
          {t("syndicate.scouted_banner", locale, {
            season: t(`season.${scouted.season}`, locale),
            kind: t(`disaster.${scouted.kind}`, locale),
            district: t(`district.${scouted.targetDistrict}`, locale),
          })}
        </div>
      )}

      <div class="gm-row">
        <span class="gm-num">{t("syndicate.stamina", locale, { n: bag.nightStamina })}</span>
        <span class="gm-num">{t("syndicate.smuggled", locale, { n: bag.smuggledGoods })}</span>
        <span class="gm-num">{t("syndicate.operatives", locale, { n: view.ownOperatives.length })}</span>
        {bag.smuggledGoods >= 1 && (
          <CodexButton
            onClick={() => {
              if (store.dispatchCommand({ type: "sellSmuggledGoods" })) playFoley("coin");
            }}
          >
            {t("syndicate.sellSmuggled", locale, { gold: SMUGGLED_UNIT_GOLD })}
          </CodexButton>
        )}
      </div>

      <div class="gm-row">
        <Choice
          label={t("syndicate.op_label", locale)}
          value={opKind}
          options={SYNDICATE_OP_KINDS.map((k) => [k, `${t(`syndicate.op.${k}`, locale)} (${SYNDICATE_OP_FEES[k]})`] as const)}
          onChange={setOpKind}
        />
        <Choice
          label={t("syndicate.route_label", locale)}
          value={route}
          options={APPROACH_ROUTES.map((r) => [r, t(`syndicate.route.${r}`, locale)] as const)}
          onChange={setRoute}
        />
        {needsRival && rival && (
          <Choice
            label={t("syndicate.target_house", locale)}
            value={rival.id}
            options={targetPool.map((d) => [d.id, houseNameOf(view, d.id, locale)] as const)}
            onChange={setRivalId}
          />
        )}
        {needsYard && targetYard && (
          <Choice
            label={t("syndicate.target_yard", locale)}
            value={targetYard.id}
            options={yardPool.map((w) => [w.id, `${resolveMsg(w.name, locale)} · ${houseNameOf(view, w.ownerDynastyId, locale)}`] as const)}
            onChange={setYardId}
          />
        )}
      </div>

      {nightLocked && <div class="gm-aux">{t("syndicate.night_only", locale)}</div>}

      <div class="gm-row">
        <CodexButton
          variant="primary"
          disabled={!canLaunch}
          onClick={() => {
            const cmd = {
              type: "launchSyndicateOp",
              opKind,
              approachRoute: route,
              ...(needsRival && rival ? { targetDynastyId: rival.id } : {}),
              ...(needsYard && targetYard ? { targetWorkshopId: targetYard.id } : {}),
            } as const;
            if (store.dispatchCommand(cmd)) playFoley("parchment");
          }}
        >
          {t("syndicate.launch", locale, { gold: fee })}
        </CodexButton>
      </div>

      <Rubric>{t("syndicate.fundWatch", locale, { gold: DISTRICT_WATCH_GOLD })}</Rubric>
      {view.districtWatches.length > 0 && (
        <div class="gm-aux">
          {t("syndicate.watch_active", locale, {
            districts: view.districtWatches.map((d) => t(`district.${d}`, locale)).join(", "),
          })}
        </div>
      )}
      <div class="gm-row">
        {districtsForTown(view.townId).map((district) => {
          const lit = view.districtWatches.includes(district);
          return (
            <CodexButton
              key={district}
              disabled={lit || me.gold < DISTRICT_WATCH_GOLD}
              onClick={() => {
                if (store.dispatchCommand({ type: "fundDistrictWatch", district })) playFoley("coin");
              }}
            >
              {t(`district.${district}`, locale)} {lit ? "✓" : `· ${DISTRICT_WATCH_GOLD}`}
            </CodexButton>
          );
        })}
      </div>
    </section>
  );
}
