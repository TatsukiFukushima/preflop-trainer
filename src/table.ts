import { createDeck, shuffle, type Card } from "./cards";
import { sortHole, type HoleCards } from "./hand";
import { raiseSize, type Participant } from "./sizing";

export const POSITIONS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type Position = (typeof POSITIONS)[number];

export const STACK_BB = 100;
const BLINDS: Partial<Record<Position, number>> = { SB: 0.5, BB: 1 };

export const ACTIONS = ["raise", "call", "check", "fold"] as const;
export type Action = (typeof ACTIONS)[number];

export type Seat = {
  readonly position: Position;
  readonly cards: HoleCards;
  /** 残りスタック */
  readonly stack: number;
  /** このラウンドで場に出している額 */
  readonly committed: number;
  readonly folded: boolean;
  /** 現在のベットに対してまだアクションが必要か */
  readonly pending: boolean;
  readonly lastAction: ActionRecord | null;
};

export type ActionRecord = {
  readonly position: Position;
  readonly action: Action;
  /** call / raise 後の committed（= to額） */
  readonly to: number;
  readonly allIn: boolean;
};

export type HandState = {
  readonly seats: readonly Seat[];
  readonly currentBet: number;
  /** 手番の席。ラウンド終了なら null */
  readonly toAct: number | null;
  readonly history: readonly ActionRecord[];
};

/**
 * 6人に2枚ずつ配り（1枚ずつ2周）、ブラインドを置いてUTGの手番から開始。
 * deck を省略するとシャッフルしたデッキを使う
 */
export function initHand(deck: readonly Card[] = shuffle(createDeck())): HandState {
  const n = POSITIONS.length;
  const seats: Seat[] = POSITIONS.map((position, i) => {
    const blind = BLINDS[position] ?? 0;
    return {
      position,
      cards: sortHole([deck[i]!, deck[i + n]!]),
      stack: STACK_BB - blind,
      committed: blind,
      folded: false,
      pending: true,
      lastAction: null,
    };
  });
  return { seats, currentBet: BLINDS.BB!, toAct: 0, history: [] };
}

export function toCall(state: HandState, seat: Seat): number {
  return Math.min(state.currentBet - seat.committed, seat.stack);
}

/** レイズ先の額（スタックを超える場合はオールイン額） */
export function raiseTo(state: HandState, seat: Seat): number {
  return raiseSize({
    position: seat.position,
    raiseCount: state.history.filter((r) => r.action === "raise").length,
    currentBet: state.currentBet,
    participants: state.seats.flatMap((s): Participant[] => {
      const action = s.lastAction?.action;
      return s !== seat && !s.folded && (action === "raise" || action === "call")
        ? [{ position: s.position, action, committed: s.committed }]
        : [];
    }),
    allInTo: seat.committed + seat.stack,
  });
}

export function legalActions(state: HandState): Action[] {
  if (state.toAct === null) return [];
  const seat = state.seats[state.toAct]!;
  const owed = toCall(state, seat);
  const othersCanRespond = state.seats.some((s, i) => i !== state.toAct && !s.folded && s.stack > 0);
  const canRaise = seat.stack > owed && othersCanRespond;
  return ACTIONS.filter((a) => {
    switch (a) {
      case "raise":
        return canRaise;
      case "call":
        return owed > 0;
      case "check":
        return owed === 0;
      case "fold":
        return owed > 0;
    }
  });
}

export type Rules = {
  /** ON の場合、SB までフォールドで回ったらハンド終了 */
  readonly blindChop: boolean;
};

/** SB の手番で、それまでの全員がフォールドしている */
function isFoldedToSb(state: HandState): boolean {
  return state.toAct !== null
    && state.seats[state.toAct]!.position === "SB"
    && state.history.every((r) => r.action === "fold");
}

export function applyAction(state: HandState, action: Action, rules: Rules): HandState {
  const idx = state.toAct;
  if (idx === null) throw new Error("ラウンドは既に終了しています");
  if (!legalActions(state).includes(action)) {
    throw new Error(`${state.seats[idx]!.position} は ${action} を選択できません`);
  }
  const seat = state.seats[idx]!;
  const record = resolve(state, seat, action);
  const paid = record.to - seat.committed;
  const to = record.to;

  const currentBet = Math.max(state.currentBet, to);
  const seats = state.seats.map((s, i): Seat => {
    if (i === idx) {
      return {
        ...s,
        stack: s.stack - paid,
        committed: to,
        folded: action === "fold",
        pending: false,
        lastAction: record,
      };
    }
    // レイズされたら、まだ降りていない（かつオールインでない）全員に再度アクションが必要
    return action === "raise" && !s.folded && s.stack > 0 ? { ...s, pending: true } : s;
  });

  const next = { seats, currentBet, toAct: null, history: [...state.history, record] };
  const result = { ...next, toAct: findNextToAct(next, idx) };
  return rules.blindChop && isFoldedToSb(result) ? { ...result, toAct: null } : result;
}

function findNextToAct(state: HandState, from: number): number | null {
  const alive = state.seats.filter((s) => !s.folded);
  if (alive.length <= 1) return null;
  const n = state.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const s = state.seats[i]!;
    if (!s.folded && s.pending && s.stack > 0) return i;
  }
  return null;
}

export function pot(state: HandState): number {
  return state.seats.reduce((sum, s) => sum + s.committed, 0);
}

export function actionLabel(record: Pick<ActionRecord, "action" | "to" | "allIn">): string {
  if (record.allIn) return `All-in ${record.to}`;
  switch (record.action) {
    case "raise":
      return `Raise ${record.to}`;
    case "call":
      return `Call ${record.to}`;
    case "check":
      return "Check";
    case "fold":
      return "Fold";
  }
}

/** 手番の席がそのアクションを選んだ場合の結果（状態は変更しない） */
export function previewAction(state: HandState, action: Action): ActionRecord {
  if (state.toAct === null) throw new Error("ラウンドは既に終了しています");
  return resolve(state, state.seats[state.toAct]!, action);
}

/** アクションボタンの表示ラベル。額は raise のみ、単位なしで表示する */
export function previewLabel(state: HandState, action: Action): string {
  const record = previewAction(state, action);
  const amount = record.action === "raise" ? ` ${record.to}` : "";
  if (record.allIn) return `All-in${amount}`;
  switch (record.action) {
    case "raise":
      return `Raise${amount}`;
    case "call":
      return "Call";
    case "check":
      return "Check";
    case "fold":
      return "Fold";
  }
}

function resolve(state: HandState, seat: Seat, action: Action): ActionRecord {
  const to =
    action === "raise" ? raiseTo(state, seat) : action === "call" ? seat.committed + toCall(state, seat) : seat.committed;
  const paid = to - seat.committed;
  return { position: seat.position, action, to, allIn: paid > 0 && paid === seat.stack };
}
