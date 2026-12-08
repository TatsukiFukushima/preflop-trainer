import { decodeActions, type HandLog } from "./handLog";
import { POSITIONS, type ActionRecord, type Position } from "./table";

export type Counts = {
  /** 1回以上アクションした回数（BB のウォークやチョップ時の SB・BB など、手番が来なかったハンドは含まない） */
  readonly opportunities: number;
  /** 自発的にチップを入れた（call / raise した）回数 */
  readonly vpip: number;
  /** プリフロップでレイズした回数 */
  readonly pfr: number;
};

export type Stats = {
  readonly total: Counts;
  readonly byPosition: Readonly<Record<Position, Counts>>;
};

const ZERO: Counts = { opportunities: 0, vpip: 0, pfr: 0 };

const add = (a: Counts, b: Counts): Counts => ({
  opportunities: a.opportunities + b.opportunities,
  vpip: a.vpip + b.vpip,
  pfr: a.pfr + b.pfr,
});

/** 1ハンド分の、席ごとのカウント（手番が来なかった席は含まない） */
function countsOfHand(history: readonly ActionRecord[]): ReadonlyMap<Position, Counts> {
  const acted = (pos: Position, pred: (r: ActionRecord) => boolean) => history.some((r) => r.position === pos && pred(r));
  const positions = new Set(history.map((r) => r.position));
  return new Map(
    [...positions].map((pos) => [
      pos,
      {
        opportunities: 1,
        vpip: acted(pos, (r) => r.action === "call" || r.action === "raise") ? 1 : 0,
        pfr: acted(pos, (r) => r.action === "raise") ? 1 : 0,
      },
    ]),
  );
}

/** 全体とポジション別の VPIP / PFR のカウント。ブラインドチョップは UTG〜BTN の fold として数える */
export function computeStats(logs: readonly HandLog[]): Stats {
  const empty = Object.fromEntries(POSITIONS.map((p) => [p, ZERO])) as Record<Position, Counts>;
  const byPosition = logs
    .map((log) => countsOfHand(decodeActions(log.a)))
    .reduce(
      (acc, hand) => Object.fromEntries(POSITIONS.map((p) => [p, add(acc[p], hand.get(p) ?? ZERO)])) as Record<Position, Counts>,
      empty,
    );
  const total = POSITIONS.map((p) => byPosition[p]).reduce(add, ZERO);
  return { total, byPosition };
}
