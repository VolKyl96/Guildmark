import { useState } from "preact/hooks";
import {
  getSlotOptionById,
  getSlotOptionsFor,
  resolveMsg,
  t,
  type Locale,
  type SlotIndex,
  type Workshop,
  type YardSlotOption,
} from "@guildmark/core";
import { CodexButton } from "../../kit/Buttons";

const SLOTS: readonly SlotIndex[] = [0, 1, 2];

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

export interface SlotCourtyardProps {
  readonly shop: Workshop;
  readonly locale: Locale;
  readonly gold: number;
  readonly editable: boolean;
  readonly onEquip: (slotIndex: SlotIndex, optionId: string) => void;
}

/** The courtyard seen from above: three fitting plots and what each can hold. */
export function SlotCourtyard({ shop, locale, gold, editable, onEquip }: SlotCourtyardProps) {
  const [active, setActive] = useState<SlotIndex>(0);
  return (
    <div class="gm-courtyard">
      <div class="gm-slot-diagram">
        {SLOTS.map((index) => {
          const installedId = shop.slots[index];
          const installed = installedId === null ? null : getSlotOptionById(installedId);
          return (
            <button
              key={index}
              type="button"
              class={`gm-slot${installed ? " gm-slot-filled" : ""}`}
              data-slot={index}
              aria-pressed={active === index}
              onClick={() => setActive(index)}
            >
              <span class="gm-aux">{t("inspector.slot", locale, { n: index + 1 })}</span>
              <span>{installed ? resolveMsg(installed.name, locale) : t("inspector.slot_empty", locale)}</span>
            </button>
          );
        })}
      </div>
      <ul class="gm-slot-options">
        {getSlotOptionsFor(shop.kind, active).map((option) => {
          const installed = shop.slots[active] === option.id;
          return (
            <li key={option.id}>
              <div>
                <strong>{resolveMsg(option.name, locale)}</strong>
                <div class="gm-note">{resolveMsg(option.desc, locale)}</div>
                <div class="gm-aux gm-num">{bonuses(option, locale)}</div>
              </div>
              <CodexButton
                variant="primary"
                disabled={!editable || installed || gold < option.installCostGold}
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
