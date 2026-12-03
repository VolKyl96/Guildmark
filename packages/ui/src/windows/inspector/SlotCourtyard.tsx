import { useState } from "preact/hooks";
import {
  getSlotOptionById,
  getSlotOptionsFor,
  getTownGraph,
  MASTER_SLOT_INDEX,
  maxGuildRankForKind,
  resolveMsg,
  t,
  type DynastyView,
  type Locale,
  type SlotIndex,
  type TownId,
  type Workshop,
  type YardSlotOption,
} from "@guildmark/core";
import { CodexButton } from "../../kit/Buttons";

const SLOTS: readonly SlotIndex[] = [0, 1, 2, 3];

function bonuses(option: YardSlotOption, locale: Locale): string {
  const parts: string[] = [];
  if (option.throughputBonus > 0) {
    parts.push(t("inspector.bonus_speed", locale, { value: Math.round(option.throughputBonus * 100) }));
  }
  if (option.guildmarkBonus > 0) parts.push(t("inspector.bonus_quality", locale, { value: option.guildmarkBonus }));
  if (option.inputSaveChance > 0) {
    parts.push(t("inspector.bonus_save", locale, { value: Math.round(option.inputSaveChance * 100) }));
  }
  return parts.join(" · ");
}

/** Every requirement of an option, with whether this yard and house meet it (the host's rules). */
function requirements(option: YardSlotOption, shop: Workshop, owner: DynastyView, locale: Locale, townId: TownId) {
  const out: { readonly text: string; readonly met: boolean }[] = [];
  if (option.requiresWaterwheel) {
    const wheel = getTownGraph(townId).plots.find((p) => p.id === shop.plotId)?.hasWaterwheel === true;
    out.push({ text: t("inspector.waterwheel", locale), met: wheel });
  }
  const mark = option.requiresGuildmarkRank;
  if (mark !== undefined) {
    out.push({ text: t("inspector.needs_mark", locale, { rank: mark }), met: owner.guildmarkRank >= mark });
  }
  const rank = option.requiresGuildRank;
  if (rank !== undefined) {
    out.push({
      text: t("inspector.needs_rank", locale, { rank: t(`guild.rank.${rank}`, locale) }),
      met: (maxGuildRankForKind(owner, shop.kind) ?? -1) >= rank,
    });
  }
  return out;
}

export interface SlotCourtyardProps {
  readonly shop: Workshop;
  readonly locale: Locale;
  readonly owner: DynastyView;
  readonly editable: boolean;
  readonly onEquip: (slotIndex: SlotIndex, optionId: string) => void;
  readonly townId?: TownId;
  /** Gallery and tests open a given slot. */
  readonly initialSlot?: SlotIndex;
}

/** The courtyard seen from above: three fitting plots, the Master Module, and what each can hold. */
export function SlotCourtyard({ shop, locale, owner, editable, onEquip, townId = "kronburg", initialSlot = 0 }: SlotCourtyardProps) {
  const [active, setActive] = useState<SlotIndex>(initialSlot);
  return (
    <div class="gm-courtyard">
      <div class="gm-slot-diagram">
        {SLOTS.map((index) => {
          const installedId = shop.slots[index];
          const installed = installedId === null ? null : getSlotOptionById(installedId);
          const master = index === MASTER_SLOT_INDEX;
          return (
            <button
              key={index}
              type="button"
              class={`gm-slot${installed ? " gm-slot-filled" : ""}${master ? " gm-slot-master" : ""}`}
              data-slot={index}
              aria-pressed={active === index}
              onClick={() => setActive(index)}
            >
              <span class="gm-aux">
                {master ? t("inspector.master_slot", locale) : t("inspector.slot", locale, { n: index + 1 })}
              </span>
              <span>{installed ? resolveMsg(installed.name, locale) : t("inspector.slot_empty", locale)}</span>
            </button>
          );
        })}
      </div>
      <ul class="gm-slot-options">
        {getSlotOptionsFor(shop.kind, active).map((option) => {
          const installed = shop.slots[active] === option.id;
          const needs = requirements(option, shop, owner, locale, townId);
          return (
            <li key={option.id}>
              <div>
                <strong>{resolveMsg(option.name, locale)}</strong>
                <div class="gm-note">{resolveMsg(option.desc, locale)}</div>
                <div class="gm-aux gm-num">{bonuses(option, locale)}</div>
                {needs.map((need) => (
                  <div key={need.text} class={`gm-badge${need.met ? " gm-badge-met" : ""}`}>
                    {need.met ? "✓" : "✕"} {need.text}
                  </div>
                ))}
              </div>
              <CodexButton
                variant="primary"
                disabled={!editable || installed || owner.gold < option.installCostGold || needs.some((n) => !n.met)}
                onClick={() => onEquip(active, option.id)}
              >
                {installed
                  ? t("inspector.installed", locale)
                  : t("inspector.install", locale, { cost: option.installCostGold })}
              </CodexButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
