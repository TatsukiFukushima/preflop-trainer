/**
 * コンボ単位のレンジ（"AsKs,[18%]2d2c[/18%],..."）を、このアプリの形式（"AA:1,AKs:1,22:0.18,..."）に変換する。
 * scripts/convert-range.mjs から Node で直接読み込むため、他のファイルを import しない
 */

const RANKS = "AKQJT98765432";
const SUITS = "shdc";

/** 1ハンドあたりのコンボ数 */
const COMBOS = { pair: 6, suited: 4, offsuit: 12 } as const;

/** 出力する頻度の小数点以下の桁数 */
const DIGITS = 4;

/** "AsKd" → "AKo"（ランクの並びはどちらが先でもよい）。不正なら例外 */
function handClassOf(combo: string): string {
  const [r1, s1, r2, s2] = combo;
  const ok = (r: string | undefined, s: string | undefined) => r !== undefined && s !== undefined && RANKS.includes(r) && SUITS.includes(s);
  if (combo.length !== 4 || !ok(r1, s1) || !ok(r2, s2)) throw new Error(`コンボの形式が不正です: "${combo}"`);
  if (r1 === r2 && s1 === s2) throw new Error(`同じカードが2枚あります: "${combo}"`);
  const [hi, lo] = RANKS.indexOf(r1!) <= RANKS.indexOf(r2!) ? [r1!, r2!] : [r2!, r1!];
  if (hi === lo) return `${hi}${lo}`;
  return `${hi}${lo}${s1 === s2 ? "s" : "o"}`;
}

function comboCount(hand: string): number {
  if (hand.length === 2) return COMBOS.pair;
  return hand.endsWith("s") ? COMBOS.suited : COMBOS.offsuit;
}

/** 同じコンボは、カードの順番が違っても同じキーにする（"KdAs" と "AsKd"） */
function comboKey(combo: string): string {
  const a = combo.slice(0, 2);
  const b = combo.slice(2, 4);
  return a < b ? a + b : b + a;
}

/** 1つの要素: "AsKs"（100%）または "[18%]2d2c[/18%]" */
const TOKEN = /^(?:\[(\d+(?:\.\d+)?)%\]([2-9TJQKA][shdc][2-9TJQKA][shdc])\[\/\1%\]|([2-9TJQKA][shdc][2-9TJQKA][shdc]))$/;

/** 表示順（AA, AKs, AQs, ..., AKo, KK, ...） */
const HAND_ORDER: readonly string[] = [...RANKS].flatMap((r1, row) =>
  [...RANKS].map((r2, col) => {
    if (row === col) return `${r1}${r2}`;
    return row < col ? `${r1}${r2}s` : `${r2}${r1}o`;
  }),
);

/**
 * コンボ単位のレンジを変換する。各ハンドの頻度 = そのハンドの全コンボの頻度の平均（書かれていないコンボは 0）。
 * 頻度 0 のハンドは出力しない
 */
export function convertComboRange(text: string): string {
  const comboFreq = new Map<string, number>();
  for (const raw of text.split(",")) {
    const token = raw.trim();
    if (token === "") continue;
    const m = TOKEN.exec(token);
    if (m === null) throw new Error(`読み取れない要素です: "${token}"`);
    const combo = m[2] ?? m[3]!;
    const freq = m[1] === undefined ? 1 : Number(m[1]) / 100;
    if (freq > 1) throw new Error(`頻度が 100% を超えています: "${token}"`);
    handClassOf(combo); // 形式チェック
    const key = comboKey(combo);
    if (comboFreq.has(key)) throw new Error(`コンボが重複しています: "${token}"`);
    comboFreq.set(key, freq);
  }

  const totals = new Map<string, number>();
  for (const [combo, freq] of comboFreq) {
    const hand = handClassOf(combo);
    totals.set(hand, (totals.get(hand) ?? 0) + freq);
  }

  return HAND_ORDER.flatMap((hand) => {
    const total = totals.get(hand);
    if (total === undefined) return [];
    const freq = Math.round((total / comboCount(hand)) * 10 ** DIGITS) / 10 ** DIGITS;
    return freq > 0 ? [`${hand}:${freq}`] : [];
  }).join(",");
}
