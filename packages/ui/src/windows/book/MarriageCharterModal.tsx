import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { GUILD_ADULT_AGE, MAX_DOWRY_GOLD, MAX_HOUSE_MEMBERS, t, type DynastyMember, type DynastyView, type Locale } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Choice } from "../../kit/Choice";
import { deriveMemberRegalia, MemberPortrait } from "../../kit/MemberPortrait";
import { WaxSeal } from "../../kit/WaxSeal";
import { houseNameOf, viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

const unwedAdult = (x: DynastyMember) => x.ageYears >= GUILD_ADULT_AGE && x.spouseMemberId === undefined;

/** One pledge seal per house, captioned with the house it binds. */
function Pledge({ house, locale }: { house: string; locale: Locale }) {
  return (
    <figure class="gm-stack">
      <WaxSeal status="sealed" locale={locale} />
      <figcaption class="gm-aux">{house}</figcaption>
    </figure>
  );
}

/** A charter on Aged Vellum, flanked by the two houses' seals. */
function Charter({ a, b, locale, children, ...data }: { a: string; b: string; locale: Locale; children: ComponentChildren; "data-proposal"?: string }) {
  return (
    <article class="vellum-doc gm-pact" {...data}>
      <Pledge house={a} locale={locale} />
      <div class="gm-pact-text">{children}</div>
      <Pledge house={b} locale={locale} />
    </article>
  );
}

/** Open marriage charters and the matchmaker that drafts a new one. */
export function MarriageCharterModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [ourId, setOurs] = useState("");
  const [theirKey, setTheirs] = useState("");
  const [toUs, setToUs] = useState(true);
  const [dowry, setDowry] = useState(0);
  const me = viewerOf(view);
  if (!me) return null;

  const house = (id: string) => houseNameOf(view, id, locale);
  const findMember = (dynastyId: string, memberId: string) => {
    const dynasty = view.dynasties.find((d) => d.id === dynastyId);
    const member = dynasty?.members.find((x) => x.id === memberId);
    return dynasty && member ? { dynasty, member } : null;
  };
  const memberName = (dynastyId: string, memberId: string) =>
    findMember(dynastyId, memberId)?.member.name ?? "—";
  const respond = (proposalId: string, accept: boolean) => {
    if (store.dispatchCommand({ type: "respondMarriage", proposalId, accept })) playFoley(accept ? "seal" : "parchment");
  };

  const promised = new Set(view.marriageProposals.flatMap((mp) => [mp.proposerMemberId, mp.targetMemberId]));
  const seated = new Set(view.tableSeats.map((s) => s.memberId));
  const freeAdult = (x: DynastyMember) => unwedAdult(x) && !promised.has(x.id);
  const ours = me.members.filter(freeAdult);
  const our = ours.find((x) => x.id === ourId) ?? ours[0];
  const theirs: (readonly [DynastyView, DynastyMember])[] = our
    ? view.dynasties
        .filter((d) => d.id !== me.id)
        .flatMap((d) => d.members.filter((x) => freeAdult(x) && x.sex !== our.sex).map((x) => [d, x] as const))
    : [];
  const keyOf = ([d, x]: readonly [DynastyView, DynastyMember]) => `${d.id}|${x.id}`;
  const their = theirs.find((p) => keyOf(p) === theirKey) ?? theirs[0];
  const [receiving, departing, leaving] = their
    ? toUs
      ? [me, their[0], their[1]]
      : [their[0], me, our]
    : [null, null, null];
  const matchLegal =
    !!receiving &&
    !!departing &&
    !!leaving &&
    !leaving.isHead &&
    !seated.has(leaving.id) &&
    departing.pawns.length >= 2 &&
    receiving.members.length < MAX_HOUSE_MEMBERS;
  const incoming = their && toUs ? their[1] : null;
  const bridge = incoming?.guild != null && !me.members.some((x) => x.guild === incoming.guild) ? incoming.guild : null;

  return (
    <>
      <Rubric>{t("marriage.title", locale)}</Rubric>
      <div class="gm-pacts">
        {view.marriageProposals.map((mp) => {
          const left = findMember(mp.proposerDynastyId, mp.proposerMemberId);
          const right = findMember(mp.targetDynastyId, mp.targetMemberId);
          return (
            <Charter key={mp.id} data-proposal={mp.id} a={house(mp.proposerDynastyId)} b={house(mp.targetDynastyId)} locale={locale}>
              <div class="gm-row">
                {left && (
                  <MemberPortrait
                    memberId={left.member.id}
                    name={left.member.name}
                    sex={left.member.sex}
                    ageYears={left.member.ageYears}
                    heraldry={left.dynasty.heraldry}
                    isHead={left.member.isHead}
                    conditions={left.member.conditions}
                    regalia={deriveMemberRegalia(view, left.dynasty.id, left.member.isHead)}
                    size={44}
                  />
                )}
                {right && (
                  <MemberPortrait
                    memberId={right.member.id}
                    name={right.member.name}
                    sex={right.member.sex}
                    ageYears={right.member.ageYears}
                    heraldry={right.dynasty.heraldry}
                    isHead={right.member.isHead}
                    conditions={right.member.conditions}
                    regalia={deriveMemberRegalia(view, right.dynasty.id, right.member.isHead)}
                    size={44}
                  />
                )}
                <h3 class="gm-title">
                  {t("marriage.line", locale, {
                    a: memberName(mp.proposerDynastyId, mp.proposerMemberId),
                    b: memberName(mp.targetDynastyId, mp.targetMemberId),
                  })}
                </h3>
              </div>
              <div class="gm-pact-parties">{t("book.parties", locale, { a: house(mp.proposerDynastyId), b: house(mp.targetDynastyId) })}</div>
              <p>{t("marriage.lives", locale, { house: house(mp.receivingDynastyId) })}</p>
              <div class="gm-aux gm-num">{t("marriage.dowry_line", locale, { gold: mp.dowryGold })}</div>
              <div class="gm-pact-actions">
                {mp.targetDynastyId === me.id && (
                  <>
                    <CodexButton variant="primary" onClick={() => respond(mp.id, true)}>
                      {t("marriage.accept", locale)}
                    </CodexButton>
                    <CodexButton onClick={() => respond(mp.id, false)}>{t("marriage.decline", locale)}</CodexButton>
                  </>
                )}
                {mp.proposerDynastyId === me.id && (
                  <CodexButton
                    onClick={() => {
                      if (store.dispatchCommand({ type: "cancelMarriageProposal", proposalId: mp.id })) playFoley("parchment");
                    }}
                  >
                    {t("marriage.cancel", locale)}
                  </CodexButton>
                )}
              </div>
            </Charter>
          );
        })}

        {our && their ? (
          <Charter a={house(me.id)} b={house(their[0].id)} locale={locale}>
            <div class="gm-row">
              <MemberPortrait
                memberId={our.id}
                name={our.name}
                sex={our.sex}
                ageYears={our.ageYears}
                heraldry={me.heraldry}
                isHead={our.isHead}
                conditions={our.conditions}
                regalia={deriveMemberRegalia(view, me.id, our.isHead)}
                size={44}
              />
              <MemberPortrait
                memberId={their[1].id}
                name={their[1].name}
                sex={their[1].sex}
                ageYears={their[1].ageYears}
                heraldry={their[0].heraldry}
                isHead={their[1].isHead}
                conditions={their[1].conditions}
                regalia={deriveMemberRegalia(view, their[0].id, their[1].isHead)}
                size={44}
              />
              <h3 class="gm-title">{t("marriage.compose", locale)}</h3>
            </div>
            <div class="gm-row">
              <Choice label={t("marriage.ours", locale)} value={our.id} options={ours.map((x) => [x.id, x.name] as const)} onChange={setOurs} />
              <Choice
                label={t("marriage.theirs", locale)}
                value={keyOf(their)}
                options={theirs.map((p) => [keyOf(p), `${p[1].name} · ${house(p[0].id)}`] as const)}
                onChange={setTheirs}
              />
              <Choice
                label={t("marriage.receiving", locale)}
                value={toUs ? "us" : "them"}
                options={[["us", house(me.id)], ["them", house(their[0].id)]] as const}
                onChange={(v) => setToUs(v === "us")}
              />
              <label class="gm-choice">
                <span class="gm-aux">{t("marriage.dowry", locale)}</span>
                <input
                  type="range"
                  min={0}
                  max={MAX_DOWRY_GOLD}
                  step={10}
                  value={dowry}
                  onInput={(e) => setDowry(Number(e.currentTarget.value))}
                />
                <strong class="gm-num">{dowry}</strong>
              </label>
            </div>
            {bridge && (
              <div class="gm-aux" data-guild-bridge={bridge}>
                ⚒ {t("marriage.guild_bridge", locale, { guild: t(`guild.${bridge}`, locale) })}
              </div>
            )}
            <div class="gm-pact-actions">
              <CodexButton
                variant="primary"
                disabled={!matchLegal || me.gold < dowry}
                onClick={() => {
                  const command = {
                    type: "proposeMarriage",
                    targetDynastyId: their[0].id,
                    proposerMemberId: our.id,
                    targetMemberId: their[1].id,
                    receivingDynastyId: toUs ? me.id : their[0].id,
                    dowryGold: dowry,
                  } as const;
                  if (store.dispatchCommand(command)) playFoley("seal");
                }}
              >
                {t("marriage.propose", locale)}
              </CodexButton>
            </div>
          </Charter>
        ) : (
          <p class="gm-note">{t("marriage.no_match", locale)}</p>
        )}
      </div>
    </>
  );
}
