import { createDeck } from "./cards";
import type { Evaluation } from "./evaluation";
import { toHandClass } from "./hand";
import { applyAction, initHand, type Action, type ActionRecord, type HandState } from "./table";

/** ベットサイズ等のルールを変えたら上げる（古い履歴を正しく再現するため） */
export const LOG_VERSION = 1;

/** 1ハンド分の圧縮した履歴 */
export type HandLog = {
  /** UTG から BB まで、1人3文字のハンド（ペアも "o" を付ける）。例: "AKoQQo72o99o87s33o" */
  readonly c: string;
  /** アクション列。例: "fffrfc" */
  readonly a: string;
  /**
   * 各アクションの評価（a と同じ順番・同じ長さ）。0: 大正解 / 1: 正解 / 2: ミス / 9: 判定不可。例: "000192"
   * 評価を保存する前の履歴には無い
   */
  readonly e?: string;
  readonly v: number;
};

const ACTION_CHAR: Record<Action, string> = { raise: "r", call: "c", check: "x", fold: "f" };
const EVALUATION_CHAR: Record<Evaluation, string> = { best: "0", good: "1", miss: "2", none: "9" };

/** evaluations はアクション（hand.history）と同じ順番の評価 */
export function encodeHand(hand: HandState, evaluations: readonly Evaluation[]): HandLog {
  if (evaluations.length !== hand.history.length) {
    throw new Error(`評価の数（${evaluations.length}）がアクションの数（${hand.history.length}）と一致しません`);
  }
  const c = hand.seats.map((s) => toHandClass(s.cards).padEnd(3, "o")).join("");
  return { c, a: encodeActions(hand.history), e: evaluations.map((ev) => EVALUATION_CHAR[ev]).join(""), v: LOG_VERSION };
}

/** アクションの履歴を "fffrfc" の形にする */
export function encodeActions(history: readonly Pick<ActionRecord, "action">[]): string {
  return history.map((r) => ACTION_CHAR[r.action]).join("");
}

const CHAR_ACTION: Record<string, Action> = { r: "raise", c: "call", x: "check", f: "fold" };

/** 再現用の初期状態。手番の追跡にカードは使わないため、シャッフルせずに1回だけ作って使い回す */
const REPLAY_START: HandState = initHand(createDeck());

/** アクション列を最初から再生した後の状態（カードはダミー）。不正な列なら例外 */
export function replayActions(a: string): HandState {
  return [...a].reduce((hand, ch) => {
    const action = CHAR_ACTION[ch];
    if (action === undefined) throw new Error(`アクション列に不正な文字があります: "${ch}"（${a}）`);
    // ブラインドチョップの有無はアクション列の長さで決まるため、再生時は常に OFF でよい
    return applyAction(hand, action, { blindChop: false });
  }, REPLAY_START);
}

/** アクション列を再生し、誰が何をしたかの履歴に戻す（レイズ額もルールから再計算される） */
export function decodeActions(a: string): readonly ActionRecord[] {
  return replayActions(a).history;
}

const CHAR_EVALUATION: Record<string, Evaluation> = { "0": "best", "1": "good", "2": "miss", "9": "none" };

/** e を評価の並びに戻す。不正な文字なら例外 */
export function decodeEvaluations(e: string): Evaluation[] {
  return [...e].map((ch) => {
    const ev = CHAR_EVALUATION[ch];
    if (ev === undefined) throw new Error(`評価列に不正な文字があります: "${ch}"（${e}）`);
    return ev;
  });
}

/** c を UTG から順のハンドに戻す。ペアの "o" は取り除く（"QQo" → "QQ"） */
export function decodeHands(c: string): string[] {
  return Array.from({ length: c.length / 3 }, (_, i) => {
    const h = c.slice(i * 3, i * 3 + 3);
    return h[0] === h[1] ? h.slice(0, 2) : h;
  });
}
