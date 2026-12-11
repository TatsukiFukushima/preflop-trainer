import { decodeActions, decodeEvaluations, decodeHands, encodeActions, type HandLog } from "../../lib/handCodec";
import { POSITIONS, type Action, type ActionRecord, type Position } from "../../lib/table";

const ACTION_NAME: Record<Action, string> = { raise: "Raise", call: "Call", check: "Check", fold: "Fold" };

/** 額を付けない表記（額はアクションごとに決まっているため省く）。例: "Raise", "All-in" */
const actionName = (r: ActionRecord): string => (r.allIn ? "All-in" : ACTION_NAME[r.action]);

/** 履歴1件（1アクション）。正解とミスのみ（大正解・判定不可は含まない） */
export type HistoryEntry = {
  /** "<ハンドの番号>-<アクションの番号>" */
  readonly id: string;
  readonly position: Position;
  readonly hand: string;
  /** 取ったアクションの表記（額なし）。例: "Raise" */
  readonly action: string;
  /** そのアクションの直前までのアクション列（レンジのキー） */
  readonly spot: string;
  /**
   * 直前までのフォールド以外のアクションを1文字で（r / c / x。額はアクションごとに決まっているため省く）。
   * 例: "BTN r / SB r"。無ければ "-"
   */
  readonly context: string;
  readonly evaluation: "good" | "miss";
};

/** 保存済みのハンドから、正解・ミスのアクションを新しい順に並べる。評価を保存する前のハンドは含まない */
export function computeHistory(logs: readonly HandLog[]): HistoryEntry[] {
  return logs.flatMap((log, logIndex) => {
    if (log.e === undefined) return [];
    const history = decodeActions(log.a);
    const evaluations = decodeEvaluations(log.e);
    if (evaluations.length !== history.length) throw new Error(`評価の数がアクションの数と一致しません（a: ${log.a}, e: ${log.e}）`);
    const seatHands = decodeHands(log.c);
    return history.flatMap((r, i): HistoryEntry[] => {
      const evaluation = evaluations[i]!;
      if (evaluation !== "good" && evaluation !== "miss") return [];
      const before = history.slice(0, i).filter((b) => b.action !== "fold");
      return [
        {
          id: `${logIndex}-${i}`,
          position: r.position,
          hand: seatHands[POSITIONS.indexOf(r.position)]!,
          action: actionName(r),
          spot: encodeActions(history.slice(0, i)),
          context: before.length === 0 ? "-" : before.map((b) => `${b.position} ${encodeActions([b])}`).join(" / "),
          evaluation,
        },
      ];
    });
  }).reverse();
}
