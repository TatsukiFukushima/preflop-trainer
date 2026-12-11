import { RANKS } from "./cards";
import { LOG_VERSION, replayActions } from "./handCodec";
import type { ModeId } from "../constants/modes";
import { legalActions, type Action } from "./table";

/** レンジに書くアクション。残りの頻度は fold（fold できないスポットでは check）になるため、それは書かない */
export type RangeAction = Exclude<Action, "fold">;

/**
 * レンジファイル（src/ranges/<モードID>.ts）の形式。
 * spots のキー = その人が動く直前までのアクション列（ハンド履歴の a と同じ形式。UTG の最初は ""）。
 * 値 = アクションごとのレンジ。"AA:1,KK:1,QQ:0.5" のように「ハンド:頻度」をカンマ区切りで書く。
 * 書いていないハンドは頻度 0。
 * total（任意）= 手番の人がそのハンドでこのスポットに来る頻度の参照。手番の人が前に動いたスポットのキーを書く。
 * 例えばスポット "ffrfrf" に total "ff" と書くと、"ff" で取ったアクション（キーの続きの1文字 = r）の頻度を使う。
 * レンジ表の見た目（マスを下から何割塗るか）にのみ使い、アクションの評価には使わない
 */
export type SpotSource = Partial<Record<RangeAction, string>> & { readonly total?: string };

export type RangeBookSource = {
  /** 作ったときの LOG_VERSION。ルールが変わってレンジが合わなくなったことを検出する */
  readonly version: number;
  readonly spots: Readonly<Record<string, SpotSource>>;
};

/** ハンド（"AA" / "AKs" / "AKo"）→ 頻度（0〜1） */
export type Range = ReadonlyMap<string, number>;

/** 1つのスポットのアクションごとの頻度。合法でないアクションは 0 */
export type Strategy = Readonly<Record<Action, number>>;

/** total の参照先（スポット spot で action を選ぶ頻度） */
type ReachRef = { readonly spot: string; readonly action: RangeAction };

type Spot = {
  readonly ranges: Partial<Record<RangeAction, Range>>;
  /** 残りの頻度が入るアクション */
  readonly rest: "fold" | "check";
  /** total を書いていなければ null */
  readonly reach: ReachRef | null;
};

/** 読み込み・検証済みのレンジ。キーはアクション列 */
export type RangeBook = ReadonlyMap<string, Spot>;

/** 169 通りのハンド */
const HAND_CLASSES: ReadonlySet<string> = new Set(
  RANKS.flatMap((hi, i) =>
    RANKS.slice(i).flatMap((lo, j) => (j === 0 ? [`${hi}${lo}`] : [`${hi}${lo}s`, `${hi}${lo}o`])),
  ),
);

/** "AA:1,KK:1,QQ:0.5" を読む。形式の誤り・存在しないハンド・重複・0〜1 以外の頻度は例外 */
export function parseRange(text: string): Range {
  const range = new Map<string, number>();
  const trimmed = text.trim();
  if (trimmed === "") return range;
  for (const entry of trimmed.split(",")) {
    const [hand, freqText, ...extra] = entry.split(":").map((s) => s.trim());
    if (hand === undefined || freqText === undefined || extra.length > 0) {
      throw new Error(`"ハンド:頻度" の形式ではありません: "${entry}"`);
    }
    if (!HAND_CLASSES.has(hand)) throw new Error(`存在しないハンドです: "${hand}"（強いランクを先に、ペア以外は s/o を付ける）`);
    if (range.has(hand)) throw new Error(`ハンドが重複しています: "${hand}"`);
    const freq = Number(freqText);
    if (freqText === "" || !Number.isFinite(freq) || freq < 0 || freq > 1) {
      throw new Error(`頻度は 0〜1 の数値で書いてください: "${entry}"`);
    }
    range.set(hand, freq);
  }
  return range;
}

/** 浮動小数の誤差（0.7 + 0.3 など）を許す */
const EPSILON = 1e-9;

const REACH_ACTION: Record<string, RangeAction> = { r: "raise", c: "call", x: "check" };

/**
 * total（"ff" など）を読む。参照先は、このスポットのキーの途中までで、手番の人自身が動いたスポットであること。
 * アクションは、このスポットのキーで参照先の直後の1文字。
 * 参照先のスポットが登録済みかは、全スポットを読んだ後に parseRangeBook で確かめる
 */
function parseReach(key: string, total: string): ReachRef {
  if (!key.startsWith(total) || key.length === total.length) {
    throw new Error(`total "${total}" がこのスポットのアクション列の途中までになっていません`);
  }
  if (replayActions(total).toAct !== replayActions(key).toAct) {
    throw new Error(`total "${total}" は手番の人自身が動いたスポットではありません`);
  }
  const ch = key[total.length]!;
  const action = REACH_ACTION[ch];
  if (action === undefined) throw new Error(`total "${total}": そのスポットで取ったアクション "${ch}" はレンジに使えません`);
  return { spot: total, action };
}

function parseSpot(key: string, source: SpotSource): Spot {
  const hand = replayActions(key);
  if (hand.toAct === null) throw new Error("このアクション列の後に動く人がいません");
  const legal = legalActions(hand);
  const rest = legal.includes("fold") ? "fold" : "check";
  const { total, ...actions } = source;

  const ranges: Partial<Record<RangeAction, Range>> = {};
  for (const [action, text] of Object.entries(actions) as [RangeAction, string][]) {
    if (!legal.includes(action)) throw new Error(`${action} は選択できません（選択できるのは ${legal.join(", ")}）`);
    if (action === rest) throw new Error(`${action} は残りの頻度として自動で決まるため、書かないでください`);
    try {
      ranges[action] = parseRange(text);
    } catch (e) {
      throw new Error(`${action}: ${(e as Error).message}`, { cause: e });
    }
  }

  for (const h of HAND_CLASSES) {
    const sum = Object.values(ranges).reduce((acc, r) => acc + (r?.get(h) ?? 0), 0);
    if (sum > 1 + EPSILON) throw new Error(`${h} の頻度の合計が 1 を超えています（${sum}）`);
  }
  return { ranges, rest, reach: total === undefined ? null : parseReach(key, total) };
}

/** レンジファイルを検証して読み込む。誤りがあれば、どのスポットかを含めた例外 */
export function parseRangeBook(source: RangeBookSource): RangeBook {
  if (source.version !== LOG_VERSION) {
    throw new Error(`レンジのバージョン（${source.version}）が現在のルール（${LOG_VERSION}）と一致しません`);
  }
  const book: RangeBook = new Map(
    Object.entries(source.spots).map(([key, spot]) => {
      try {
        return [key, parseSpot(key, spot)];
      } catch (e) {
        throw new Error(`スポット "${key}" のレンジが不正です: ${(e as Error).message}`, { cause: e });
      }
    }),
  );
  for (const [key, spot] of book) {
    if (spot.reach !== null && !book.has(spot.reach.spot)) {
      throw new Error(`スポット "${key}" の total の参照先 "${spot.reach.spot}" のレンジが登録されていません`);
    }
  }
  return book;
}

/** そのスポットでそのハンドを持ったときの各アクションの頻度。レンジ未登録のスポットなら null */
export function strategyFor(book: RangeBook, spotKey: string, handClass: string): Strategy | null {
  const spot = book.get(spotKey);
  if (spot === undefined) return null;
  const freq = (a: RangeAction) => spot.ranges[a]?.get(handClass) ?? 0;
  const strategy = { raise: freq("raise"), call: freq("call"), check: freq("check"), fold: 0 };
  // 浮動小数の誤差（1 - 0.7 = 0.30000000000000004 など）を丸める
  const rest = Math.max(0, Math.round((1 - strategy.raise - strategy.call - strategy.check) * 1e6) / 1e6);
  return { ...strategy, [spot.rest]: strategy[spot.rest] + rest };
}

/**
 * 手番の人がそのハンドでこのスポットに来る頻度（total）。total が無いスポットや未登録のスポットなら null。
 * レンジ表の見た目にのみ使う（評価には使わない）
 */
export function reachFor(book: RangeBook, spotKey: string, handClass: string): number | null {
  const reach = book.get(spotKey)?.reach;
  if (reach === undefined || reach === null) return null;
  return strategyFor(book, reach.spot, handClass)?.[reach.action] ?? null;
}

/** モードごとのレンジファイル。選んだモードのものだけを読み込む */
const SOURCES: Record<ModeId, () => Promise<{ default: RangeBookSource }>> = {
  "100bb_3bbcap_5rake_noante": () => import("../data/ranges/100bb_3bbcap_5rake_noante"),
  "100bb_4_5bbcap_5rake_ante": () => import("../data/ranges/100bb_4_5bbcap_5rake_ante"),
  "40bb_ante": () => import("../data/ranges/40bb_ante"),
};

const cache = new Map<ModeId, Promise<RangeBook>>();

export function loadRangeBook(mode: ModeId): Promise<RangeBook> {
  let book = cache.get(mode);
  if (book === undefined) {
    book = SOURCES[mode]().then((m) => parseRangeBook(m.default));
    // 失敗した場合は次回また読み込めるよう、キャッシュに残さない
    book.catch(() => cache.delete(mode));
    cache.set(mode, book);
  }
  return book;
}
