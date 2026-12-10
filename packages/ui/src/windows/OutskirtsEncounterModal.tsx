import { OUTSKIRTS_ENCOUNTER_DEFS, resolveMsg, t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

export interface OutskirtsEncounterModalProps {
  readonly onDismiss?: () => void;
}

/** Illuminated Outskirts Encounter choice modal for the viewer's own house. */
export function OutskirtsEncounterModal({ onDismiss }: OutskirtsEncounterModalProps = {}) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  const enc = me?.ownEncounter ?? null;
  if (!me || !enc || view.minute >= enc.expiresAtMinute) return null;

  const def = OUTSKIRTS_ENCOUNTER_DEFS[enc.encounterId];
  if (!def) return null;
  const member = me.members.find((m) => m.id === enc.memberId);
  const remaining = Math.max(1, enc.expiresAtMinute - view.minute);
  const close = () => {
    onDismiss?.();
    store.closeOverlays();
  };

  return (
    <section class="gm-window gm-card gm-modal" data-window="outskirts-encounter" data-encounter={enc.encounterId}>
      <header class="gm-window-head">
        <div>
          <Rubric>{t("encounter.rubric", locale)}</Rubric>
          <h2 class="gm-title">{resolveMsg(def.title, locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={close} />
      </header>

      <div class="gm-stack">
        <p class="gm-note">{resolveMsg(def.story, locale)}</p>
        <div class="gm-row">
          <span class="gm-aux">{t("encounter.member", locale, { name: member?.name ?? enc.memberId })}</span>
          <span class="gm-aux gm-num">{t("encounter.expires", locale, { minutes: remaining })}</span>
        </div>

        <div class="gm-stack">
          {def.choices.map((c) => (
            <article key={c.id} class="gm-member" data-encounter-choice={c.id}>
              <div class="gm-row">
                <div>
                  <strong class="gm-title">{resolveMsg(c.label, locale)}</strong>
                  <div class="gm-aux">{resolveMsg(c.hint, locale)}</div>
                </div>
                <CodexButton
                  variant={c.id === "careful" ? "primary" : "ghost"}
                  onClick={() => {
                    if (store.dispatchCommand({ type: "chooseOutskirtsEncounter", encounterId: enc.id, choice: c.id })) {
                      playFoley("seal");
                      close();
                    }
                  }}
                >
                  {resolveMsg(c.label, locale)}
                </CodexButton>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
