import { rangeGridHtml } from "../../components/rangeGrid";
import type { RangeBook } from "../../lib/range";
import type { HistoryEntry } from "./history";
import { evaluationIconHtml } from "./reportView";

/** レンジ（非同期で読み込む） */
export type BookState = { status: "loading" } | { status: "ready"; book: RangeBook } | { status: "error" };

/** 一度に表示する件数（「さらに表示」で増やす） */
export const HISTORY_PAGE_SIZE = 50;

/**
 * 正解・ミスの履歴（新しい順に limit 件まで）。hand を選んでいればそのハンドのみ。
 * 計算できない場合は "-"
 */
export function historySectionHtml(entries: readonly HistoryEntry[] | null, hand: string | null, limit: number): string {
  const body = (() => {
    if (entries === null) return `<p class="history-empty">-</p>`;
    const filtered = hand === null ? entries : entries.filter((e) => e.hand === hand);
    if (filtered.length === 0) return `<p class="history-empty">正解・ミスの記録はありません</p>`;
    const rows = filtered
      .slice(0, limit)
      .map(
        (e) => `
          <li data-history-entry="${e.id}">
            <span class="history-eval eval-${e.evaluation}">${evaluationIconHtml(e.evaluation, 18)}</span>
            <span class="history-hand">${e.hand}</span>
            <span class="history-pos">${e.position}</span>
            <span class="history-action">${e.action}</span>
            <span class="history-context">${e.context}</span>
          </li>`,
      )
      .join("");
    const more =
      filtered.length > limit
        ? `<button type="button" class="btn history-more" data-history-more>さらに表示<span class="history-more-count">（${limit} / ${filtered.length}）</span></button>`
        : "";
    return `<ol class="history-list">${rows}</ol>${more}`;
  })();
  return `<div class="analyze-history"><h2>履歴</h2>${body}</div>`;
}

function rangeHtml(book: BookState, entry: HistoryEntry, rangeHand: string | null): string {
  switch (book.status) {
    case "loading":
      return `<p class="range-message">レンジを読み込み中…</p>`;
    case "error":
      return `<p class="range-message">レンジを読み込めませんでした</p>`;
    case "ready":
      return rangeGridHtml(book.book, entry.spot, rangeHand ?? entry.hand);
  }
}

/** 履歴をクリックしたときのモーダル（そのスポットの正解レンジ） */
export function historyModalHtml(entry: HistoryEntry, book: BookState, rangeHand: string | null): string {
  return `
    <div class="modal-backdrop" data-close-history>
      <div class="modal modal-history" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <button class="modal-close" data-close-history aria-label="閉じる">×</button>
        <p id="history-title" class="history-modal-title">${entry.hand} ${entry.position}</p>
        <p class="history-modal-context">${entry.context}</p>
        <p class="history-modal-label"><span class="history-eval eval-${entry.evaluation}">${evaluationIconHtml(entry.evaluation, 32)}</span>${entry.action}</p>
        ${rangeHtml(book, entry, rangeHand)}
      </div>
    </div>`;
}
