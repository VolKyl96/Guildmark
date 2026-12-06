import {
  FAMILY_ROLES,
  FOSTER_APPRENTICE_COST_GOLD,
  FOSTER_MAX_AGE,
  FOSTER_MIN_AGE,
  GUILD_ADULT_AGE,
  HEIRLOOM_DEFS,
  houseTitle,
  resolveMsg,
  roomTier,
  t,
  type DynastyMember,
  type DynastyView,
  type FamilyRole,
  type Locale,
  type PlayerWorldView,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { deriveMemberRegalia, MemberPortrait } from "../../kit/MemberPortrait";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";
import { roleTitle } from "../roles";

/** Houses that would take a youth of `me` (core `fosterApprentice`): a parlour or a sealed pact, and a master. */
function fosterHouses(view: PlayerWorldView, me: DynastyView): DynastyView[] {
  const allied = (id: string) =>
    view.pacts.some(
      (p) => p.status === "sealed" && [p.partyADynastyId, p.partyBDynastyId].includes(me.id) && [p.partyADynastyId, p.partyBDynastyId].includes(id)
    );
  return view.dynasties.filter(
    (d) =>
      d.id !== me.id &&
      (roomTier(d.homestead, "parlour") > 0 || allied(d.id)) &&
      d.members.some((x) => x.guild !== null && x.guildRank >= 2)
  );
}

function guildLine(member: Pick<DynastyMember, "guild" | "guildRank">, locale: Locale) {
  return member.guild === null
    ? t("guild.none", locale)
    : `${t(`guild.${member.guild}`, locale)} · ${t(`guild.rank.${member.guildRank}`, locale)}`;
}

/** Living kin with their seats, the heirloom shelf and the memorial roll. */
export function TapestryTree() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me) return null;
  const yards = view.workshops.filter((w) => w.ownerDynastyId === me.id);
  const mentors = fosterHouses(view, me);
  const nameOf = (id: string) =>
    me.members.find((x) => x.id === id)?.name ?? me.ancestors.find((x) => x.id === id)?.name ?? "—";
  const send = (command: Parameters<typeof store.dispatchCommand>[0]) => {
    if (store.dispatchCommand(command)) playFoley("parchment");
  };

  return (
    <>
      <Rubric>{t("book.tapestry", locale)}</Rubric>
      <div class="gm-lineage">
        {me.members.map((member) => {
          const fosterable =
            member.ageYears >= FOSTER_MIN_AGE &&
            member.ageYears <= FOSTER_MAX_AGE &&
            (member.guild === null || member.guildRank === 0);
          return (
            <article key={member.id} class="gm-member" data-member={member.id}>
              <div class="gm-row">
                <MemberPortrait
                  memberId={member.id}
                  name={member.name}
                  sex={member.sex}
                  ageYears={member.ageYears}
                  heraldry={me.heraldry}
                  isHead={member.isHead}
                  conditions={member.conditions}
                  regalia={deriveMemberRegalia(view, me.id, member.isHead)}
                  size={52}
                />
                <div>
                  <strong class="gm-title">
                    {member.isHead && <span aria-hidden="true">♔ </span>}
                    {member.name}
                  </strong>
                  <div class="gm-aux">
                    {t("book.age", locale, { age: member.ageYears })}
                    {member.isHead && ` · ${t("book.head", locale)}`}
                  </div>
                </div>
              </div>
              <div class="gm-aux">{guildLine(member, locale)}</div>
              {member.spouseMemberId !== undefined && (
                <div class="gm-aux">{t("book.spouse", locale, { name: nameOf(member.spouseMemberId) })}</div>
              )}
              {member.parentIds && member.parentIds.length > 0 && (
                <div class="gm-aux">{t("book.parents", locale, { names: member.parentIds.map(nameOf).join(", ") })}</div>
              )}
              <ul class="gm-traits">
                {member.traits.map((trait) => (
                  <li key={trait}>{t(`trait.${trait}`, locale)}</li>
                ))}
              </ul>
              <label>
                <span class="gm-aux">{t("book.seat", locale)}</span>
                <select
                  value={member.role}
                  onChange={(e) => send({ type: "setMemberRole", memberId: member.id, role: e.currentTarget.value as FamilyRole })}
                >
                  {FAMILY_ROLES.map((role) => (
                    <option key={role} value={role} selected={member.role === role}>
                      {roleTitle(role, member.sex, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span class="gm-aux">{t("book.assignment", locale)}</span>
                <select
                  value={member.assignedWorkshopId ?? ""}
                  onChange={(e) => send({ type: "assignMember", memberId: member.id, workshopId: e.currentTarget.value || null })}
                >
                  <option value="" selected={member.assignedWorkshopId === undefined}>
                    {t("book.unassigned", locale)}
                  </option>
                  {yards.map((yard) => (
                    <option key={yard.id} value={yard.id} selected={member.assignedWorkshopId === yard.id}>
                      {resolveMsg(yard.name, locale)}
                    </option>
                  ))}
                </select>
              </label>
              {!member.isHead && member.ageYears >= GUILD_ADULT_AGE && (
                <CodexButton onClick={() => send({ type: "electHouseHead", memberId: member.id })}>
                  {t("book.elect_head", locale)}
                </CodexButton>
              )}
              {fosterable &&
                mentors.map((d) => (
                  <CodexButton
                    key={d.id}
                    variant="ghost"
                    disabled={me.gold < FOSTER_APPRENTICE_COST_GOLD}
                    onClick={() => send({ type: "fosterApprentice", memberId: member.id, mentorDynastyId: d.id })}
                  >
                    {t("book.foster", locale, { house: houseTitle(d.houseName, locale), cost: FOSTER_APPRENTICE_COST_GOLD })}
                  </CodexButton>
                ))}
            </article>
          );
        })}
      </div>

      <Rubric>{t("book.heirlooms", locale)}</Rubric>
      {me.heirlooms.length === 0 ? (
        <p class="gm-note">{t("book.no_heirlooms", locale)}</p>
      ) : (
        <ul class="gm-traditions">
          {me.heirlooms.map((id) => (
            <li key={id} data-heirloom={id}>
              <strong>{resolveMsg(HEIRLOOM_DEFS[id].name, locale)}</strong>
              <div class="gm-note">{resolveMsg(HEIRLOOM_DEFS[id].desc, locale)}</div>
            </li>
          ))}
        </ul>
      )}

      <Rubric>{t("book.ancestors", locale)}</Rubric>
      {me.ancestors.length === 0 ? (
        <p class="gm-note">{t("book.no_ancestors", locale)}</p>
      ) : (
        <ul class="gm-sales">
          {me.ancestors.map((a) => (
            <li key={a.id} class="gm-num" data-ancestor={a.id}>
              <div class="gm-row">
                <MemberPortrait
                  memberId={a.id}
                  name={a.name}
                  sex={a.sex}
                  ageYears={a.ageAtDeath}
                  heraldry={me.heraldry}
                  isHead={a.wasHead}
                  memorial
                  size={36}
                />
                <div>
                  {a.wasHead && <span aria-hidden="true">♔ </span>}
                  {t("book.ancestor_line", locale, { name: a.name, year: a.diedAtYear, age: a.ageAtDeath })}
                  <span class="gm-aux"> · {guildLine(a, locale)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
