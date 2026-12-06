import { CIVIC_RANK_DEFS, HERO_TASK_DEFINITIONS, isFreeHouse, resolveMsg, t, YARD_DEED_KINDS, type YardDeedKind } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, Meter, Rubric } from "../kit/Buttons";
import { deriveMemberRegalia, MemberPortrait } from "../kit/MemberPortrait";
import { activeKinsman, canPay, humanSeatsOf } from "../play";
import { useSelector, useStore } from "../store/store";

/** The commanded kinsman: their body, standing, current deed and the yard deeds they can take on. */
export function HeroCard({ onCenter }: { readonly onCenter?: () => void }) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const selectedShop = useSelector((s) => s.selectedWorkshopId);
  const selectedMember = useSelector((s) => s.selectedMemberId);
  const who = activeKinsman(view, selectedMember);
  if (!who) return null;
  const { me, member, pawn, solo } = who;

  const task = pawn.activeTask;
  const seats = humanSeatsOf(view, me.id);
  const own = view.workshops.filter((w) => w.ownerDynastyId === me.id);
  // Yard deeds act on the open yard when it is ours, otherwise on our first.
  const yard = own.find((w) => w.id === selectedShop) ?? own[0];

  const canStart = (kind: YardDeedKind) => {
    const def = HERO_TASK_DEFINITIONS[kind];
    if (task || member.energy < def.energyCost || !canPay(view, me, member.id, def.escrowGold)) return false;
    return !def.needsOwnWorkshop || (yard !== undefined && yard.rawStock >= def.escrowRaw);
  };

  const start = (kind: YardDeedKind) => {
    const started = store.dispatchCommand({
      type: "startHeroTask",
      kind,
      memberId: member.id,
      ...(HERO_TASK_DEFINITIONS[kind].needsOwnWorkshop ? { targetWorkshopId: yard?.id } : {}),
    });
    if (started) playFoley("coin");
  };

  return (
    <section class="gm-card gm-hero">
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
          size={56}
        />
        <div>
          <div class="gm-aux">
            {member.isHead ? t("hud.hero.title", locale) : t(`role.${member.role}`, locale)}
            {seats.length > 1 &&
              ` · ${t("hud.seat", locale, {
                seat: seats.findIndex((s) => s.seatId === view.viewerSeatId) + 1,
                total: seats.length,
              })}`}
          </div>
          <strong class="gm-title">{member.name}</strong>
        </div>
      </div>
      {solo && me.pawns.length > 1 && (
        <div class="gm-segment" role="group" aria-label={t("hud.kinsman", locale)}>
          {me.pawns.map((p) => (
            <CodexButton
              key={p.memberId}
              variant="ghost"
              aria-pressed={p.memberId === member.id}
              onClick={() => store.selectMember(p.memberId)}
            >
              {me.members.find((x) => x.id === p.memberId)?.name}
            </CodexButton>
          ))}
        </div>
      )}
      <Meter label={t("health.health", locale)} value={member.health} max={100} />
      <Meter label={t("health.energy", locale)} value={member.energy} max={member.maxEnergy} />
      <ul class="gm-traits gm-conditions">
        {member.conditions.map((c) => (
          <li key={c.id} data-condition={c.id}>
            {t(`condition.${c.id}`, locale)}
          </li>
        ))}
      </ul>
      {isFreeHouse(view, me.id) ? (
        <div data-standing="civic">
          <strong>{resolveMsg(CIVIC_RANK_DEFS[me.civicRank].name, locale)}</strong>
          <div class="gm-aux gm-num">{t("hud.service", locale, { points: me.servicePoints })}</div>
        </div>
      ) : (
        <div data-standing="guild">
          <strong>
            {member.guild
              ? `${t(`guild.${member.guild}`, locale)} · ${t(`guild.rank.${member.guildRank}`, locale)}`
              : t("guild.none", locale)}
          </strong>
          <div class="gm-aux gm-num">{t("hud.tradexp", locale, { xp: member.tradeXp })}</div>
        </div>
      )}

      <div>{t(task ? "hud.hero.task" : pawn.travel ? "hud.hero.walking" : "hud.hero.idle", locale)}</div>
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
              if (store.dispatchCommand({ type: "cancelHeroTask", memberId: member.id })) playFoley("parchment");
            }}
          >
            {t("hud.hero.cancel", locale)}
          </CodexButton>
        </div>
      ) : (
        <div class="gm-deeds">
          <Rubric>{yard ? t("deed.target", locale, { name: resolveMsg(yard.name, locale) }) : t("hud.hero.idle", locale)}</Rubric>
          {/* World activities need a place; their buttons live in the plot windows. */}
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
      <CodexButton onClick={() => store.selectPlot(me.manorPlotId)}>{t("hud.home", locale)}</CodexButton>
      <CodexButton variant="ghost" onClick={onCenter}>
        ⌖ {t("hud.hero.center", locale)}
      </CodexButton>
    </section>
  );
}
