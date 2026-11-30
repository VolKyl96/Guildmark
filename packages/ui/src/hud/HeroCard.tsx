import { HERO_TASK_DEFINITIONS, resolveMsg, t, type HeroTaskKind, YARD_DEED_KINDS } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, Meter, Rubric } from "../kit/Buttons";
import { viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

/** The House Head: what they are doing and the deeds they can take on. */
export function HeroCard({ onCenter }: { readonly onCenter?: () => void }) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const selectedId = useSelector((s) => s.selectedWorkshopId);
  const me = viewerOf(view);
  const head = me?.members.find((mem) => mem.id === me.hero.memberId);
  if (!me || !head) return null;

  const task = me.hero.activeTask;
  const own = view.workshops.filter((w) => w.ownerDynastyId === me.id);
  // Yard deeds act on the open yard when it is ours, otherwise on our first.
  const yard = own.find((w) => w.id === selectedId) ?? own[0];

  const canStart = (kind: HeroTaskKind) => {
    const def = HERO_TASK_DEFINITIONS[kind];
    if (task || me.gold < def.escrowGold) return false;
    return !def.needsOwnWorkshop || (yard !== undefined && yard.rawStock >= def.escrowRaw);
  };

  const start = (kind: HeroTaskKind) => {
    const started = store.dispatchCommand({
      type: "startHeroTask",
      kind,
      ...(HERO_TASK_DEFINITIONS[kind].needsOwnWorkshop ? { targetWorkshopId: yard?.id } : {}),
    });
    if (started) playFoley("coin");
  };

  return (
    <section class="gm-card gm-hero">
      <div class="gm-aux">{t("hud.hero.title", locale)}</div>
      <strong class="gm-title">{head.name}</strong>
      <div>{t(task ? "hud.hero.task" : me.hero.travel ? "hud.hero.walking" : "hud.hero.idle", locale)}</div>
      {task ? (
        <div class="gm-task">
          <Meter
            label={t(`deed.${task.kind}`, locale)}
            value={view.minute - task.startMinute}
            max={task.durationMinutes}
            note={t("hud.hero.remaining", locale, { minutes: Math.max(0, task.endMinute - view.minute) })}
          />
          <div class="gm-num">{t("hud.hero.escrow", locale, { gold: task.escrowGold, raw: task.escrowRaw })}</div>
          <CodexButton
            onClick={() => {
              if (store.dispatchCommand({ type: "cancelHeroTask" })) playFoley("parchment");
            }}
          >
            {t("hud.hero.cancel", locale)}
          </CodexButton>
        </div>
      ) : (
        <div class="gm-deeds">
          <Rubric>{yard ? t("deed.target", locale, { name: resolveMsg(yard.name, locale) }) : t("hud.hero.idle", locale)}</Rubric>
          {/* World activities need a place and a target; this card offers only the yard deeds. */}
          {YARD_DEED_KINDS.map((kind) => (
            <CodexButton key={kind} class="gm-deed" disabled={!canStart(kind)} onClick={() => start(kind)}>
              <span>{t(`deed.${kind}`, locale)}</span>
              <span class="gm-aux gm-num">
                {t("deed.cost", locale, {
                  gold: HERO_TASK_DEFINITIONS[kind].escrowGold,
                  minutes: HERO_TASK_DEFINITIONS[kind].durationMinutes,
                })}
              </span>
            </CodexButton>
          ))}
        </div>
      )}
      <CodexButton variant="ghost" onClick={onCenter}>
        ⌖ {t("hud.hero.center", locale)}
      </CodexButton>
    </section>
  );
}
