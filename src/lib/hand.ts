import { RANKS, rankOf, suitOf, type Card } from "./cards";

export type HoleCards = readonly [Card, Card];

/** "AhKd" → "AKo" / "7s7c" → "77" / "Ts9s" → "T9s" */
export function toHandClass([a, b]: HoleCards): string {
  const ia = RANKS.indexOf(rankOf(a));
  const ib = RANKS.indexOf(rankOf(b));
  const [hi, lo] = ia <= ib ? [a, b] : [b, a];
  if (rankOf(hi) === rankOf(lo)) return `${rankOf(hi)}${rankOf(lo)}`;
  return `${rankOf(hi)}${rankOf(lo)}${suitOf(hi) === suitOf(lo) ? "s" : "o"}`;
}

/** 表示用に強いカードを左に並べる */
export function sortHole([a, b]: HoleCards): HoleCards {
  return RANKS.indexOf(rankOf(a)) <= RANKS.indexOf(rankOf(b)) ? [a, b] : [b, a];
}
