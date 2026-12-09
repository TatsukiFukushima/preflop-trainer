import { evaluate, type Evaluation } from "../../lib/evaluation";
import { toHandClass } from "../../lib/hand";
import { encodeActions } from "../../lib/handCodec";
import { strategyFor } from "../../lib/range";
import { actionLabel, type Action, type ActionRecord, type HandState, type Position } from "../../lib/table";
import type { BookState } from "./state";

/**
 * 現在のハンドのアクション履歴の1件（手番の人は「??」）。
 * spot = そのアクションの直前までのアクション列（レンジのキーと同じ形式）
 * taken = 選んだアクション（手番の人は null）
 * dice = アクションしたときの乱数（乱数生成モード OFF で選んだ場合や手番の人は null）
 */
export type HistoryItem = {
  position: Position;
  handClass: string;
  action: string;
  spot: string;
  taken: Action | null;
  dice: number | null;
  current: boolean;
};

/** 履歴用の短い表記（ボタンの表記とは別） */
function historyLabel(r: ActionRecord): string {
  switch (r.action) {
    case "fold":
      return "Fold";
    case "call":
      return "Call";
    default:
      return actionLabel(r);
  }
}

/** diceLog は hand.history と同じ並びの、各アクション時の乱数 */
export function actionLines(hand: HandState, diceLog: readonly (number | null)[]): HistoryItem[] {
  const handOf = (pos: Position) => toHandClass(hand.seats.find((s) => s.position === pos)!.cards);
  const spotOf = (i: number) => encodeActions(hand.history.slice(0, i));
  const done = hand.history.map((r, i) => ({
    position: r.position,
    handClass: handOf(r.position),
    action: historyLabel(r),
    spot: spotOf(i),
    taken: r.action,
    dice: diceLog[i] ?? null,
    current: false,
  }));
  if (hand.toAct === null) return done;
  const actor = hand.seats[hand.toAct]!;
  return [
    ...done,
    { position: actor.position, handClass: toHandClass(actor.cards), action: "??", spot: spotOf(hand.history.length), taken: null, dice: null, current: true },
  ];
}

/** 履歴1件の評価。レンジ読み込み前・失敗時・レンジ未登録のスポット・手番の人は none */
export function evaluationOf(book: BookState, item: HistoryItem): Evaluation {
  if (book.status !== "ready") return "none";
  return evaluate(strategyFor(book.book, item.spot, item.handClass), item.taken, item.dice);
}
