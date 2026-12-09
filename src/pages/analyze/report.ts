import type { Evaluation } from "../../lib/evaluation";
import { decodeActions, decodeEvaluations, decodeHands, type HandLog } from "../../lib/handCodec";
import { POSITIONS, type Action } from "../../lib/table";

/** 判定できた評価（判定不可は集計しない） */
export type JudgedEvaluation = Exclude<Evaluation, "none">;
/** プレイヤーが実際に取ったアクションの分類 */
export type ActionGroup = "raise" | "call" | "fold";

export const JUDGED_EVALUATIONS: readonly JudgedEvaluation[] = ["best", "good", "miss"];
export const ACTION_GROUPS: readonly ActionGroup[] = ["raise", "call", "fold"];

/** Allin も raise。Check は Call と同じ分類 */
const GROUP_OF: Record<Action, ActionGroup> = { raise: "raise", call: "call", check: "call", fold: "fold" };

/** 評価 × 取ったアクション（9 種類）ごとのアクション数 */
export type EvalTally = Readonly<Record<JudgedEvaluation, Readonly<Record<ActionGroup, number>>>>;

/** 評価の保存より前のハンド（e が無いもの）は集計しない */
export type Report = {
  /** 全ハンドの合計 */
  readonly total: EvalTally;
  /** ハンドの種類（AKo など）ごと。アクションが無いハンドは含まない */
  readonly byHand: ReadonlyMap<string, EvalTally>;
};

const ZERO_ROW = { raise: 0, call: 0, fold: 0 } as const;
const ZERO: EvalTally = { best: ZERO_ROW, good: ZERO_ROW, miss: ZERO_ROW };

const addOne = (t: EvalTally, ev: JudgedEvaluation, g: ActionGroup): EvalTally => ({ ...t, [ev]: { ...t[ev], [g]: t[ev][g] + 1 } });

/** 評価ごとの合計（取ったアクションを問わない） */
export const countOf = (t: EvalTally, ev: JudgedEvaluation): number => ACTION_GROUPS.reduce((n, g) => n + t[ev][g], 0);

/** 判定できたアクションの数 */
export const judgedCount = (t: EvalTally): number => JUDGED_EVALUATIONS.reduce((n, ev) => n + countOf(t, ev), 0);

/** 全ポジション合算で、ハンドの種類ごとの評価 × 取ったアクションの数 */
export function computeReport(logs: readonly HandLog[]): Report {
  const byHand = new Map<string, EvalTally>();
  let total = ZERO;
  for (const log of logs) {
    if (log.e === undefined) continue;
    const history = decodeActions(log.a);
    const evaluations = decodeEvaluations(log.e);
    if (evaluations.length !== history.length) throw new Error(`評価の数がアクションの数と一致しません（a: ${log.a}, e: ${log.e}）`);
    const seatHands = decodeHands(log.c);
    evaluations.forEach((ev, i) => {
      if (ev === "none") return;
      const r = history[i]!;
      const hand = seatHands[POSITIONS.indexOf(r.position)]!;
      const g = GROUP_OF[r.action];
      byHand.set(hand, addOne(byHand.get(hand) ?? ZERO, ev, g));
      total = addOne(total, ev, g);
    });
  }
  return { total, byHand };
}
