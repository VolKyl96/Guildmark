import {
  DISTANT_CITIES,
  getSlotOptionById,
  getTownGraph,
  HOME_LEVEL_DEFS,
  HOMESTEAD_YARD_DEFS,
  resolveMsg,
  ROOM_DEFS,
  t,
  TRADITION_DEFINITIONS,
  voteMajority,
  type HouseVoteAction,
  type Locale,
  type PlayerWorldView,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, Rubric } from "../kit/Buttons";
import { humanSeatsOf } from "../play";
import { viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

function describe(action: HouseVoteAction, view: PlayerWorldView, locale: Locale): string {
  const town = getTownGraph(view.townId);
  const named = (name: { uk: string; en: string } | undefined, fallback: string) =>
    name ? resolveMsg(name, locale) : fallback;
  switch (action.kind) {
    case "foundWorkshop":
      return t("vote.found", locale, {
        name: `${t(`workshop.${action.workshopKind}`, locale)} · ${named(
          town.plots.find((p) => p.id === action.plotId)?.name,
          action.plotId
        )}`,
      });
    case "equipSlot":
      return t("vote.equip", locale, { name: named(getSlotOptionById(action.optionId)?.name, action.optionId) });
    case "breakPact":
      return t("vote.break_pact", locale, {
        name: named(view.pacts.find((p) => p.id === action.pactId)?.title, action.pactId),
      });
    case "upgradeHome":
      return t("vote.upgrade", locale, { name: resolveMsg(HOME_LEVEL_DEFS[action.targetLevel].name, locale) });
    case "buildHomeRoom":
      return t("vote.room", locale, { name: resolveMsg(ROOM_DEFS[action.roomId].name, locale) });
    case "dispatchCaravan":
      return t("vote.caravan", locale, { name: resolveMsg(DISTANT_CITIES[action.cityId].name, locale) });
    case "treasurySpend":
      return t("vote.spend", locale);
    case "electHouseHead": {
      const heir = view.dynasties.flatMap((d) => d.members).find((x) => x.id === action.memberId);
      return t("vote.electHouseHead", locale, { name: heir?.name ?? action.memberId });
    }
    case "proposeMarriage":
    case "acceptMarriage": {
      const mp = action.kind === "acceptMarriage" ? view.marriageProposals.find((x) => x.id === action.proposalId) : action;
      const member = (id: string | undefined) => view.dynasties.flatMap((d) => d.members).find((x) => x.id === id)?.name;
      const pair = mp
        ? `${member(mp.proposerMemberId) ?? mp.proposerMemberId} & ${member(mp.targetMemberId) ?? mp.targetMemberId}`
        : action.kind === "acceptMarriage" ? action.proposalId : "";
      return t(action.kind === "proposeMarriage" ? "vote.proposeMarriage" : "vote.acceptMarriage", locale, { name: pair });
    }
    case "proposePact":
      return t("vote.proposePact", locale, { name: t(`pact.clause.${action.clause.kind}`, locale) });
    case "acceptPact": {
      const kind = view.pactProposals.find((x) => x.id === action.proposalId)?.clause.kind;
      return t("vote.acceptPact", locale, { name: kind ? t(`pact.clause.${kind}`, locale) : action.proposalId });
    }
    case "adoptTradition":
      return t("vote.adoptTradition", locale, { name: resolveMsg(TRADITION_DEFINITIONS[action.traditionId].name, locale) });
    case "buildHomesteadYard":
      return t("vote.buildYard", locale, { name: resolveMsg(HOMESTEAD_YARD_DEFS[action.upgradeId].name, locale) });
    case "relocateManor":
      return t("vote.relocateManor", locale, {
        name: named(town.plots.find((p) => p.id === action.plotId)?.name, action.plotId),
      });
  }
}

/** Open proposals of a shared house; absent when there is nothing to decide. */
export function HouseVoteBanner() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me?.houseVotes || me.houseVotes.length === 0) return null;
  const needed = voteMajority(humanSeatsOf(view, me.id).length);
  const voter = view.viewerMemberId ?? me.hero.memberId;

  return (
    <section class="gm-card gm-votes" aria-label={t("vote.title", locale)}>
      <Rubric>{t("vote.title", locale)}</Rubric>
      <ul class="gm-list">
        {me.houseVotes.map((vote) => {
          const voted = vote.yesMemberIds.includes(voter) || vote.noMemberIds.includes(voter);
          const cast = (choice: "yes" | "no") => {
            if (store.dispatchCommand({ type: "castHouseVote", voteId: vote.id, vote: choice })) playFoley("seal");
          };
          return (
            <li key={vote.id} data-vote={vote.id}>
              <div>
                <strong>{describe(vote.action, view, locale)}</strong>
                <div class="gm-aux gm-num">
                  {t("vote.escrow", locale, { gold: vote.escrowGold })} ·{" "}
                  {t("vote.tally", locale, { yes: vote.yesMemberIds.length, needed })}
                  {voted && ` · ${t("vote.voted", locale)}`}
                </div>
              </div>
              <div class="gm-row">
                <CodexButton variant="primary" disabled={voted} onClick={() => cast("yes")}>
                  {t("vote.approve", locale)}
                </CodexButton>
                <CodexButton disabled={voted} onClick={() => cast("no")}>
                  {t("vote.reject", locale)}
                </CodexButton>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
