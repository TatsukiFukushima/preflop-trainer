import type { Strategy } from "./range";
import type { Action } from "./table";

/** best: 大正解 / good: 正解 / miss: ミス / none: 評価なし */
export type Evaluation = "best" | "good" | "miss" | "none";

/** 正解とみなす最低の頻度 */
const CORRECT_MIN_FREQ = 0.01;

/** 乱数の割り当て順（小さい数字ほど消極的なアクション） */
const DICE_ORDER: readonly Action[] = ["fold", "check", "call", "raise"];

/**
 * 乱数（0〜99）に対応するアクション。頻度を消極的な順に 0〜100 に並べ、乱数が入る区間のアクションを返す。
 * 例: Raise 30% / Fold 70% なら 0〜69 が fold、70〜99 が raise
 */
export function diceAction(strategy: Strategy, dice: number): Action {
  let upper = 0;
  for (const a of DICE_ORDER) {
    upper += strategy[a] * 100;
    if (dice < upper) return a;
  }
  // 頻度の丸め誤差で合計が 100 にわずかに届かない場合は、頻度のある最も積極的なアクション
  return [...DICE_ORDER].reverse().find((a) => strategy[a] > 0) ?? "fold";
}

/**
 * 選んだアクションが正解の頻度に 1% 以上含まれていなければ miss。
 * 含まれている場合、best（大正解）になるのは
 * - 乱数生成モードで選んだとき（dice あり）: 乱数通りのアクション
 * - モード OFF で選んだとき（dice が null）: 頻度が最も多いアクション（同率なら、どれも best）
 * それ以外は good。アクション未選択（taken が null）・レンジ未登録（strategy が null）は none
 */
export function evaluate(strategy: Strategy | null, taken: Action | null, dice: number | null): Evaluation {
  if (taken === null || strategy === null) return "none";
  if (strategy[taken] < CORRECT_MIN_FREQ) return "miss";
  const best = dice === null ? strategy[taken] >= Math.max(...Object.values(strategy)) : diceAction(strategy, dice) === taken;
  return best ? "best" : "good";
}
