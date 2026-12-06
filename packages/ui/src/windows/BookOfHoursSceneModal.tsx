import { useState } from "preact/hooks";
import {
  BOOK_SCENE_KINDS,
  SCENE_MOVES,
  SYNERGY_POINTS,
  t,
  vendettaBetween,
  type BookSceneKind,
  type SceneSide,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { Choice } from "../kit/Choice";
import { activeKinsman } from "../play";
import { houseNameOf, viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

/** Illuminated PvP & Co-op (`1v1`, `2v2`, `3v3`) Book of Hours tactical scene modal. */
export function BookOfHoursSceneModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const selectedMemberId = useSelector((s) => s.selectedMemberId);
  const [kind, setKind] = useState<BookSceneKind>("tavern_dice");
  const [teamSize, setTeamSize] = useState<"1" | "2" | "3">("1");
  const [stake, setStake] = useState(15);
  const [opponentId, setOpponentId] = useState("");

  const me = viewerOf(view);
  const who = activeKinsman(view, selectedMemberId);
  if (!me || !who) return null;

  const s = view.activeScene;
  const open = !!s && s.phase !== "resolved";
  const rivals = view.dynasties.filter((d) => d.id !== me.id);
  const feud = opponentId && kind === "honor_duel" ? vendettaBetween(view, me.id, opponentId) : null;

  const memberLabel = (dynastyId: string, memberId: string) => {
    const d = view.dynasties.find((x) => x.id === dynastyId);
    const mem = d?.members.find((x) => x.id === memberId);
    return `${mem?.name ?? memberId} (${houseNameOf(view, dynastyId, locale)})`;
  };

  return (
    <section class="gm-window gm-card gm-modal" data-window="scenes">
      <header class="gm-window-head">
        <div>
          <Rubric>{t("scene.title", locale)}</Rubric>
          <h2 class="gm-title">{s ? t(`scene.kind.${s.kind}`, locale) : t("scene.title", locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      {s && (
        <div class="gm-stack" data-scene-phase={s.phase}>
          <div class="gm-row">
            <span class="gm-aux">{t("scene.format", locale, { size: s.teamSize })}</span>
            <span class="gm-num">{t("scene.pot", locale, { gold: s.stakeEscrowGold })}</span>
            {s.phase === "playing" && (
              <span class="gm-num">{t("scene.round", locale, { round: s.round, max: s.maxRounds })}</span>
            )}
            <strong class="gm-title gm-num">{t("scene.score", locale, { a: s.scoreA, b: s.scoreB })}</strong>
          </div>

          {s.teamSize >= 2 && (
            <div class="gm-aux">{t("scene.synergy", locale, { points: SYNERGY_POINTS[s.teamSize] })}</div>
          )}

          <div class="gm-grid-cards">
            {(["A", "B"] as const).map((side: SceneSide) => {
              const seats = s.participants.filter((p) => p.side === side);
              const canJoin =
                s.phase === "lobby" &&
                seats.length < s.teamSize &&
                !s.participants.some((p) => p.seatKey === `${me.id}:${who.member.id}`);
              return (
                <article key={side} class="gm-member" data-scene-side={side}>
                  <h3 class="gm-title">{t(`scene.side.${side}`, locale)}</h3>
                  {seats.map((p) => {
                    const locked = s.committedSeatKeys.includes(p.seatKey);
                    const ownMove = Object.hasOwn(s.ownCommittedMoves, p.seatKey)
                      ? s.ownCommittedMoves[p.seatKey]
                      : null;
                    const prevMove = Object.hasOwn(s.lastRoundMoves, p.seatKey)
                      ? s.lastRoundMoves[p.seatKey]
                      : null;
                    return (
                      <div key={p.seatKey} class="gm-stack">
                        <strong>{memberLabel(p.dynastyId, p.memberId)}</strong>
                        {s.phase === "playing" && (
                          <div class="gm-aux">
                            {ownMove
                              ? `${t("scene.committed", locale)}: ${t(`scene.move.${ownMove}`, locale)}`
                              : locked
                                ? `✓ ${t("scene.committed", locale)}`
                                : t("scene.waiting", locale)}
                          </div>
                        )}
                        {prevMove && (
                          <div class="gm-aux">
                            {t("scene.last_round", locale)}: {t(`scene.move.${prevMove}`, locale)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {canJoin && (
                    <CodexButton
                      onClick={() => {
                        if (
                          store.dispatchCommand({
                            type: "joinBookScene",
                            sceneId: s.id,
                            side,
                            memberId: who.member.id,
                          })
                        ) {
                          playFoley("parchment");
                        }
                      }}
                    >
                      {t("scene.join", locale)}
                    </CodexButton>
                  )}
                </article>
              );
            })}
          </div>

          {s.phase === "lobby" && s.participants[0]?.dynastyId === me.id && (
            <div class="gm-row">
              <CodexButton
                onClick={() => {
                  if (store.dispatchCommand({ type: "cancelBookScene", sceneId: s.id })) playFoley("parchment");
                }}
              >
                {t("scene.cancel", locale)}
              </CodexButton>
            </div>
          )}

          {s.phase === "playing" &&
            s.participants
              .filter((p) => p.dynastyId === me.id && !p.isBot && !Object.hasOwn(s.ownCommittedMoves, p.seatKey))
              .map((p) => (
                <div key={p.seatKey} class="gm-row">
                  <span>{memberLabel(p.dynastyId, p.memberId)}:</span>
                  {SCENE_MOVES.map((move) => (
                    <CodexButton
                      key={move}
                      variant="primary"
                      onClick={() => {
                        if (
                          store.dispatchCommand({
                            type: "chooseSceneMove",
                            sceneId: s.id,
                            move,
                            memberId: p.memberId,
                          })
                        ) {
                          playFoley(s.kind === "tavern_dice" ? "dice" : "seal");
                        }
                      }}
                    >
                      {t(`scene.move.${move}`, locale)}
                    </CodexButton>
                  ))}
                </div>
              ))}

          {s.phase === "resolved" && (
            <div class="gm-alert-banner">
              {s.winnerSide === "draw" || s.winnerSide === null
                ? t("scene.draw", locale)
                : t("scene.won", locale, { side: t(`scene.side.${s.winnerSide}`, locale) })}
            </div>
          )}
        </div>
      )}

      {!open && (
        <div class="gm-stack">
          <div class="gm-row">
            <Choice
              label={t("scene.title", locale)}
              value={kind}
              options={BOOK_SCENE_KINDS.map((k) => [k, t(`scene.kind.${k}`, locale)] as const)}
              onChange={setKind}
            />
            <Choice
              label={t("scene.team_size", locale)}
              value={teamSize}
              options={[
                ["1", t("scene.format", locale, { size: 1 })],
                ["2", t("scene.format", locale, { size: 2 })],
                ["3", t("scene.format", locale, { size: 3 })],
              ]}
              onChange={setTeamSize}
            />
            <Choice
              label={t("scene.opponent", locale)}
              value={opponentId}
              options={[
                ["", t("scene.any_bot", locale)],
                ...rivals.map((d) => [d.id, houseNameOf(view, d.id, locale)] as const),
              ]}
              onChange={setOpponentId}
            />
            <label class="gm-choice">
              <span class="gm-aux">{t("scene.stake", locale, { gold: stake })}</span>
              <input type="range" min={0} max={100} step={5} value={stake} onInput={(e) => setStake(Number(e.currentTarget.value))} />
              <strong class="gm-num">{stake}</strong>
            </label>
          </div>
          {feud && <div class="gm-aux">{t("scene.vendettaStake", locale)}</div>}
          <div class="gm-row">
            <CodexButton
              variant="primary"
              onClick={() => {
                const size = Number(teamSize) as 1 | 2 | 3;
                const cmd = {
                  type: "openBookScene",
                  kind,
                  teamSize: size,
                  stakeGold: stake,
                  memberId: who.member.id,
                  ...(opponentId ? { opponentDynastyId: opponentId } : {}),
                } as const;
                if (store.dispatchCommand(cmd)) playFoley(kind === "tavern_dice" ? "dice" : "seal");
              }}
            >
              {t("scene.open", locale)}
            </CodexButton>
          </div>
        </div>
      )}
    </section>
  );
}
