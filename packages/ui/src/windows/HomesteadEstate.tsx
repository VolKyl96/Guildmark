import {
  CIVIC_PILLAR_RENT_GOLD,
  getTownGraph,
  HOMESTEAD_YARD_DEFS,
  HOMESTEAD_YARD_IDS,
  LEASE_DAWN_RENT_GOLD,
  nextYardCost,
  RELOCATE_MANOR_COST_GOLD,
  RELOCATE_MIN_HOME_LEVEL,
  resolveMsg,
  t,
  type AnyCommand,
  type DynastyView,
  type Locale,
  type PlayerWorldView,
  type TownId,
} from "@guildmark/core";
import { CodexButton, Rubric } from "../kit/Buttons";
import { isVacantManor } from "../play";

const plotName = (id: string, townId: TownId, locale: Locale) => {
  const plot = getTownGraph(townId).plots.find((p) => p.id === id);
  return plot ? resolveMsg(plot.name, locale) : id;
};

export interface HomesteadEstateProps {
  readonly view: PlayerWorldView;
  readonly me: DynastyView;
  readonly locale: Locale;
  readonly send: (command: AnyCommand) => void;
}

/** Courtyard upgrades, Upper Terrace relocation and the houses let out for dawn rent. */
export function HomesteadEstate({ view, me, locale, send }: HomesteadEstateProps) {
  const home = me.homestead;
  const vacant = getTownGraph(view.townId).plots.filter((p) => isVacantManor(view, p.id));
  const rent = LEASE_DAWN_RENT_GOLD + (me.traditions.includes("civic_pillar") ? CIVIC_PILLAR_RENT_GOLD : 0);
  const canMove = home.level >= RELOCATE_MIN_HOME_LEVEL;

  return (
    <>
      <Rubric>{t("home.yards", locale, { used: home.yardUpgrades.length, max: home.level })}</Rubric>
      <div class="gm-room-pair">
        {HOMESTEAD_YARD_IDS.map((id) => {
          const def = HOMESTEAD_YARD_DEFS[id];
          const cost = nextYardCost(home, id);
          const built = home.yardUpgrades.includes(id);
          return (
            <article key={id} class="gm-room" data-yard-upgrade={id} data-built={built}>
              <strong>{resolveMsg(def.name, locale)}</strong>
              <div class="gm-note">{resolveMsg(def.desc, locale)}</div>
              {built ? (
                <div class="gm-aux">✓ {t("home.yard_built", locale)}</div>
              ) : (
                <CodexButton
                  disabled={cost === null || me.gold < cost}
                  onClick={() => send({ type: "buildHomesteadYard", upgradeId: id })}
                >
                  {t("home.yard_build", locale, { cost: def.costGold })}
                </CodexButton>
              )}
            </article>
          );
        })}
      </div>

      <Rubric>{t("home.relocate_title", locale)}</Rubric>
      {!canMove && <p class="gm-aux">{t("home.relocate_level", locale)}</p>}
      {vacant.length === 0 ? (
        <p class="gm-note">{t("home.no_vacant", locale)}</p>
      ) : (
        vacant.map((plot) => (
          <div key={plot.id} class="gm-row" data-vacant-manor={plot.id}>
            <span>{resolveMsg(plot.name, locale)}</span>
            <CodexButton
              disabled={!canMove || me.gold < RELOCATE_MANOR_COST_GOLD}
              onClick={() => send({ type: "relocateManor", plotId: plot.id })}
            >
              {t("home.relocate", locale, { cost: RELOCATE_MANOR_COST_GOLD })}
            </CodexButton>
          </div>
        ))
      )}

      <Rubric>{t("home.leases", locale)}</Rubric>
      {home.leasedPlotIds.length === 0 ? (
        <p class="gm-note">{t("home.no_leases", locale)}</p>
      ) : (
        <ul class="gm-sales">
          {home.leasedPlotIds.map((id) => (
            <li key={id} class="gm-num" data-lease={id}>
              {t("home.lease_line", locale, { plot: plotName(id, view.townId, locale), gold: rent })}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
