import "../styles/handGrid.css";
import { RANKS } from "../lib/cards";

/** 13×13 の並びでのハンド。対角線がペア、右上がスーテッド、左下がオフスート */
function gridHand(row: number, col: number): string {
  const hi = RANKS[Math.min(row, col)]!;
  const lo = RANKS[Math.max(row, col)]!;
  if (row === col) return `${hi}${lo}`;
  return `${hi}${lo}${row < col ? "s" : "o"}`;
}

/** 表示順（左上から右下へ）の全 169 ハンド */
export const GRID_HANDS: readonly string[] = RANKS.flatMap((_, row) => RANKS.map((_, col) => gridHand(row, col)));

/**
 * 13×13 のハンド表。各マスは background(hand) で塗り、selected のマスを強調する。
 * マスには data-range-hand 属性が付くので、クリックで選択を切り替えられる
 */
export function handGridHtml(selected: string | null, background: (hand: string) => string): string {
  const cells = GRID_HANDS.map((h) => {
    const cls = ["range-cell", h === selected && "is-hand"].filter(Boolean).join(" ");
    return `<div class="${cls}" data-range-hand="${h}" style="background: ${background(h)}">${h}</div>`;
  }).join("");
  return `<div class="range-grid">${cells}</div>`;
}
