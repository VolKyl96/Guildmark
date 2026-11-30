import { t, type DynastyMember, type Locale } from "@guildmark/core";
import { CodexButton } from "../../kit/Buttons";
import { roleTitle } from "../roles";

export interface YardMastersProps {
  readonly members: readonly DynastyMember[];
  readonly workshopId: string;
  readonly locale: Locale;
  readonly onAssign: (memberId: string, workshopId: string | null) => void;
}

export function YardMasters({ members, workshopId, locale, onAssign }: YardMastersProps) {
  return (
    <ul class="gm-masters">
      {members.map((member) => {
        const here = member.assignedWorkshopId === workshopId;
        return (
          <li key={member.id}>
            <div>
              <strong>{member.name}</strong>
              <div class="gm-aux">
                {roleTitle(member.role, member.sex, locale)} ·{" "}
                {member.traits.map((trait) => t(`trait.${trait}`, locale)).join(", ")}
              </div>
            </div>
            <CodexButton aria-pressed={here} onClick={() => onAssign(member.id, here ? null : workshopId)}>
              {t(here ? "inspector.release" : "inspector.assign", locale)}
            </CodexButton>
          </li>
        );
      })}
    </ul>
  );
}
