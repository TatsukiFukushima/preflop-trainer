import "../../styles/base.css";
import "../../styles/analyze.css";
import { isMenuOpen, mountHeader } from "../../components/header";
import { helpHtml } from "../../components/help";
import { modeSelectHtml } from "../../components/modeSelect";
import { parseModeId, type ModeId } from "../../constants/modes";
import type { HandLog } from "../../lib/handCodec";
import { POSITIONS } from "../../lib/table";
import { clearHandLogs, loadHandLogs } from "../../services/handLogs";
import { loadModeId, saveModeId } from "../../services/mode";
import { computeStats, type Counts, type Stats } from "./stats";

/** 読み込みに失敗した場合は null */
function loadLogsOrNull(mode: ModeId): HandLog[] | null {
  try {
    return loadHandLogs(mode);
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

const HANDS_HELP = "ブラインドチョップのハンドは、SB・BB の Hands に含まれません";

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

const initialMode = loadModeId();
const initialLogs = loadLogsOrNull(initialMode);
// 計算は重いので、モーダル開閉などの再描画のたびではなく、ログが変わったときだけ行う
const state: { mode: ModeId; logs: HandLog[] | null; stats: Stats | null; confirmingReset: boolean } = {
  mode: initialMode,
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
      ${modeSelectHtml(state.mode, "analyze-mode")}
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
  clearHandLogs(state.mode);
  state.logs = [];
  state.stats = statsOrNull([]);
  setConfirming(false);
}

function setMode(mode: ModeId): void {
  state.mode = mode;
  saveModeId(mode);
  state.logs = loadLogsOrNull(mode);
  state.stats = statsOrNull(state.logs);
  render();
}

app.addEventListener("change", (e) => {
  const el = e.target as HTMLSelectElement;
  if (el.id !== "mode-select") return;
  const mode = parseModeId(el.value);
  if (mode !== null) setMode(mode);
});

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
