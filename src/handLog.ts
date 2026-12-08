import { createDeck } from "./cards";
import { toHandClass } from "./hand";
import type { ModeId } from "./mode";
import { applyAction, initHand, type Action, type ActionRecord, type HandState } from "./table";

/** ベットサイズ等のルールを変えたら上げる（古い履歴を正しく再現するため） */
export const LOG_VERSION = 1;

/** モード導入前の保存キー。中身はアンティ無の 100BB モードとして引き継ぐ */
const LEGACY_STORAGE_KEY = "preflop-trainer:hands";
const LEGACY_MODE: ModeId = "100bb_3bbcap_5rake_noante";

const storageKey = (mode: ModeId) => `preflop-trainer:hands:${mode}`;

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
  return { c, a: encodeActions(hand.history), v: LOG_VERSION };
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

/** c を UTG から順のハンドに戻す。ペアの "o" は取り除く（"QQo" → "QQ"） */
export function decodeHands(c: string): string[] {
  return Array.from({ length: c.length / 3 }, (_, i) => {
    const h = c.slice(i * 3, i * 3 + 3);
    return h[0] === h[1] ? h.slice(0, 2) : h;
  });
}

/** 旧キーの履歴を新キーへ移す。新キーに既にデータがあれば、上書きしないよう何もしない */
function migrateLegacyHandLogs(): void {
  const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (legacy === null) return;
  const key = storageKey(LEGACY_MODE);
  if (localStorage.getItem(key) !== null) {
    console.warn(`旧キー（${LEGACY_STORAGE_KEY}）と新キー（${key}）の両方に履歴があるため、移行しませんでした`);
    return;
  }
  localStorage.setItem(key, legacy);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function loadHandLogs(mode: ModeId): HandLog[] {
  migrateLegacyHandLogs();
  const key = storageKey(mode);
  const raw = localStorage.getItem(key);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`保存されたハンド履歴の形式が不正です（${key}）`);
  return parsed as HandLog[];
}

/** そのモードの保存済みハンド履歴をすべて削除する */
export function clearHandLogs(mode: ModeId): void {
  localStorage.removeItem(storageKey(mode));
}

export function saveHandLogs(mode: ModeId, logs: readonly HandLog[]): void {
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify(logs));
  } catch (e) {
    throw new Error(`ハンド履歴を保存できませんでした（${logs.length} ハンド）。容量上限の可能性があります`, { cause: e });
  }
}
