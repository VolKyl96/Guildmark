import {
  FREE_COMPANY_CONTRACT_IDS,
  FREE_COMPANY_CONTRACTS,
  FREE_COMPANY_MIN_CIVIC_RANK,
  freeCompanyRewardGold,
  GUILD_IDS,
  GUILD_STATUTE_IDS,
  guildVotingWeight,
  houseTitle,
  isFreeHouse,
  resolveMsg,
  seasonIndexOf,
  t,
  trustBetween,
  type AnyCommand,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { HouseShield } from "../../kit/HouseShield";
import { houseNameOf, viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

/** Guild coalitions, standing with the rival houses, and the Free Seasonal Company. */
export function CoalitionsTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me) return null;
  const send = (command: AnyCommand) => {
    if (store.dispatchCommand(command)) playFoley("seal");
  };
  const rivals = view.dynasties.filter((d) => d.id !== me.id);
  const free = isFreeHouse(view, me.id) && me.civicRank >= FREE_COMPANY_MIN_CIVIC_RANK;
  const marched = me.lastFreeCompanySeason === seasonIndexOf(view.minute);

  return (
    <>
      <Rubric>{t("coalition.title", locale)}</Rubric>
      <div class="gm-room-pair">
        {GUILD_IDS.map((guildId) => {
          const c = view.coalitions[guildId];
          const myWeight = guildVotingWeight(me, guildId);
          const myVote = Object.hasOwn(c.votes, me.id) ? c.votes[me.id] : me.id;
          const voters = view.dynasties.filter((d) => guildVotingWeight(d, guildId) > 0);
          return (
            <article key={guildId} class="gm-room" data-coalition={guildId}>
              <strong>{t(`guild.${guildId}`, locale)}</strong>
              <div class="gm-aux">
                {c.aldermanDynastyId === null
                  ? t("coalition.no_alderman", locale)
                  : t("coalition.alderman", locale, { house: houseNameOf(view, c.aldermanDynastyId, locale) })}
              </div>
              <div>
                <strong>{t(`statute.${c.statute}`, locale)}</strong>
                <div class="gm-note">{t(`statute.${c.statute}.desc`, locale)}</div>
              </div>
              <ul class="gm-sales">
                {voters.map((d) => (
                  <li key={d.id} class="gm-row">
                    <span>{houseTitle(d.houseName, locale)}</span>
                    <span class="gm-aux gm-num">{t("coalition.weight", locale, { weight: guildVotingWeight(d, guildId) })}</span>
                    {myWeight > 0 && (
                      <CodexButton
                        variant="ghost"
                        disabled={myVote === d.id}
                        onClick={() => send({ type: "castGuildVote", guildId, candidateDynastyId: d.id })}
                      >
                        {t("coalition.vote", locale, { house: houseTitle(d.houseName, locale) })}
                      </CodexButton>
                    )}
                  </li>
                ))}
              </ul>
              {c.aldermanDynastyId === me.id &&
                GUILD_STATUTE_IDS.map((statute) => (
                  <CodexButton
                    key={statute}
                    disabled={c.statute === statute}
                    onClick={() => send({ type: "enactGuildStatute", guildId, statute })}
                  >
                    {`${t("coalition.enact", locale)}: ${t(`statute.${statute}`, locale)}`}
                  </CodexButton>
                ))}
            </article>
          );
        })}
      </div>

      <Rubric>{t("diplomacy.title", locale)}</Rubric>
      <ul class="gm-traditions">
        {rivals.map((rival) => {
          const [a, b] = me.id < rival.id ? [me.id, rival.id] : [rival.id, me.id];
          const memories = view.relations.find((r) => r.houseAId === a && r.houseBId === b)?.memories ?? [];
          return (
            <li key={rival.id} class="gm-row" data-relation={rival.id}>
              <HouseShield primary={rival.heraldry.primaryHex} accent={rival.heraldry.accentHex} />
              <div>
                <strong>{houseTitle(rival.houseName, locale)}</strong>
                <div class="gm-aux gm-num">{t("diplomacy.trust", locale, { trust: trustBetween(view, me.id, rival.id) })}</div>
                {memories.length > 0 && (
                  <div class="gm-note">{memories.map((m) => `${t(`diplomacy.${m.kind}`, locale)} (${m.delta > 0 ? "+" : ""}${m.delta})`).join(" · ")}</div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Rubric>{t("freeco.title", locale)}</Rubric>
      {!free && <p class="gm-note">{t("freeco.locked", locale)}</p>}
      {free && marched && <p class="gm-note">{t("freeco.done", locale)}</p>}
      <div class="gm-room-pair">
        {FREE_COMPANY_CONTRACT_IDS.map((id) => {
          const contract = FREE_COMPANY_CONTRACTS[id];
          return (
            <article key={id} class="gm-room" data-contract={id}>
              <strong>{resolveMsg(contract.name, locale)}</strong>
              <div class="gm-aux gm-num">
                {t("freeco.reward", locale, { gold: freeCompanyRewardGold(view, id), renown: contract.renown })}
              </div>
              <CodexButton disabled={!free || marched} onClick={() => send({ type: "dispatchFreeCompany", contractId: id })}>
                {t("freeco.dispatch", locale)}
              </CodexButton>
            </article>
          );
        })}
      </div>
    </>
  );
}
