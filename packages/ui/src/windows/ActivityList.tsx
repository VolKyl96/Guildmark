import { useState } from "preact/hooks";
import { GUILD_IDS, plotDoorway, t, type ActivityKind, type GuildId } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { Choice } from "../kit/Choice";
import { CodexButton } from "../kit/Buttons";
import { activeKinsman, deedStatus } from "../play";
import { useSelector, useStore } from "../store/store";

export interface ActivityListProps {
  readonly plotId: string;
  readonly kinds: readonly ActivityKind[];
  /** Yard that `hired_shift` and `visit_physician` act on. */
  readonly workshopId?: string;
}

/** Personal deeds of the commanded kinsman at one plot, each with the reason it cannot start. */
export function ActivityList({ plotId, kinds, workshopId }: ActivityListProps) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const selected = useSelector((s) => s.selectedMemberId);
  const [guild, setGuild] = useState<GuildId>(GUILD_IDS[0]);
  const who = activeKinsman(view, selected);
  if (!who) return null;

  const deeds = kinds.map((kind) => {
    const request = {
      ...(kind === "hired_shift" || kind === "visit_physician" ? { targetWorkshopId: workshopId } : {}),
      ...(kind === "guild_schooling" ? { targetGuild: guild } : {}),
    };
    return { kind, request, status: deedStatus(view, who, kind, request, locale) };
  });

  return (
    <div class="gm-deeds">
      <div class="gm-aux">
        {who.member.name} · {t("health.energy", locale)} {who.member.energy} / {who.member.maxEnergy}
      </div>
      {deeds.some((d) => d.status.away) && (
        <CodexButton
          variant="primary"
          data-walk
          onClick={() => {
            const command = { type: "moveHero", target: plotDoorway(plotId, view.townId), memberId: who.member.id } as const;
            if (store.dispatchCommand(command)) playFoley("parchment");
          }}
        >
          {t("act.walk", locale)}
        </CodexButton>
      )}
      <ul class="gm-list">
        {deeds.map(({ kind, request, status }) => (
          <li key={kind} data-deed={kind}>
            <div>
              <strong>{t(`deed.${kind}`, locale)}</strong>
              {kind === "guild_schooling" && (
                <Choice
                  label={t("act.guild", locale)}
                  value={guild}
                  options={GUILD_IDS.map((id) => [id, t(`guild.${id}`, locale)] as const)}
                  onChange={setGuild}
                />
              )}
              {/* Always present, so a deed turning available never shifts the list. */}
              <div class="gm-aux gm-reason">{status.blocker}</div>
            </div>
            <CodexButton
              disabled={status.blocker !== null}
              onClick={() => {
                const command = { type: "startHeroTask", kind, memberId: who.member.id, ...request } as const;
                if (store.dispatchCommand(command)) playFoley("coin");
              }}
            >
              {t("act.start", locale, { cost: status.costGold })}
            </CodexButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
