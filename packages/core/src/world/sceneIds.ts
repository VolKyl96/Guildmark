/**
 * Book of Hours scene ids and record shapes (Sprint 04 §5). Free of runtime imports so protocol schemas
 * and world types can read them without import cycles.
 */
export const BOOK_SCENE_KINDS = ["tavern_dice", "tafl_board", "public_disputation", "archery_tourney", "honor_duel"] as const;
export type BookSceneKind = (typeof BOOK_SCENE_KINDS)[number];
export const SCENE_MOVES = ["press", "feint", "ward"] as const;
export type SceneMoveId = (typeof SCENE_MOVES)[number];
export type SceneSide = "A" | "B";

export interface SceneParticipant {
  /** `${dynastyId}:${memberId}` */
  readonly seatKey: string;
  readonly dynastyId: string;
  readonly memberId: string;
  readonly side: SceneSide;
  readonly stakePaidGold: number;
  readonly isBot: boolean;
}

export interface BookSceneState {
  readonly id: string;
  readonly kind: BookSceneKind;
  readonly teamSize: 1 | 2 | 3;
  readonly phase: "lobby" | "playing" | "resolved";
  /** 0..100, doubled (min 20) in an `honor_duel` between feuding houses. */
  readonly stakePerMemberGold: number;
  /** Stakes plus the archery cup; summed in `totalWorldGold`. */
  readonly stakeEscrowGold: number;
  readonly round: 1 | 2 | 3;
  readonly maxRounds: 2 | 3;
  readonly scoreA: number;
  readonly scoreB: number;
  readonly participants: readonly SceneParticipant[];
  /** Host-only moves of the current round; `viewFor` shows a rival only that it committed. */
  readonly committedMoves: Readonly<Record<string, SceneMoveId>>;
  readonly lastRoundMoves: Readonly<Record<string, SceneMoveId>>;
  readonly winnerSide: SceneSide | "draw" | null;
  /** Lobby: auto-cancel. Playing: undecided seats get an auto-picked move. */
  readonly expiresAtMinute: number;
}

export const SCENE_MAX_STAKE_GOLD = 100;
