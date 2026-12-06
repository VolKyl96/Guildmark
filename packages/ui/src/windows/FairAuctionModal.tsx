import { AUCTION_COOP_TRUST_GOLD, GOOD_DEFS, resolveMsg, t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { humanSeatsOf } from "../play";
import { houseNameOf, viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

/** Live 25-second Fair Blitz Auction panel (`50` game minutes at `1x`). */
export function FairAuctionModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const me = viewerOf(view);
  if (!me) return null;

  const a = view.activeAuction;
  const live = !!a && !a.settled && view.minute < a.endsAtMinute;
  const minutesLeft = a ? Math.max(0, a.endsAtMinute - view.minute) : 0;
  const secondsLeft = Math.ceil(minutesLeft * 0.5);
  const pocket = view.tableSeats.find((s) => s.seatId === view.viewerSeatId)?.pocketGold ?? 0;
  const sharedCoop = humanSeatsOf(view, me.id).length >= 2;
  const isHead = me.members.find((x) => x.id === (view.viewerMemberId ?? me.hero.memberId))?.isHead ?? false;
  const maxChest = sharedCoop && !isHead ? Math.min(me.gold, AUCTION_COOP_TRUST_GOLD) : me.gold;
  const maxBid = pocket + maxChest + (a?.leadingDynastyId === me.id ? a.leadingBidEscrowGold : 0);
  const canCall =
    view.magistrat.offices.burgomaster.holderDynastyId === me.id ||
    view.coalitions.merchants.aldermanDynastyId === me.id;

  const bid = (amount: number) => {
    if (!a) return;
    if (store.dispatchCommand({ type: "placeAuctionBid", auctionId: a.id, bidGold: amount })) {
      playFoley("coin");
    }
  };

  return (
    <section class="gm-window gm-card gm-modal" data-window="auction">
      <header class="gm-window-head">
        <div>
          <Rubric>{t("auction.title", locale)}</Rubric>
          <h2 class="gm-title">
            {a ? t(`auction.lot.${a.lotKind}`, locale) : t("auction.title", locale)}
            {a?.goodId ? ` · ${a.units} × ${resolveMsg(GOOD_DEFS[a.goodId].name, locale)}` : ""}
          </h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      {!a ? (
        <p class="gm-note">{t("auction.none", locale)}</p>
      ) : (
        <div class="gm-stack">
          <div class="gm-row">
            <strong class="gm-num">
              {live
                ? t("auction.time_left", locale, { seconds: secondsLeft, minutes: minutesLeft })
                : t("auction.hammer", locale)}
            </strong>
            <span class="gm-num">
              {a.leadingDynastyId
                ? t("auction.leading", locale, {
                    name: houseNameOf(view, a.leadingDynastyId, locale),
                    gold: a.leadingBidEscrowGold,
                  })
                : t("auction.no_leader", locale)}
            </span>
          </div>

          {live && (
            <>
              <div class="gm-aux gm-num">
                {t("auction.minBid", locale, { gold: a.minNextBidGold })} · {t("hud.gold", locale)}: {me.gold}
                {pocket > 0 ? ` · ${t("hud.pocket", locale)}: ${pocket}` : ""}
              </div>
              {sharedCoop && !isHead && (
                <div class="gm-aux">{t("auction.coopCap", locale, { gold: AUCTION_COOP_TRUST_GOLD })}</div>
              )}
              <div class="gm-row">
                {[0, 10, 25].map((bump) => {
                  const target = a.minNextBidGold + bump;
                  return (
                    <CodexButton
                      key={bump}
                      variant={bump === 0 ? "primary" : "secondary"}
                      disabled={target > maxBid}
                      onClick={() => bid(target)}
                    >
                      {t("auction.bid", locale)} · {target}
                    </CodexButton>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {!live && canCall && (
        <div class="gm-row">
          <CodexButton
            variant="primary"
            onClick={() => {
              if (store.dispatchCommand({ type: "callFairAuction" })) playFoley("gavel");
            }}
          >
            {t("auction.call", locale)}
          </CodexButton>
        </div>
      )}
    </section>
  );
}
