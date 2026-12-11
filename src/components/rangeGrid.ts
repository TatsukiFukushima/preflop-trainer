import "../styles/rangeGrid.css";
import { reachFor, strategyFor, type RangeBook, type Strategy } from "../lib/range";
import { handGridHtml } from "./handGrid";

/** 表示順（左から）と表示名。CSS の色は .freq-<key> */
const SEGMENTS = [
  { key: "raise", label: "Raise" },
  { key: "call", label: "Call" },
  { key: "check", label: "Check" },
  { key: "fold", label: "Fold" },
] as const satisfies readonly { key: keyof Strategy; label: string }[];

const percent = (f: number) => `${Math.round(f * 1000) / 10}%`;

/**
 * 頻度に応じて左から色を塗り分ける背景。
 * reach（そのスポットに来る頻度）があれば、マスの下から reach の割合だけを塗る
 */
function cellBackground(s: Strategy, reach: number | null = null): string {
  let start = 0;
  const stops = SEGMENTS.flatMap(({ key }) => {
    const f = s[key];
    if (f <= 0) return [];
    const end = start + f;
    const stop = `var(--freq-${key}) ${percent(start)} ${percent(end)}`;
    start = end;
    return [stop];
  });
  if (stops.length === 0 || reach === 0) return "transparent";
  const gradient = `linear-gradient(to right, ${stops.join(", ")})`;
  // 全部来る（1）場合はサイズ指定をしない
  if (reach === null || reach >= 1) return gradient;
  // 塗る高さが端数だと上端の 1px が半透明に描かれ、明るい赤だけが 1px 上まで塗られて見えるため、
  // 対応ブラウザでは高さを 1px 単位に丸める（handGrid の style="background: ..." の後ろに続けて書く）
  const height = percent(reach);
  return `${gradient} left bottom / 100% ${height} no-repeat; background-size: 100% round(${height}, 1px)`;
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

  return `
    <div class="range">
      <p class="range-own">${hand}: ${strategySummary(own)}</p>
      <div class="range-bar" style="background: ${cellBackground(own)}"></div>
      ${handGridHtml(hand, (h) => cellBackground(strategyFor(book, spot, h)!, reachFor(book, spot, h)))}
    </div>`;
}
