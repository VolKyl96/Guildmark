import { ORIGIN_DEFS, ORIGIN_IDS, resolveMsg, t, WORKSHOP_GUILD, type Locale, type OriginId, type WorkshopKind } from "@guildmark/core";
import { CodexButton } from "../kit/Buttons";

export interface OriginPickerProps {
  readonly origin: OriginId;
  readonly locale: Locale;
  readonly onChange: (origin: OriginId) => void;
}

/** House Origin: its guild charter (or civic path) and starting package. */
export function OriginPicker({ origin, locale, onChange }: OriginPickerProps) {
  const def = ORIGIN_DEFS[origin];
  const kinds = (Object.keys(WORKSHOP_GUILD) as WorkshopKind[]).filter((k) => WORKSHOP_GUILD[k] === def.guild);
  return (
    <div class="gm-origin">
      <span class="gm-aux">{t("lobby.origin", locale)}</span>
      <div class="gm-segment gm-wrap" role="group" aria-label={t("lobby.origin", locale)}>
        {ORIGIN_IDS.map((id) => (
          <CodexButton key={id} variant="ghost" data-origin={id} aria-pressed={origin === id} onClick={() => onChange(id)}>
            {t(`origin.${id}`, locale)}
          </CodexButton>
        ))}
      </div>
      {/* Fixed minimum height: switching origins never moves the form below. */}
      <div class="gm-origin-card">
        <p class="gm-note">{resolveMsg(def.desc, locale)}</p>
        <p>
          {def.guild
            ? t("lobby.origin_charter", locale, {
                guild: t(`guild.${def.guild}`, locale),
                kinds: kinds.map((k) => t(`workshop.${k}`, locale)).join(", "),
              })
            : t("lobby.origin_civic", locale)}
        </p>
        <p class="gm-aux gm-num">
          {t("lobby.origin_package", locale, {
            gold: def.startingGold,
            renown: def.startingRenown,
            yards: def.startingWorkshopCount,
            service: def.startingServicePoints,
          })}
        </p>
      </div>
    </div>
  );
}
