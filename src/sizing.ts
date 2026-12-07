import type { Position } from "./table";

/** ポストフロップのアクション順（後ろほどIP） */
const POSTFLOP_ORDER: readonly Position[] = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];

const OPEN_SIZE = 2.5;
const SB_OPEN_SIZE = 3.5;
const THREE_BET = { ip: 3.2, oop: 4.4, bbVsOne: 5.4 } as const;
const FOUR_BET = { ip: 2.1, oop: 2.7 } as const;

export type Participant = {
  readonly position: Position;
  readonly action: "raise" | "call";
  /** 場に出している額 */
  readonly committed: number;
};

export type RaiseContext = {
  /** レイズする人のポジション */
  readonly position: Position;
  /** これまでのレイズ回数（0 = オープン、1 = 3bet、2 = 4bet、3以上 = 5bet+） */
  readonly raiseCount: number;
  /** 現在のベット額（to額） */
  readonly currentBet: number;
  /** 自分以外でレイズ/コールを選択し、まだ降りていないプレイヤー */
  readonly participants: readonly Participant[];
  /** オールイン時の to額 */
  readonly allInTo: number;
};

/** 0.5bb 刻みに四捨五入 */
export function roundToHalf(bb: number): number {
  return Math.round(bb * 2) / 2;
}

/** ポストフロップで自分が参加プレイヤー全員より後に動けるか */
export function isMostInPosition(self: Position, others: readonly Position[]): boolean {
  const rank = (p: Position) => POSTFLOP_ORDER.indexOf(p);
  return others.every((p) => rank(self) > rank(p));
}

function multiplier({ position, raiseCount, participants }: RaiseContext): number {
  const ip = isMostInPosition(position, participants.map((p) => p.position));
  if (raiseCount === 1) {
    if (participants.length === 1 && position === "BB") return THREE_BET.bbVsOne;
    return ip ? THREE_BET.ip : THREE_BET.oop;
  }
  if (raiseCount === 2) return ip ? FOUR_BET.ip : FOUR_BET.oop;
  throw new Error(`倍率が定義されていないレイズ回数です: ${raiseCount}`);
}

/** コールしたプレイヤー全員のベット額の合計 */
function callersTotal(participants: readonly Participant[]): number {
  return participants.filter((p) => p.action === "call").reduce((sum, p) => sum + p.committed, 0);
}

/** レイズ先の to額（0.5bb刻み、オールイン額を上限とする） */
export function raiseSize(ctx: RaiseContext): number {
  if (ctx.raiseCount >= 3) return ctx.allInTo;
  const target =
    ctx.raiseCount === 0
      ? ctx.position === "SB"
        ? SB_OPEN_SIZE
        : OPEN_SIZE
      : roundToHalf(ctx.currentBet * multiplier(ctx) + callersTotal(ctx.participants));
  return Math.min(target, ctx.allInTo);
}
