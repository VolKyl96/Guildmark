import { useState } from "preact/hooks";
import {
  canHoldMagistratOffice,
  CIVIC_PILLAR_KEYS,
  civicVoteWeight,
  districtsForTown,
  GATE_TARIFF_IDS,
  GOOD_DEFS,
  GUILD_IDS,
  MAGISTRAT_OFFICE_IDS,
  resolveMsg,
  t,
  TOWN_DECREE_IDS,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Choice } from "../../kit/Choice";
import { deriveMemberRegalia, MemberPortrait } from "../../kit/MemberPortrait";
import { houseNameOf, viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

/** Magistrat offices & levers, Cross-Guild Civic Project («Цехова Толока») and Magistrat Court. */
export function MagistratTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [inspectId, setInspectId] = useState("");
  const me = viewerOf(view);
  if (!me) return null;

  const { magistrat, civicProject, courtCases } = view;
  const house = (id: string | null) => (id ? houseNameOf(view, id, locale) : t("magistrat.vacant", locale));
  const headOf = (dynastyId: string) => {
    const dynasty = view.dynasties.find((d) => d.id === dynastyId);
    const head = dynasty?.members.find((m) => m.isHead) ?? dynasty?.members[0];
    return dynasty && head ? { dynasty, head } : null;
  };
  const myWeight = civicVoteWeight(me);
  const holdsOffice = MAGISTRAT_OFFICE_IDS.some((id) => magistrat.offices[id].holderDynastyId === me.id);
  const isTribune = magistrat.offices.peoples_tribune.holderDynastyId === me.id;
  const isAlderman = GUILD_IDS.some((g) => view.coalitions[g].aldermanDynastyId === me.id);
  const canCallAuction =
    magistrat.offices.burgomaster.holderDynastyId === me.id ||
    view.coalitions.merchants.aldermanDynastyId === me.id;

  const rivalYards = view.workshops.filter((w) => w.ownerDynastyId !== me.id);
  const inspectTarget = rivalYards.find((w) => w.id === inspectId) ?? rivalYards[0];

  return (
    <div class="gm-stack" data-tab="magistrat">
      <Rubric>
        {t("magistrat.title", locale)} · {t("coalition.weight", locale, { weight: myWeight })}
      </Rubric>

      <div class="gm-grid-cards">
        {MAGISTRAT_OFFICE_IDS.map((officeId) => {
          const seat = magistrat.offices[officeId];
          const myChoice = Object.hasOwn(seat.votes, me.id) ? seat.votes[me.id] : me.id;
          const candidates = view.dynasties.filter((d) => canHoldMagistratOffice(view, d, officeId));
          return (
            <article key={officeId} class="gm-member" data-office={officeId}>
              <h3 class="gm-title">{t(`magistrat.office.${officeId}`, locale)}</h3>
              {officeId === "peoples_tribune" && <div class="gm-aux">{t("magistrat.free_only", locale)}</div>}
              <div class="gm-num">{house(seat.holderDynastyId)}</div>
              <div class="gm-row">
                {candidates.map((cand) => (
                  <CodexButton
                    key={cand.id}
                    variant={myChoice === cand.id ? "primary" : "ghost"}
                    onClick={() => {
                      if (store.dispatchCommand({ type: "castMagistratVote", officeId, candidateDynastyId: cand.id })) {
                        playFoley("parchment");
                      }
                    }}
                  >
                    {t("magistrat.vote", locale, { name: house(cand.id) })}
                  </CodexButton>
                ))}
              </div>
            </article>
          );
        })}
      </div>

      <div class="gm-row">
        {magistrat.offices.burgomaster.holderDynastyId === me.id ? (
          <Choice
            label={t("magistrat.decree_label", locale)}
            value={magistrat.decree}
            options={TOWN_DECREE_IDS.map((d) => [d, t(`magistrat.decree.${d}`, locale)] as const)}
            onChange={(decree) => {
              if (store.dispatchCommand({ type: "enactTownDecree", decree })) playFoley("seal");
            }}
          />
        ) : (
          <div class="gm-aux">
            {t("magistrat.decree_label", locale)}: <strong>{t(`magistrat.decree.${magistrat.decree}`, locale)}</strong>
          </div>
        )}

        {magistrat.offices.watch_captain.holderDynastyId === me.id ? (
          <Choice
            label={t("magistrat.patrol_label", locale)}
            value={magistrat.patrolDistrict}
            options={districtsForTown(view.townId).map((d) => [d, t(`district.${d}`, locale)] as const)}
            onChange={(district) => {
              if (store.dispatchCommand({ type: "setWatchDistrict", district })) playFoley("parchment");
            }}
          />
        ) : (
          <div class="gm-aux">{t("magistrat.patrol", locale, { district: t(`district.${magistrat.patrolDistrict}`, locale) })}</div>
        )}

        {magistrat.offices.customs_warden.holderDynastyId === me.id ? (
          <Choice
            label={t("magistrat.tariff_label", locale)}
            value={magistrat.gateTariff}
            options={GATE_TARIFF_IDS.map((g) => [g, t(`magistrat.tariff.${g}`, locale)] as const)}
            onChange={(tariff) => {
              if (store.dispatchCommand({ type: "setGateTariff", tariff })) playFoley("coin");
            }}
          />
        ) : (
          <div class="gm-aux">
            {t("magistrat.tariff_label", locale)}: <strong>{t(`magistrat.tariff.${magistrat.gateTariff}`, locale)}</strong>
          </div>
        )}

        {canCallAuction && (
          <CodexButton
            onClick={() => {
              if (store.dispatchCommand({ type: "callFairAuction" })) {
                playFoley("gavel");
                store.openModal("auction");
              }
            }}
          >
            {t("auction.call", locale)}
          </CodexButton>
        )}
      </div>

      {civicProject && (
        <section class="gm-member" data-civic-project={civicProject.kind}>
          <Rubric>{t("civic.title", locale)}</Rubric>
          <div class="gm-row">
            <strong class="gm-title">{t(`civic.kind.${civicProject.kind}`, locale)}</strong>
            <span class="gm-num">{t("civic.prize", locale, { gold: civicProject.rewardEscrowGold })}</span>
          </div>
          {civicProject.completed ? (
            <div class="gm-aux">{t("civic.completed", locale)}</div>
          ) : (
            <div class="gm-grid-cards">
              {CIVIC_PILLAR_KEYS.map((pillar) => {
                const done = civicProject.pillarProgress[pillar];
                const needed = civicProject.requiredPerPillar;
                const good = civicProject.pillarGoods[pillar];
                return (
                  <div key={pillar} class="gm-stack">
                    <div>
                      <strong>{t(`civic.pillar.${pillar}`, locale)}</strong> · {resolveMsg(GOOD_DEFS[good].name, locale)}
                    </div>
                    <div class="gm-aux gm-num">{t("civic.progress", locale, { done, needed })}</div>
                    <CodexButton
                      disabled={done >= needed}
                      onClick={() => {
                        if (store.dispatchCommand({ type: "contributeCivicProject", pillar })) playFoley("coin");
                      }}
                    >
                      {t("civic.contribute", locale)}
                    </CodexButton>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <Rubric>{t("court.title", locale)}</Rubric>
      {(isTribune || isAlderman) && inspectTarget && (
        <div class="gm-row">
          <Choice
            label={t("court.inspect", locale)}
            value={inspectTarget.id}
            options={rivalYards.map((w) => [w.id, `${resolveMsg(w.name, locale)} · ${house(w.ownerDynastyId)}`] as const)}
            onChange={setInspectId}
          />
          <CodexButton
            onClick={() => {
              if (store.dispatchCommand({ type: "inspectWorkshop", workshopId: inspectTarget.id })) playFoley("seal");
            }}
          >
            {t("court.inspect", locale)}
          </CodexButton>
        </div>
      )}

      <div class="gm-stack">
        <div class="gm-aux">{t("court.evidence_title", locale)}</div>
        {(me.ownEvidence ?? []).length === 0 ? (
          <p class="gm-note">{t("court.no_evidence", locale)}</p>
        ) : (
          (me.ownEvidence ?? []).map((ev) => (
            <div key={ev.id} class="gm-row gm-member">
              <span>
                <strong>{t(`court.evidence.${ev.kind}`, locale)}</strong> · {house(ev.culpritDynastyId)} · {ev.fineGold}
              </span>
              <CodexButton
                variant="primary"
                onClick={() => {
                  if (store.dispatchCommand({ type: "fileCourtCase", evidenceId: ev.id })) playFoley("seal");
                }}
              >
                {t("court.file", locale)}
              </CodexButton>
            </div>
          ))
        )}
      </div>

      <div class="gm-stack">
        {courtCases.length === 0 ? (
          <p class="gm-note">{t("court.no_cases", locale)}</p>
        ) : (
          courtCases.map((c) => {
            const canVote = holdsOffice && c.status === "open" && c.culpritDynastyId !== me.id && !c.voterDynastyIds.includes(me.id);
            const plaintiff = headOf(c.plaintiffDynastyId);
            const culprit = headOf(c.culpritDynastyId);
            return (
              <article key={c.id} class="gm-member" data-case={c.id}>
                <div class="gm-row">
                  <strong>{t(`court.evidence.${c.kind}`, locale)}</strong>
                  <span class="gm-aux">{t(`court.status.${c.status}`, locale)}</span>
                </div>
                <div class="gm-row">
                  {plaintiff && (
                    <MemberPortrait
                      memberId={plaintiff.head.id}
                      name={plaintiff.head.name}
                      sex={plaintiff.head.sex}
                      ageYears={plaintiff.head.ageYears}
                      heraldry={plaintiff.dynasty.heraldry}
                      isHead={plaintiff.head.isHead}
                      conditions={plaintiff.head.conditions}
                      regalia={deriveMemberRegalia(view, plaintiff.dynasty.id, plaintiff.head.isHead)}
                      size={40}
                    />
                  )}
                  <span>
                    {t("court.case_line", locale, {
                      plaintiff: house(c.plaintiffDynastyId),
                      culprit: house(c.culpritDynastyId),
                      gold: c.fineGold,
                    })}
                  </span>
                  {culprit && (
                    <MemberPortrait
                      memberId={culprit.head.id}
                      name={culprit.head.name}
                      sex={culprit.head.sex}
                      ageYears={culprit.head.ageYears}
                      heraldry={culprit.dynasty.heraldry}
                      isHead={culprit.head.isHead}
                      conditions={culprit.head.conditions}
                      regalia={deriveMemberRegalia(view, culprit.dynasty.id, culprit.head.isHead)}
                      size={40}
                    />
                  )}
                </div>
                <div class="gm-aux gm-num">{t("court.tally", locale, { guilty: c.guiltyVotes, dismiss: c.dismissVotes })}</div>
                {canVote && (
                  <div class="gm-row">
                    <CodexButton
                      variant="primary"
                      onClick={() => {
                        if (store.dispatchCommand({ type: "voteCourtCase", caseId: c.id, verdict: "guilty" })) playFoley("gavel");
                      }}
                    >
                      {t("court.verdict.guilty", locale)}
                    </CodexButton>
                    <CodexButton
                      onClick={() => {
                        if (store.dispatchCommand({ type: "voteCourtCase", caseId: c.id, verdict: "dismiss" })) playFoley("gavel");
                      }}
                    >
                      {t("court.verdict.dismiss", locale)}
                    </CodexButton>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
