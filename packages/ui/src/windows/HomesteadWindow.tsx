import {
  HOME_LEVEL_DEFS,
  nextRoomBuild,
  repairCostGold,
  resolveMsg,
  ROOM_DEFS,
  roomTier,
  seasonOf,
  t,
  WINTER_CELLAR_COST_GOLD,
  type AnyCommand,
  type HomeLevel,
  type HomesteadState,
  type RoomId,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Meter, Rubric } from "../kit/Buttons";
import { canPay } from "../play";
import { viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";
import { ActivityList } from "./ActivityList";
import { HomesteadEstate } from "./HomesteadEstate";

/** Rival rooms share a row. */
const ROOM_ROWS: readonly (readonly RoomId[])[] = [
  ["kitchen", "nursery"],
  ["study", "chapel"],
  ["parlour", "great_hall"],
];

/** Why `nextRoomBuild` refuses; `null` when it allows the build. */
function roomBlocker(home: HomesteadState, id: RoomId) {
  if (nextRoomBuild(home, id)) return null;
  const def = ROOM_DEFS[id];
  if (home.rooms.some((r) => r.id === def.rival)) return "home.room_rival";
  if (home.level < def.minHomeLevel) return "home.room_level";
  return roomTier(home, id) === 0 ? "home.room_slots" : "home.room_max";
}

export function HomesteadWindow() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me) return null;
  const home = me.homestead;
  const level = HOME_LEVEL_DEFS[home.level];
  const next = home.level < 4 ? HOME_LEVEL_DEFS[(home.level + 1) as HomeLevel] : null;
  const repair = repairCostGold(home);
  const season = seasonOf(view.minute);
  const cellarSeason = season === "autumn" || season === "winter";
  const payer = view.viewerMemberId ?? me.hero.memberId;
  const send = (command: AnyCommand) => {
    if (store.dispatchCommand(command)) playFoley("coin");
  };

  return (
    <aside class="gm-window gm-card gm-side" data-window="homestead">
      <header class="gm-window-head">
        <div>
          <div class="gm-aux">{t("home.title", locale)}</div>
          <h2 class="gm-title">{resolveMsg(level.name, locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      {next ? (
        <CodexButton
          variant="primary"
          data-upgrade
          disabled={me.gold < next.upgradeCostGold}
          onClick={() => send({ type: "upgradeHome" })}
        >
          {t("home.upgrade", locale, { name: resolveMsg(next.name, locale), cost: next.upgradeCostGold })}
        </CodexButton>
      ) : (
        <p class="gm-note">{t("home.max_level", locale)}</p>
      )}

      <Meter label={t("home.condition", locale)} value={home.homeCondition} max={100} />
      <CodexButton
        disabled={home.homeCondition >= 100 || !canPay(view, me, payer, repair)}
        onClick={() => send({ type: "repairHome" })}
      >
        {t("home.repair", locale, { cost: repair })}
      </CodexButton>
      <CodexButton
        disabled={home.winterCellarStocked || !cellarSeason || !canPay(view, me, payer, WINTER_CELLAR_COST_GOLD)}
        onClick={() => send({ type: "stockWinterCellar" })}
      >
        {home.winterCellarStocked
          ? t("home.cellar_stocked", locale)
          : t("home.cellar_stock", locale, { cost: WINTER_CELLAR_COST_GOLD })}
      </CodexButton>
      {!cellarSeason && <p class="gm-aux">{t("home.cellar_season", locale)}</p>}

      <Rubric>{t("home.rooms", locale, { used: home.rooms.length, max: level.maxRoomSlots })}</Rubric>
      {ROOM_ROWS.map((pair) => (
        <div key={pair[0]} class="gm-room-pair">
          {pair.map((id) => {
            const tier = roomTier(home, id);
            const build = nextRoomBuild(home, id);
            const blocker = roomBlocker(home, id);
            return (
              <article key={id} class="gm-room" data-room={id}>
                <strong>{resolveMsg(ROOM_DEFS[id].name, locale)}</strong>
                <div class="gm-note">{resolveMsg(ROOM_DEFS[id].desc, locale)}</div>
                <div class="gm-aux gm-reason">
                  {tier > 0 && t("home.tier", locale, { tier })}
                  {blocker && ` ${t(blocker, locale)}`}
                </div>
                <CodexButton
                  disabled={!build || me.gold < build.costGold}
                  onClick={() => send({ type: "buildHomeRoom", roomId: id })}
                >
                  {t("home.build", locale, {
                    tier: build?.tier ?? Math.max(1, tier),
                    cost: build?.costGold ?? ROOM_DEFS[id].tierCostsGold[Math.max(0, tier - 1)],
                  })}
                </CodexButton>
              </article>
            );
          })}
        </div>
      ))}

      <HomesteadEstate view={view} me={me} locale={locale} send={send} />

      <Rubric>{t("act.title", locale)}</Rubric>
      <ActivityList plotId={me.manorPlotId} kinds={["home_rest", "family_supper", "mentor_heir"]} />
    </aside>
  );
}
