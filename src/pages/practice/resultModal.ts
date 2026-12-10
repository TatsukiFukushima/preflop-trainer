import type { Evaluation } from "../../lib/evaluation";
import { evaluationOf, type HistoryItem } from "./history";
import { evaluationHtml } from "./historyModal";
import type { PracticeState } from "./state";

/**
 * ハンド全体の評価。ミスが1つでもあれば miss、それ以外で正解が1つでもあれば good、それ以外は best。
 * 評価できたアクションが1つも無ければ none
 */
export function overallEvaluation(evaluations: readonly Evaluation[]): Evaluation {
  const judged = evaluations.filter((e) => e !== "none");
  if (judged.length === 0) return "none";
  if (judged.includes("miss")) return "miss";
  if (judged.includes("good")) return "good";
  return "best";
}

/** ハンド終了時の結果（卓の上に重ねて表示）。各行のクリックで履歴モーダルを開く */
export function resultModalHtml(state: PracticeState, items: readonly HistoryItem[]): string {
  const evaluations = items.map((item) => evaluationOf(state.book, item));
  const rows = items
    .map(
      (item, i) => `
        <li data-history="${i}">
          ${evaluationHtml(evaluations[i]!, 22)}
          <span class="result-pos">${item.position}</span>
          <span class="result-hand">${item.handClass}</span>
          <span class="result-action">${item.action}</span>
        </li>`,
    )
    .join("");
  return `
    <div class="result-panel" role="dialog" aria-label="ハンドの結果">
      <button class="modal-close" data-close-result aria-label="閉じる">×</button>
      <div class="result-overall">${evaluationHtml(overallEvaluation(evaluations), 68)}</div>
      <ol class="result-list">${rows}</ol>
    </div>`;
}
