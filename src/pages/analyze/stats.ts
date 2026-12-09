import { decodeActions, type HandLog } from "../../lib/handCodec";
import { POSITIONS, type ActionRecord, type Position } from "../../lib/table";

export type Counts = {
  /** 1回以上アクションした回数（BB のウォークやチョップ時の SB・BB など、手番が来なかったハンドは含まない） */
  readonly opportunities: number;
  /** 自発的にチップを入れた（call / raise した）回数 */
  readonly vpip: number;
  /** 自分の前が全員フォールドしていた状態で手番が来た回数（RFI の分母） */
  readonly rfiOpportunities: number;
  /** その状態でオープンレイズした回数 */
  readonly rfi: number;
  /** まだ自発的にチップを入れていない状態で、レイズに直面した回数（Cold Call の分母） */
  readonly coldCallOpportunities: number;
  /** その状態でコールした回数 */
  readonly coldCall: number;
  /** レイズ1回（オープン）に直面した回数（3Bet の分母） */
  readonly threeBetOpportunities: number;
  /** その状態でレイズした回数 */
  readonly threeBet: number;
  /** 自分の最初のレイズに 3bet された回数（Fold to 3Bet の分母） */
  readonly foldToThreeBetOpportunities: number;
  /** その状態でフォールドした回数 */
  readonly foldToThreeBet: number;
  /** レイズ2回（3bet）に直面した回数（4Bet の分母） */
  readonly fourBetOpportunities: number;
  /** その状態でレイズした回数 */
  readonly fourBet: number;
};

export type Stats = {
  readonly total: Counts;
  readonly byPosition: Readonly<Record<Position, Counts>>;
};

const ZERO: Counts = { opportunities: 0, vpip: 0, rfiOpportunities: 0, rfi: 0, coldCallOpportunities: 0, coldCall: 0, threeBetOpportunities: 0, threeBet: 0,
  foldToThreeBetOpportunities: 0, foldToThreeBet: 0, fourBetOpportunities: 0, fourBet: 0 };

const add = (a: Counts, b: Counts): Counts => ({
  opportunities: a.opportunities + b.opportunities,
  vpip: a.vpip + b.vpip,
  rfiOpportunities: a.rfiOpportunities + b.rfiOpportunities,
  rfi: a.rfi + b.rfi,
  coldCallOpportunities: a.coldCallOpportunities + b.coldCallOpportunities,
  coldCall: a.coldCall + b.coldCall,
  threeBetOpportunities: a.threeBetOpportunities + b.threeBetOpportunities,
  threeBet: a.threeBet + b.threeBet,
  foldToThreeBetOpportunities: a.foldToThreeBetOpportunities + b.foldToThreeBetOpportunities,
  foldToThreeBet: a.foldToThreeBet + b.foldToThreeBet,
  fourBetOpportunities: a.fourBetOpportunities + b.fourBetOpportunities,
  fourBet: a.fourBet + b.fourBet,
});

/** 1ハンド分の、席ごとのカウント（手番が来なかった席は含まない） */
function countsOfHand(history: readonly ActionRecord[]): ReadonlyMap<Position, Counts> {
  const acted = (pos: Position, pred: (r: ActionRecord) => boolean) => history.some((r) => r.position === pos && pred(r));
  const positions = new Set(history.map((r) => r.position));
  // 各アクションの時点で、それまでに入っていたレイズの数
  const raisesBefore = history.map((_, i) => history.slice(0, i).filter((r) => r.action === "raise").length);
  return new Map(
    [...positions].map((pos) => {
      const first = history.findIndex((r) => r.position === pos);
      const before = history.slice(0, first);
      const unopened = before.every((r) => r.action === "fold");
      // 最初のアクションの時点でレイズが入っている。ブラインドは自発的なチップではないので SB・BB も対象
      const facingRaise = before.some((r) => r.action === "raise");
      // レイズ1回（オープン）に直面したアクション。リンプ後にアイソレイズされた場合も含む
      const vsOpen = history.find((r, i) => r.position === pos && raisesBefore[i] === 1);
      // 最初のレイズ（オープン・アイソレイズ）をした席が、3bet に直面したアクション
      const opened = history.some((r, i) => r.position === pos && r.action === "raise" && raisesBefore[i] === 0);
      // 3bet に直面したアクション（オープンした席・コールド4betの機会どちらも含む）
      const facing3Bet = history.find((r, i) => r.position === pos && raisesBefore[i] === 2);
      const vs3Bet = opened ? facing3Bet : undefined;
      return [
        pos,
        {
          opportunities: 1,
          vpip: acted(pos, (r) => r.action === "call" || r.action === "raise") ? 1 : 0,
          rfiOpportunities: unopened ? 1 : 0,
          rfi: unopened && history[first]!.action === "raise" ? 1 : 0,
          coldCallOpportunities: facingRaise ? 1 : 0,
          coldCall: facingRaise && history[first]!.action === "call" ? 1 : 0,
          threeBetOpportunities: vsOpen ? 1 : 0,
          threeBet: vsOpen?.action === "raise" ? 1 : 0,
          foldToThreeBetOpportunities: vs3Bet ? 1 : 0,
          foldToThreeBet: vs3Bet?.action === "fold" ? 1 : 0,
          fourBetOpportunities: facing3Bet ? 1 : 0,
          fourBet: facing3Bet?.action === "raise" ? 1 : 0,
        },
      ];
    }),
  );
}

/** 全体とポジション別の VPIP / RFI / Cold Call / 3Bet / Fold to 3Bet / 4Bet のカウント。ブラインドチョップは UTG〜BTN の fold として数える */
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
