import "./styles/base.css";
import "./styles/analyze.css";
import { CircleQuestionMark, createElement } from "lucide";
import { clearHandLogs, loadHandLogs, type HandLog } from "./handLog";
import { isMenuOpen, mountHeader } from "./header";
import { computeStats, type Counts, type Stats } from "./stats";
import { POSITIONS } from "./table";

/** 読み込みに失敗した場合は null */
function loadLogsOrNull(): HandLog[] | null {
  try {
    return loadHandLogs();
  } catch (e) {
    console.error("ハンド履歴を読み込めませんでした", e);
    return null;
  }
}

/** 計算に失敗した場合は null */
function statsOrNull(logs: readonly HandLog[] | null): Stats | null {
  if (logs === null) return null;
  try {
    return computeStats(logs);
  } catch (e) {
    console.error("スタッツを計算できませんでした", e);
    return null;
  }
}

const percent = (n: number, of: number): string => (of === 0 ? "-" : `${((n / of) * 100).toFixed(1)}%`);

const HELP_ICON = createElement(CircleQuestionMark, { width: 14, height: 14, "aria-hidden": "true" }).outerHTML;
const HANDS_HELP = "ブラインドチョップのハンドは、SB・BB の Hands に含まれません";

/** ホバー（またはフォーカス）で説明を出すヘルプアイコン */
function helpHtml(text: string): string {
  return `<span class="help" tabindex="0" aria-label="${text}">${HELP_ICON}<span class="tooltip" role="tooltip">${text}</span></span>`;
}

/** 1行目に Total（Hands は各ポジションの合計）、続けてポジション別。計算できない場合は "-" */
function statsHtml(stats: Stats | null): string {
  const row = (label: string, c: Counts | null, cls = "") =>
    c === null
      ? `<tr${cls}><th scope="row">${label}</th><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td></tr>`
      : `<tr${cls}><th scope="row">${label}</th><td>${c.opportunities}</td><td>${percent(c.vpip, c.opportunities)}</td><td>${percent(c.rfi, c.rfiOpportunities)}</td><td>${percent(c.coldCall, c.coldCallOpportunities)}</td><td>${percent(c.threeBet, c.threeBetOpportunities)}</td><td>${percent(c.foldToThreeBet, c.foldToThreeBetOpportunities)}</td><td>${percent(c.fourBet, c.fourBetOpportunities)}</td></tr>`;
  return `
    <div class="stats-scroll">
    <table class="stats-table">
      <thead><tr><th scope="col">Pos</th><th scope="col">Hands ${helpHtml(HANDS_HELP)}</th><th scope="col">VPIP</th><th scope="col">RFI</th><th scope="col">CC</th><th scope="col">3Bet</th><th scope="col">F3B</th><th scope="col">4Bet</th></tr></thead>
      <tbody>
        ${row("Total", stats?.total ?? null, ' class="total"')}
        ${POSITIONS.map((p) => row(p, stats?.byPosition[p] ?? null)).join("")}
      </tbody>
    </table>
    </div>`;
}

const initialLogs = loadLogsOrNull();
// 計算は重いので、モーダル開閉などの再描画のたびではなく、ログが変わったときだけ行う
const state: { logs: HandLog[] | null; stats: Stats | null; confirmingReset: boolean } = {
  logs: initialLogs,
  stats: statsOrNull(initialLogs),
  confirmingReset: false,
};

const app = document.querySelector<HTMLElement>("#app")!;

function confirmModalHtml(logs: readonly HandLog[] | null): string {
  const target = logs === null ? "保存されているハンドログ" : `${logs.length} ハンドのログ`;
  return `
    <div class="modal-backdrop" data-cancel-reset>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="reset-title">
        <p id="reset-title" class="modal-message">ハンドログをリセットしますか？<br />${target}が削除され、元に戻せません。</p>
        <div class="modal-actions">
          <button class="btn btn-skip" data-cancel-reset>キャンセル</button>
          <button class="btn btn-danger" data-confirm-reset>リセット</button>
        </div>
      </div>
    </div>`;
}

function render(): void {
  const { logs } = state;
  app.innerHTML = `
    <main class="analyze">
      <h2>Stats</h2>
      ${statsHtml(state.stats)}
      <button class="btn btn-danger reset-logs" data-open-reset>ハンドログをリセット</button>
    </main>
    ${state.confirmingReset ? confirmModalHtml(logs) : ""}`;
}

function setConfirming(confirming: boolean): void {
  state.confirmingReset = confirming;
  render();
}

function resetLogs(): void {
  clearHandLogs();
  state.logs = [];
  state.stats = statsOrNull([]);
  setConfirming(false);
}

app.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  if (el.closest("[data-open-reset]")) return setConfirming(true);
  if (el.closest("[data-confirm-reset]")) return resetLogs();
  // モーダル内側のクリックでは閉じない（背景とキャンセルボタンのみ）
  if (el.closest(".modal") && !el.closest("button[data-cancel-reset]")) return;
  if (el.closest("[data-cancel-reset]")) setConfirming(false);
});

document.addEventListener("keydown", (e) => {
  if (state.confirmingReset && !isMenuOpen() && e.key === "Escape") setConfirming(false);
});

mountHeader(document.querySelector<HTMLElement>("#header")!, "analyze");
render();
