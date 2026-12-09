import { RANKS } from "../lib/cards";
import { strategyFor, type RangeBook, type Strategy } from "../lib/range";

/** 表示順（左から）と表示名。CSS の色は .freq-<key> */
const SEGMENTS = [
  { key: "raise", label: "Raise" },
  { key: "call", label: "Call" },
  { key: "check", label: "Check" },
  { key: "fold", label: "Fold" },
] as const satisfies readonly { key: keyof Strategy; label: string }[];

/** 13×13 の並びでのハンド。対角線がペア、右上がスーテッド、左下がオフスート */
function gridHand(row: number, col: number): string {
  const hi = RANKS[Math.min(row, col)]!;
  const lo = RANKS[Math.max(row, col)]!;
  if (row === col) return `${hi}${lo}`;
  return `${hi}${lo}${row < col ? "s" : "o"}`;
}

const percent = (f: number) => `${Math.round(f * 1000) / 10}%`;

/** 頻度に応じて左から色を塗り分ける背景 */
function cellBackground(s: Strategy): string {
  let start = 0;
  const stops = SEGMENTS.flatMap(({ key }) => {
    const f = s[key];
    if (f <= 0) return [];
    const end = start + f;
    const stop = `var(--freq-${key}) ${percent(start)} ${percent(end)}`;
    start = end;
    return [stop];
  });
  return stops.length === 0 ? "transparent" : `linear-gradient(to right, ${stops.join(", ")})`;
}

/** そのハンドの頻度（0 のアクションは省く）。例: "Raise 70% / Fold 30%" */
function strategySummary(s: Strategy): string {
  return SEGMENTS.filter(({ key }) => s[key] > 0)
    .map(({ key, label }) => `${label} ${percent(s[key])}`)
    .join(" / ");
}

/**
 * スポットのレンジ表。hand のマスを強調し、その頻度を上に出す。
 * レンジ未登録のスポットならその旨のメッセージ
 */
export function rangeGridHtml(book: RangeBook, spot: string, hand: string): string {
  const own = strategyFor(book, spot, hand);
  if (own === null) return `<p class="range-message">このスポットのレンジは未登録です</p>`;

  const cells = RANKS.flatMap((_, row) =>
    RANKS.map((_, col) => {
      const h = gridHand(row, col);
      const s = strategyFor(book, spot, h)!;
      const cls = ["range-cell", h === hand && "is-hand"].filter(Boolean).join(" ");
      return `<div class="${cls}" data-range-hand="${h}" style="background: ${cellBackground(s)}">${h}</div>`;
    }),
  ).join("");

  return `
    <div class="range">
      <p class="range-own">${hand}: ${strategySummary(own)}</p>
      <div class="range-bar" style="background: ${cellBackground(own)}"></div>
      <div class="range-grid">${cells}</div>
    </div>`;
}
