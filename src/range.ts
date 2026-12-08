import { RANKS } from "./cards";
import { LOG_VERSION, replayActions } from "./handLog";
import type { ModeId } from "./mode";
import { legalActions, type Action } from "./table";

/**
 * レンジファイル（src/ranges/<モードID>.ts）の形式。
 * spots のキー = その人が動く直前までのアクション列（ハンド履歴の a と同じ形式。UTG の最初は ""）。
 * 値 = アクションごとのレンジ。"AA:1,KK:1,QQ:0.5" のように「ハンド:頻度」をカンマ区切りで書く。
 * 書いていないハンドは頻度 0。
 * 残り（1 - 全アクションの合計）は、fold（fold できないスポットでは check）のレンジが
 * 1ハンドも登録されていなければその頻度になり、1ハンドでも登録されていれば none になる
 */
export type RangeBookSource = {
  /** 作ったときの LOG_VERSION。ルールが変わってレンジが合わなくなったことを検出する */
  readonly version: number;
  readonly spots: Readonly<Record<string, Partial<Record<Action, string>>>>;
};

/** ハンド（"AA" / "AKs" / "AKo"）→ 頻度（0〜1） */
export type Range = ReadonlyMap<string, number>;

/**
 * 1つのスポットのアクションごとの頻度。合法でないアクションは 0。
 * none = どのアクションにも割り当てられていない頻度（fold のレンジが登録されているスポットでのみ発生）
 */
export type Strategy = Readonly<Record<Action | "none", number>>;

type Spot = {
  readonly ranges: Partial<Record<Action, Range>>;
  /** 残りの頻度が入る先 */
  readonly rest: "fold" | "check" | "none";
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

function parseSpot(key: string, source: Partial<Record<Action, string>>): Spot {
  const hand = replayActions(key);
  if (hand.toAct === null) throw new Error("このアクション列の後に動く人がいません");
  const legal = legalActions(hand);

  const ranges: Partial<Record<Action, Range>> = {};
  for (const [action, text] of Object.entries(source) as [Action, string][]) {
    if (!legal.includes(action)) throw new Error(`${action} は選択できません（選択できるのは ${legal.join(", ")}）`);
    try {
      ranges[action] = parseRange(text);
    } catch (e) {
      throw new Error(`${action}: ${(e as Error).message}`, { cause: e });
    }
  }

  for (const h of HAND_CLASSES) {
    const total = Object.values(ranges).reduce((sum, r) => sum + (r?.get(h) ?? 0), 0);
    if (total > 1 + EPSILON) throw new Error(`${h} の頻度の合計が 1 を超えています（${total}）`);
  }

  // 残りの頻度の行き先。fold（できなければ check）のレンジが1ハンドでも登録されていれば none
  const restAction = legal.includes("fold") ? "fold" : "check";
  const rest = (ranges[restAction]?.size ?? 0) > 0 ? "none" : restAction;
  return { ranges, rest };
}

/** レンジファイルを検証して読み込む。誤りがあれば、どのスポットかを含めた例外 */
export function parseRangeBook(source: RangeBookSource): RangeBook {
  if (source.version !== LOG_VERSION) {
    throw new Error(`レンジのバージョン（${source.version}）が現在のルール（${LOG_VERSION}）と一致しません`);
  }
  return new Map(
    Object.entries(source.spots).map(([key, spot]) => {
      try {
        return [key, parseSpot(key, spot)];
      } catch (e) {
        throw new Error(`スポット "${key}" のレンジが不正です: ${(e as Error).message}`, { cause: e });
      }
    }),
  );
}

/** そのスポットでそのハンドを持ったときの各アクションの頻度。レンジ未登録のスポットなら null */
export function strategyFor(book: RangeBook, spotKey: string, handClass: string): Strategy | null {
  const spot = book.get(spotKey);
  if (spot === undefined) return null;
  const freq = (a: Action) => spot.ranges[a]?.get(handClass) ?? 0;
  const strategy = { raise: freq("raise"), call: freq("call"), check: freq("check"), fold: freq("fold"), none: 0 };
  // 浮動小数の誤差（1 - 0.7 = 0.30000000000000004 など）を丸める
  const rest = Math.max(0, Math.round((1 - strategy.raise - strategy.call - strategy.check - strategy.fold) * 1e6) / 1e6);
  return { ...strategy, [spot.rest]: strategy[spot.rest] + rest };
}

/** モードごとのレンジファイル。選んだモードのものだけを読み込む */
const SOURCES: Record<ModeId, () => Promise<{ default: RangeBookSource }>> = {
  "100bb_3bbcap_5rake_noante": () => import("./ranges/100bb_3bbcap_5rake_noante"),
  "100bb_4_5bbcap_5rake_ante": () => import("./ranges/100bb_4_5bbcap_5rake_ante"),
  "40bb_ante": () => import("./ranges/40bb_ante"),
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
