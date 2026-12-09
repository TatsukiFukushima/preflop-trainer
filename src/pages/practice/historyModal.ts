import { Check, CheckCheck, CircleExclamationPoint, createElement, type IconNode } from "lucide";
import { rangeGridHtml } from "../../components/rangeGrid";
import type { Evaluation } from "../../lib/evaluation";
import { evaluationOf, type HistoryItem } from "./history";
import type { PracticeState } from "./state";

const evalIcon = (icon: IconNode) => createElement(icon, { width: 36, height: 36, "stroke-width": 2.5, "aria-hidden": "true" }).outerHTML;
const EVALUATION_MARK: Record<Evaluation, { cls: string; icon: string; label: string }> = {
  best: { cls: "eval-best", icon: evalIcon(CheckCheck), label: "大正解" },
  good: { cls: "eval-good", icon: evalIcon(Check), label: "正解" },
  miss: { cls: "eval-miss", icon: evalIcon(CircleExclamationPoint), label: "ミス" },
  none: { cls: "eval-none", icon: "-", label: "評価なし" },
};

function evaluationHtml(evaluation: Evaluation): string {
  const { cls, icon, label } = EVALUATION_MARK[evaluation];
  return `<span class="eval-mark ${cls}" role="img" aria-label="${label}">${icon}</span>`;
}

function rangeSectionHtml(state: PracticeState, item: HistoryItem): string {
  switch (state.book.status) {
    case "loading":
      return `<p class="range-message">レンジを読み込み中…</p>`;
    case "error":
      return `<p class="range-message">レンジを読み込めませんでした</p>`;
    case "ready":
      return rangeGridHtml(state.book.book, item.spot, state.rangeHand ?? item.handClass);
  }
}

/** 履歴をクリックしたときのモーダル（評価とその時点の正解レンジ） */
export function historyModalHtml(state: PracticeState, item: HistoryItem): string {
  return `
    <div class="modal-backdrop" data-close-modal>
      <div class="modal modal-history" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <button class="modal-close" data-close-modal aria-label="閉じる">×</button>
        <p id="history-title" class="history-title">${item.position} ${item.handClass}</p>
        <p class="history-label">${evaluationHtml(evaluationOf(state.book, item))}${item.action}</p>
        ${rangeSectionHtml(state, item)}
      </div>
    </div>`;
}
