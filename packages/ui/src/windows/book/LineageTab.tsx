import { FAMILY_ROLES, resolveMsg, t, TRADITION_DEFINITIONS, type FamilyRole } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { Rubric } from "../../kit/Buttons";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";
import { roleTitle } from "../roles";

export function LineageTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me) return null;
  const yards = view.workshops.filter((w) => w.ownerDynastyId === me.id);

  return (
    <>
      <div class="gm-lineage">
        {me.members.map((member) => (
          <article key={member.id} class="gm-member">
            <strong class="gm-title">{member.name}</strong>
            <div class="gm-aux">
              {t("book.age", locale, { age: member.ageYears })}
              {member.isHead && ` · ${t("book.head", locale)}`}
            </div>
            <ul class="gm-traits">
              {member.traits.map((trait) => (
                <li key={trait}>{t(`trait.${trait}`, locale)}</li>
              ))}
            </ul>
            <label>
              <span class="gm-aux">{t("book.seat", locale)}</span>
              <select
                value={member.role}
                onChange={(event) => {
                  const role = event.currentTarget.value as FamilyRole;
                  if (store.dispatchCommand({ type: "setMemberRole", memberId: member.id, role })) playFoley("parchment");
                }}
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
                onChange={(event) => {
                  const workshopId = event.currentTarget.value || null;
                  if (store.dispatchCommand({ type: "assignMember", memberId: member.id, workshopId })) {
                    playFoley("parchment");
                  }
                }}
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
          </article>
        ))}
      </div>
      <Rubric>{t("book.traditions", locale)}</Rubric>
      <ul class="gm-traditions">
        {me.traditions.map((id) => (
          <li key={id}>
            <strong>{resolveMsg(TRADITION_DEFINITIONS[id].name, locale)}</strong>
            <div class="gm-note">{resolveMsg(TRADITION_DEFINITIONS[id].desc, locale)}</div>
          </li>
        ))}
      </ul>
    </>
  );
}
