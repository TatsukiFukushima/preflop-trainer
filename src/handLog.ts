import { createDeck } from "./cards";
import { toHandClass } from "./hand";
import { applyAction, initHand, type Action, type ActionRecord, type HandState } from "./table";

/** ベットサイズ等のルールを変えたら上げる（古い履歴を正しく再現するため） */
export const LOG_VERSION = 1;

const STORAGE_KEY = "preflop-trainer:hands";

/** 1ハンド分の圧縮した履歴 */
export type HandLog = {
  /** UTG から BB まで、1人3文字のハンド（ペアも "o" を付ける）。例: "AKoQQo72o99o87s33o" */
  readonly c: string;
  /** アクション列。例: "fffrfc" */
  readonly a: string;
  readonly v: number;
};

const ACTION_CHAR: Record<Action, string> = { raise: "r", call: "c", check: "x", fold: "f" };

export function encodeHand(hand: HandState): HandLog {
  const c = hand.seats.map((s) => toHandClass(s.cards).padEnd(3, "o")).join("");
  const a = hand.history.map((r) => ACTION_CHAR[r.action]).join("");
  return { c, a, v: LOG_VERSION };
}

const CHAR_ACTION: Record<string, Action> = { r: "raise", c: "call", x: "check", f: "fold" };

/** 再現用の初期状態。手番の追跡にカードは使わないため、シャッフルせずに1回だけ作って使い回す */
const REPLAY_START: HandState = initHand(createDeck());

/** アクション列を再生し、誰が何をしたかの履歴に戻す（レイズ額もルールから再計算される） */
export function decodeActions(a: string): readonly ActionRecord[] {
  const final = [...a].reduce((hand, ch) => {
    const action = CHAR_ACTION[ch];
    if (action === undefined) throw new Error(`アクション列に不正な文字があります: "${ch}"（${a}）`);
    // ブラインドチョップの有無はアクション列の長さで決まるため、再生時は常に OFF でよい
    return applyAction(hand, action, { blindChop: false });
  }, REPLAY_START);
  return final.history;
}

export function loadHandLogs(): HandLog[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`保存されたハンド履歴の形式が不正です（${STORAGE_KEY}）`);
  return parsed as HandLog[];
}

/** 保存済みのハンド履歴をすべて削除する */
export function clearHandLogs(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function saveHandLogs(logs: readonly HandLog[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
  } catch (e) {
    throw new Error(`ハンド履歴を保存できませんでした（${logs.length} ハンド）。容量上限の可能性があります`, { cause: e });
  }
}
