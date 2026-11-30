import { hasCategory, MAX_HEALTH, t, type ActivityKind, type Workshop } from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { activeKinsman, PLOT_ACTIVITIES } from "../../play";
import { useSelector, useStore } from "../../store/store";
import { ActivityList } from "../ActivityList";

/** What the commanded kinsman can do in this yard: wage work and cures at rivals, outskirts deeds anywhere. */
export function VisitorDeeds({ shop, mine }: { readonly shop: Workshop; readonly mine: boolean }) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const selected = useSelector((s) => s.selectedMemberId);
  const who = activeKinsman(view, selected);
  const here = Object.hasOwn(PLOT_ACTIVITIES, shop.plotId) ? PLOT_ACTIVITIES[shop.plotId] : [];
  const clinic = !mine && shop.kind === "apothecary";
  const kinds: ActivityKind[] = [
    ...(mine ? [] : (["hired_shift"] as const)),
    ...(clinic ? (["visit_physician"] as const) : []),
    // The physician is offered through `clinic` for whichever apothecary is open.
    ...here.filter((k) => k !== "visit_physician"),
  ];
  if (!who || kinds.length === 0) return null;
  const ailing = who.member.health < MAX_HEALTH || hasCategory(who.member, ["illness", "injury", "fatigue"]);

  return (
    <>
      <Rubric>{t("inspector.visitor", locale)}</Rubric>
      <ActivityList plotId={shop.plotId} kinds={kinds} workshopId={shop.id} />
      {clinic && (
        <CodexButton
          data-heal
          disabled={!ailing || shop.finishedStock < 1}
          onClick={() => {
            const command = { type: "healMember", memberId: who.member.id, workshopId: shop.id } as const;
            if (store.dispatchCommand(command)) playFoley("coin");
          }}
        >
          {t("health.heal", locale)}
        </CodexButton>
      )}
    </>
  );
}
