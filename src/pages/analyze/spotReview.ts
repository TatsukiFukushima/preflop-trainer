import type { Evaluation } from "../../lib/evaluation";
import { decodeActions, decodeEvaluations, decodeHands, encodeActions, type HandLog } from "../../lib/handCodec";
import { isMostInPosition } from "../../lib/sizing";
import { POSITIONS, type Action, type ActionRecord, type Position } from "../../lib/table";

/** 取ったアクションの分類。Allin は raise、Check は call */
export const MISS_ACTIONS = ["raise", "call", "fold"] as const;
export type MissAction = (typeof MISS_ACTIONS)[number];
const MISS_ACTION_OF: Record<Action, MissAction> = { raise: "raise", call: "call", check: "call", fold: "fold" };

/** ハンドの種類による分類（ポジションは問わない） */
export const HAND_TYPES = ["suited", "offsuit", "pair"] as const;
export type HandType = (typeof HAND_TYPES)[number];
const HAND_TYPE_LABEL: Record<HandType, string> = { suited: "スート", offsuit: "オフスート", pair: "ポケット" };

/** "AKs" → suited、"AKo" → offsuit、"QQ" → pair */
const handTypeOf = (hand: string): HandType => (hand.length === 2 ? "pair" : hand.endsWith("s") ? "suited" : "offsuit");

/** 集計するスポットの種類（オープン、3bet など） */
type Category = {
  readonly title: string;
  /** ポジションの分類（表示順） */
  readonly groups: readonly string[];
  /**
   * 判断の直前の状況から、ポジションの分類を返す。このスポットの種類でなければ undefined。
   * spot は直前までのアクション列、before はその中身、actor は判断する人
   */
  readonly groupOf: (spot: string, before: readonly ActionRecord[], actor: Position) => string | undefined;
  /** 分類ごとに書くアクション（選べないアクションは除く） */
  readonly actions: (group: string) => readonly MissAction[];
  /** スコアを割る数。難しいスポットほど大きくし、ミスの大きさを他のスポットと比べられるようにする */
  readonly difficulty: number;
};

/** オープンの判断をするスポットと、その分類。BB は SB がコール（リンプ）した場合のみ */
const OPEN_SPOTS: Readonly<Record<string, string>> = {
  "": "UTG/HJ",
  f: "UTG/HJ",
  ff: "CO/BTN",
  fff: "CO/BTN",
  ffff: "SB",
  ffffc: "BB",
};

/** 3bet の判断をする人（1周目で、前にレイズが1回だけ・他は全員フォールド）の席番号ごとの分類 */
const THREE_BET_GROUPS: Readonly<Record<number, string>> = { 1: "HJ/CO", 2: "HJ/CO", 3: "BTN", 4: "SB", 5: "BB" };

/**
 * 4bet の判断の分類。前にレイズがちょうど2回あること。
 * - 自分が最初のレイズ（オープン）をしていれば、3bet した人に対して IP か OOP か
 * - まだ一度も動いていなければ cold4bet
 * - それ以外（オープンにコールしてから 3bet された場合など）は対象外
 */
function fourBetGroupOf(before: readonly ActionRecord[], actor: Position): string | undefined {
  const raises = before.filter((r) => r.action === "raise");
  if (raises.length !== 2) return undefined;
  const [open, threeBet] = raises as [ActionRecord, ActionRecord];
  if (open.position === actor) return isMostInPosition(actor, [threeBet.position]) ? "IP" : "OOP";
  return before.some((r) => r.position === actor) ? undefined : "cold4bet";
}

const CATEGORIES: readonly Category[] = [
  {
    title: "オープン",
    groups: ["UTG/HJ", "CO/BTN", "SB", "BB"],
    groupOf: (spot) => OPEN_SPOTS[spot],
    // SB のリンプに対する BB はフォールドを選べない
    actions: (g) => (g === "BB" ? MISS_ACTIONS.filter((a) => a !== "fold") : MISS_ACTIONS),
    difficulty: 1,
  },
  {
    title: "3bet（対オープン）",
    groups: ["HJ/CO", "BTN", "SB", "BB"],
    // 1周目なので、アクション列の長さが手番の人の席番号になる
    groupOf: (spot) => (/^f*rf*$/.test(spot) ? THREE_BET_GROUPS[spot.length] : undefined),
    actions: () => MISS_ACTIONS,
    difficulty: 1.5,
  },
  {
    title: "4bet（対3bet）",
    groups: ["IP", "OOP", "cold4bet"],
    groupOf: (_spot, before, actor) => fourBetGroupOf(before, actor),
    actions: () => MISS_ACTIONS,
    difficulty: 2,
  },
];

/** ミスの量の点数。判定不可は集計しない */
const POINTS: Readonly<Record<Exclude<Evaluation, "none">, number>> = { best: 0, good: 1, miss: 3 };

export type Tally = {
  /** 判定できた判断の数 */
  readonly judged: number;
  /** 取ったアクションごとの点数の合計 */
  readonly points: Readonly<Record<MissAction, number>>;
};

/** 1種類のスポットの判断を、ポジションの分類別と、ハンドの種類別（全ポジション合計）の2通りで集計したもの */
export type CategoryReview = {
  readonly byPosition: Readonly<Record<string, Tally>>;
  readonly byHandType: Readonly<Record<HandType, Tally>>;
};

/** CATEGORIES と同じ順番 */
export type Review = readonly CategoryReview[];

const ZERO: Tally = { judged: 0, points: { raise: 0, call: 0, fold: 0 } };

const addPoints = (t: Tally | undefined, action: MissAction, points: number): Tally => {
  const base = t ?? ZERO;
  return { judged: base.judged + 1, points: { ...base.points, [action]: base.points[action] + points } };
};

/** スポットの種類ごとに判断を集計する。評価を保存する前のゲームは含まない */
export function computeReview(logs: readonly HandLog[]): Review {
  const reviews = CATEGORIES.map(() => ({
    byPosition: {} as Record<string, Tally>,
    byHandType: { suited: ZERO, offsuit: ZERO, pair: ZERO } as Record<HandType, Tally>,
  }));
  for (const log of logs) {
    if (log.e === undefined) continue;
    const history = decodeActions(log.a);
    const evaluations = decodeEvaluations(log.e);
    if (evaluations.length !== history.length) throw new Error(`評価の数がアクションの数と一致しません（a: ${log.a}, e: ${log.e}）`);
    const seatHands = decodeHands(log.c);
    history.forEach((r, i) => {
      const ev = evaluations[i]!;
      if (ev === "none") return;
      const before = history.slice(0, i);
      const spot = encodeActions(before);
      const action = MISS_ACTION_OF[r.action];
      const type = handTypeOf(seatHands[POSITIONS.indexOf(r.position)]!);
      CATEGORIES.forEach((c, ci) => {
        const group = c.groupOf(spot, before, r.position);
        if (group === undefined) return;
        const review = reviews[ci]!;
        review.byPosition[group] = addPoints(review.byPosition[group], action, POINTS[ev]);
        review.byHandType[type] = addPoints(review.byHandType[type], action, POINTS[ev]);
      });
    });
  }
  return reviews;
}

/** 直近として集計するゲーム数 */
const RECENT_GAMES = 100;
/** 全体のゲーム数がこれ以下なら、直近は出さない（全期間とほぼ同じになるため） */
const RECENT_MIN_TOTAL = 200;

/** ある期間の集計と、その期間のゲーム数（評価を保存する前のゲームは数えない） */
export type ReviewPeriod = { readonly games: number; readonly review: Review };

/** 全期間と直近の集計。直近は、全体のゲーム数が少なければ null */
export type ReviewSummary = { readonly all: ReviewPeriod; readonly recent: ReviewPeriod | null };

/** logs は古い順（保存順）であること */
export function computeReviewSummary(logs: readonly HandLog[]): ReviewSummary {
  const judged = logs.filter((log) => log.e !== undefined);
  const period = (ls: readonly HandLog[]): ReviewPeriod => ({ games: ls.length, review: computeReview(ls) });
  return {
    all: period(judged),
    recent: judged.length <= RECENT_MIN_TOTAL ? null : period(judged.slice(-RECENT_GAMES)),
  };
}

/** ミスのスコア = 点数の合計 ÷ 判定できた判断の数 × 100 ÷ スポットの難しさ。判断が無ければ null */
const missScore = (t: Tally, action: MissAction, difficulty: number): number | null =>
  t.judged === 0 ? null : ((t.points[action] / t.judged) * 100) / difficulty;

const scoreText = (v: number | null): string => (v === null ? "-" : v.toFixed(1));

/**
 * 分類ごとに、取ったアクション別のミスのスコアを「全期間 → 直近」で並べた行。0 も書く（ミスが少ないことも伝えるため）。
 * tallies は期間ごとの集計。判断が無い値は "-"。全期間・直近とも判断が無い分類は書かない
 */
function groupLines<K extends string>(
  keys: readonly K[],
  label: (k: K) => string,
  actions: (k: K) => readonly MissAction[],
  tallies: (k: K) => readonly (Tally | undefined)[],
  difficulty: number,
): string[] {
  return keys.flatMap((k) => {
    const ts = tallies(k).map((t) => t ?? ZERO);
    if (ts.every((t) => t.judged === 0)) return [];
    const items = actions(k).map((a) => `${a}: ${ts.map((t) => scoreText(missScore(t, a, difficulty))).join(" → ")}`);
    return [`・${label(k)}\n    ${items.join(", ")}`];
  });
}

/**
 * AI に渡す文章。スポットの種類ごとに1ブロック、ブロックの間は空行。例:
 * 【オープン】（全期間 1240ゲーム → 直近 100ゲーム）
 * ■ポジション別
 * ・UTG/HJ
 *     raise: 12.5 → 6.3, call: 0.0 → 0.0, fold: 3.9 → 0.0
 * ■ハンド別（全ポジション合計）
 * ・スート
 *     raise: 1.5 → 0.0, call: 0.0 → 0.0, fold: 6.0 → 4.5
 * 直近が無ければ見出しは「【オープン】」のみで、全期間の値のみ。書く行が無い小見出し・ブロックは書かない。
 * 書くブロックが1つも無ければ空文字
 */
export function reviewText({ all, recent }: ReviewSummary): string {
  const periods = recent === null ? [all] : [all, recent];
  const section = (title: string, lines: string[]) => (lines.length === 0 ? [] : [title, ...lines]);
  const blocks = CATEGORIES.flatMap((c, ci) => {
    const reviews = periods.map((p) => p.review[ci]!);
    const body = [
      ...section("■ポジション別", groupLines(c.groups, (g) => g, c.actions, (g) => reviews.map((r) => r.byPosition[g]), c.difficulty)),
      ...section("■ハンド別（全ポジション合計）", groupLines(HAND_TYPES, (t) => HAND_TYPE_LABEL[t], () => MISS_ACTIONS, (t) => reviews.map((r) => r.byHandType[t]), c.difficulty)),
    ];
    const header = recent === null ? `【${c.title}】` : `【${c.title}】（全期間 ${all.games}ゲーム → 直近 ${recent.games}ゲーム）`;
    return body.length === 0 ? [] : [[header, ...body].join("\n")];
  });
  return blocks.join("\n\n");
}

/** 検証用: 0 以上の整数か */
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseTally(v: unknown, where: string): Tally {
  if (!isObject(v) || !isCount(v.judged) || !isObject(v.points)) throw new Error(`${where} の形式が不正です`);
  const { judged, points } = v;
  const parsed = Object.fromEntries(
    MISS_ACTIONS.map((a) => {
      const p = points[a];
      if (!isCount(p) || p > judged * POINTS.miss) throw new Error(`${where}.points.${a} の値が不正です`);
      return [a, p];
    }),
  ) as Record<MissAction, number>;
  return { judged, points: parsed };
}

function parsePeriod(v: unknown, where: string): ReviewPeriod {
  if (!isObject(v) || !isCount(v.games) || !Array.isArray(v.review) || v.review.length !== CATEGORIES.length) {
    throw new Error(`${where} の形式が不正です`);
  }
  const review = CATEGORIES.map((c, ci): CategoryReview => {
    const r: unknown = (v.review as unknown[])[ci];
    const at = `${where}.review[${ci}]`;
    if (!isObject(r) || !isObject(r.byPosition) || !isObject(r.byHandType)) throw new Error(`${at} の形式が不正です`);
    const { byPosition, byHandType } = r;
    const unknownGroup = Object.keys(byPosition).find((g) => !c.groups.includes(g));
    if (unknownGroup !== undefined) throw new Error(`${at} に不明な分類があります: ${unknownGroup}`);
    return {
      byPosition: Object.fromEntries(Object.entries(byPosition).map(([g, t]) => [g, parseTally(t, `${at}.byPosition.${g}`)])),
      byHandType: Object.fromEntries(HAND_TYPES.map((t) => [t, parseTally(byHandType[t], `${at}.byHandType.${t}`)])) as Record<HandType, Tally>,
    };
  });
  return { games: v.games, review };
}

/** 外部から受け取った値（JSON）を ReviewSummary として検証する。不正なら例外 */
export function parseReviewSummary(v: unknown): ReviewSummary {
  if (!isObject(v)) throw new Error("集計の形式が不正です");
  return { all: parsePeriod(v.all, "all"), recent: v.recent === null ? null : parsePeriod(v.recent, "recent") };
}
