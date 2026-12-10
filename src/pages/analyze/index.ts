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
import { computeReport, type Report } from "./report";
import { reportHtml } from "./reportView";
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

/** 計算に失敗した場合は null */
function reportOrNull(logs: readonly HandLog[] | null): Report | null {
  if (logs === null) return null;
  try {
    return computeReport(logs);
  } catch (e) {
    console.error("レポートを計算できませんでした", e);
    return null;
  }
}

type Tab = "stats" | "report";

const initialMode = loadModeId();
const initialLogs = loadLogsOrNull(initialMode);
// 計算は重いので、モーダル開閉などの再描画のたびではなく、ログが変わったときだけ行う
const state: {
  mode: ModeId;
  logs: HandLog[] | null;
  stats: Stats | null;
  report: Report | null;
  reportHand: string | null;
  tab: Tab;
  confirmingReset: boolean;
} = {
  mode: initialMode,
  logs: initialLogs,
  stats: statsOrNull(initialLogs),
  report: reportOrNull(initialLogs),
  /** レポートで選んだハンド。null なら全ハンドの合計を表示 */
  reportHand: null,
  /** スマホ幅で表示するタブ（PC 幅では両方を縦に並べるため使わない） */
  tab: "stats",
  confirmingReset: false,
};

/** ログが変わったら呼ぶ（スタッツとレポートを計算し直す） */
function setLogs(logs: HandLog[] | null): void {
  state.logs = logs;
  state.stats = statsOrNull(logs);
  state.report = reportOrNull(logs);
}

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
  const { logs, tab } = state;
  const tabButton = (t: Tab, label: string) =>
    `<button type="button" class="analyze-tab${tab === t ? " is-active" : ""}" role="tab" aria-selected="${tab === t}" data-tab="${t}">${label}</button>`;
  const section = (t: Tab, title: string, body: string) =>
    `<section class="analyze-section${tab === t ? " is-active" : ""}" role="tabpanel"><h2>${title}</h2>${body}</section>`;
  app.innerHTML = `
    <main class="analyze">
      ${modeSelectHtml(state.mode, "analyze-mode")}
      <div class="analyze-tabs" role="tablist">${tabButton("stats", "Stats")}${tabButton("report", "Report")}</div>
      ${section("stats", "Stats", statsHtml(state.stats))}
      ${section("report", "Report", reportHtml(state.report, state.reportHand))}
      <button class="btn btn-danger reset-logs" data-open-reset>ハンドログをリセット</button>
    </main>
    ${state.confirmingReset ? confirmModalHtml(logs) : ""}`;
}

/** レポートのハンドを選ぶ。選択中のハンドをもう一度選ぶと解除（全ハンドの合計に戻る） */
function toggleReportHand(hand: string): void {
  state.reportHand = state.reportHand === hand ? null : hand;
  render();
}

function setTab(tab: Tab): void {
  state.tab = tab;
  render();
}

function setConfirming(confirming: boolean): void {
  state.confirmingReset = confirming;
  render();
}

function resetLogs(): void {
  clearHandLogs(state.mode);
  setLogs([]);
  setConfirming(false);
}

function setMode(mode: ModeId): void {
  state.mode = mode;
  saveModeId(mode);
  setLogs(loadLogsOrNull(mode));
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
  const tab = el.closest<HTMLElement>("[data-tab]");
  if (tab) return setTab(tab.dataset.tab as Tab);
  const cell = el.closest<HTMLElement>("[data-range-hand]");
  if (cell) return toggleReportHand(cell.dataset.rangeHand!);
  if (el.closest("[data-open-reset]")) return setConfirming(true);
  if (el.closest("[data-confirm-reset]")) return resetLogs();
  // モーダル内側のクリックでは閉じない（背景とキャンセルボタンのみ）
  if (el.closest(".modal") && !el.closest("button[data-cancel-reset]")) return;
  if (el.closest("[data-cancel-reset]")) setConfirming(false);
});

// レンジ表の外をクリックしたら、ハンドの選択を解除する（全ハンドの合計に戻る）。
// マスのクリックは上の app のリスナーで処理済み（再描画で外れた要素も closest で辿れる）
document.addEventListener("click", (e) => {
  if (state.reportHand === null || state.confirmingReset) return;
  if ((e.target as HTMLElement).closest(".range-grid")) return;
  state.reportHand = null;
  render();
});

document.addEventListener("keydown", (e) => {
  if (state.confirmingReset && !isMenuOpen() && e.key === "Escape") setConfirming(false);
});

mountHeader(document.querySelector<HTMLElement>("#header")!, "analyze");
render();
