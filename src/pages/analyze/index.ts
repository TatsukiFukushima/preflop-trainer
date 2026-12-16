import "../../styles/base.css";
import "../../styles/analyze.css";
import { isMenuOpen, mountHeader } from "../../components/header";
import { helpHtml } from "../../components/help";
import { modeSelectHtml } from "../../components/modeSelect";
import { parseModeId, type ModeId } from "../../constants/modes";
import type { HandLog } from "../../lib/handCodec";
import { loadRangeBook } from "../../lib/range";
import { POSITIONS } from "../../lib/table";
import { clearHandLogs, loadHandLogs } from "../../services/handLogs";
import { clearSavedReview, loadSavedReview, requestReview, saveReview, type SavedReview } from "../../services/aiReview";
import { loadModeId, saveModeId } from "../../services/mode";
import { computeHistory, type HistoryEntry } from "./history";
import { HISTORY_PAGE_SIZE, historyModalHtml, historySectionHtml, type BookState } from "./historyView";
import { computeReport, type Report } from "./report";
import { REPORT_HELP, reportHtml } from "./reportView";
import { hideUnneededReviewToggle, reviewHtml, type ReviewRequest } from "./reviewView";
import { computeReviewSummary, reviewText, type ReviewSummary } from "./spotReview";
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

/** 読み込みに失敗した場合は null */
function savedReviewOrNull(mode: ModeId): SavedReview | null {
  try {
    return loadSavedReview(mode);
  } catch (e) {
    console.error("保存したレビューを読み込めませんでした", e);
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

/** 計算に失敗した場合は null */
function historyOrNull(logs: readonly HandLog[] | null): HistoryEntry[] | null {
  if (logs === null) return null;
  try {
    return computeHistory(logs);
  } catch (e) {
    console.error("履歴を作れませんでした", e);
    return null;
  }
}

type Tab = "review" | "stats" | "report";

const initialMode = loadModeId();
const initialLogs = loadLogsOrNull(initialMode);
// 計算は重いので、モーダル開閉などの再描画のたびではなく、ログが変わったときだけ行う
const state: {
  mode: ModeId;
  logs: HandLog[] | null;
  stats: Stats | null;
  report: Report | null;
  reportHand: string | null;
  history: HistoryEntry[] | null;
  historyLimit: number;
  openedEntry: HistoryEntry | null;
  modalRangeHand: string | null;
  book: BookState;
  tab: Tab;
  savedReview: SavedReview | null;
  reviewRequest: ReviewRequest;
  reviewExpanded: boolean;
  confirmingReset: boolean;
} = {
  mode: initialMode,
  logs: initialLogs,
  stats: statsOrNull(initialLogs),
  report: reportOrNull(initialLogs),
  /** レポートで選んだハンド。null なら全ハンドの合計を表示 */
  reportHand: null,
  history: historyOrNull(initialLogs),
  /** 履歴の表示件数 */
  historyLimit: HISTORY_PAGE_SIZE,
  /** モーダルで開いている履歴 */
  openedEntry: null,
  /** モーダルのレンジ表で選んだハンド。null なら開いた履歴のハンド */
  modalRangeHand: null,
  book: { status: "loading" },
  /** スマホ幅で表示するタブ（PC 幅では両方を縦に並べるため使わない） */
  tab: "stats",
  /** そのモードで最後に生成した AI レビュー（未生成・読み込み失敗時は null） */
  savedReview: savedReviewOrNull(initialMode),
  reviewRequest: { status: "idle" },
  /** レビューの文章を全部表示しているか */
  reviewExpanded: false,
  confirmingReset: false,
};

/** ログが変わったら呼ぶ（スタッツとレポートを計算し直す） */
function setLogs(logs: HandLog[] | null): void {
  state.logs = logs;
  state.stats = statsOrNull(logs);
  state.report = reportOrNull(logs);
  state.history = historyOrNull(logs);
  state.historyLimit = HISTORY_PAGE_SIZE;
  state.openedEntry = null;
  reviewRequestId++;
  state.savedReview = savedReviewOrNull(state.mode);
  state.reviewRequest = { status: "idle" };
  state.reviewExpanded = false;
}

function loadBook(mode: ModeId): void {
  state.book = { status: "loading" };
  loadRangeBook(mode).then(
    (book) => {
      // 読み込み中にモードが切り替わっていたら捨てる
      if (state.mode !== mode) return;
      state.book = { status: "ready", book };
      if (state.openedEntry !== null) render();
    },
    (e: unknown) => {
      if (state.mode !== mode) return;
      console.error("レンジを読み込めませんでした", e);
      state.book = { status: "error" };
      if (state.openedEntry !== null) render();
    },
  );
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
      <div class="analyze-tabs" role="tablist">${tabButton("stats", "Stats")}${tabButton("report", "Report")}${tabButton("review", "Review")}</div>
      ${section("review", "Review", reviewHtml({ saved: state.savedReview, request: state.reviewRequest, expanded: state.reviewExpanded }))}
      ${section("stats", "Stats", statsHtml(state.stats))}
      ${section("report", `Report ${helpHtml(REPORT_HELP)}`, reportHtml(state.report, state.reportHand) + historySectionHtml(state.history, state.reportHand, state.historyLimit))}
      <button class="btn btn-danger reset-logs" data-open-reset>ハンドログをリセット</button>
    </main>
    ${state.confirmingReset ? confirmModalHtml(logs) : ""}
    ${state.openedEntry ? historyModalHtml(state.openedEntry, state.book, state.modalRangeHand) : ""}`;
  hideUnneededReviewToggle(app);
}

/** レポートのハンドを選ぶ。選択中のハンドをもう一度選ぶと解除（全ハンドの合計に戻る） */
function toggleReportHand(hand: string): void {
  state.reportHand = state.reportHand === hand ? null : hand;
  state.historyLimit = HISTORY_PAGE_SIZE;
  render();
}

/** 計算に失敗した場合は null */
function reviewSummaryOrNull(logs: readonly HandLog[] | null): ReviewSummary | null {
  if (logs === null) return null;
  try {
    return computeReviewSummary(logs);
  } catch (e) {
    console.error("レビュー用の集計ができませんでした", e);
    return null;
  }
}

/** 生成中にモードの切り替えやリセットがあったら、古い結果を捨てるための番号 */
let reviewRequestId = 0;

/** 集計して AI にレビューを依頼し、結果をモードごとに保存する */
async function refreshReview(): Promise<void> {
  if (state.reviewRequest.status === "loading") return;
  const summary = reviewSummaryOrNull(state.logs);
  if (summary === null) {
    state.reviewRequest = { status: "error", message: "集計できませんでした" };
    return render();
  }
  if (reviewText(summary) === "") {
    state.reviewRequest = { status: "error", message: "レビューできる判断がまだありません" };
    return render();
  }
  const id = ++reviewRequestId;
  const mode = state.mode;
  state.reviewRequest = { status: "loading" };
  render();
  try {
    const text = await requestReview(summary);
    if (id !== reviewRequestId) return;
    const review = { text, updatedAt: new Date() };
    state.savedReview = review;
    // 新しいレビューは全文を読めるよう、開いた状態で出す
    state.reviewExpanded = true;
    state.reviewRequest = { status: "idle" };
    try {
      saveReview(mode, review);
    } catch (e) {
      console.error("レビューを保存できませんでした", e);
      state.reviewRequest = { status: "error", message: "レビューを保存できませんでした（次に開いたときは表示されません）" };
    }
  } catch (e) {
    if (id !== reviewRequestId) return;
    console.error("レビューを生成できませんでした", e);
    state.reviewRequest = { status: "error", message: e instanceof Error ? e.message : "レビューを生成できませんでした" };
  }
  render();
}

function setTab(tab: Tab): void {
  state.tab = tab;
  render();
}

function openEntry(id: string): void {
  state.openedEntry = state.history?.find((e) => e.id === id) ?? null;
  state.modalRangeHand = null;
  render();
}

function closeEntry(): void {
  state.openedEntry = null;
  state.modalRangeHand = null;
  render();
}

function showMoreHistory(): void {
  state.historyLimit += HISTORY_PAGE_SIZE;
  render();
}

function setConfirming(confirming: boolean): void {
  state.confirmingReset = confirming;
  render();
}

function resetLogs(): void {
  clearHandLogs(state.mode);
  clearSavedReview(state.mode);
  setLogs([]);
  setConfirming(false);
}

function setMode(mode: ModeId): void {
  state.mode = mode;
  saveModeId(mode);
  setLogs(loadLogsOrNull(mode));
  loadBook(mode);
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
  // 履歴のモーダル表示中：レンジ表のマスで表示するハンドを切り替え、背景と×で閉じる
  if (state.openedEntry !== null) {
    const modalCell = el.closest<HTMLElement>(".modal [data-range-hand]");
    if (modalCell) {
      state.modalRangeHand = modalCell.dataset.rangeHand!;
      return render();
    }
    if (el.closest(".modal") && !el.closest(".modal-close")) return;
    if (el.closest("[data-close-history]")) closeEntry();
    return;
  }
  const tab = el.closest<HTMLElement>("[data-tab]");
  if (tab) return setTab(tab.dataset.tab as Tab);
  const cell = el.closest<HTMLElement>("[data-range-hand]");
  if (cell) return toggleReportHand(cell.dataset.rangeHand!);
  const entry = el.closest<HTMLElement>("[data-history-entry]");
  if (entry) return openEntry(entry.dataset.historyEntry!);
  if (el.closest("[data-history-more]")) return showMoreHistory();
  if (el.closest("[data-refresh-review]")) return void refreshReview();
  if (el.closest("[data-toggle-review]")) {
    state.reviewExpanded = !state.reviewExpanded;
    return render();
  }
  if (el.closest("[data-open-reset]")) return setConfirming(true);
  if (el.closest("[data-confirm-reset]")) return resetLogs();
  // モーダル内側のクリックでは閉じない（背景とキャンセルボタンのみ）
  if (el.closest(".modal") && !el.closest("button[data-cancel-reset]")) return;
  if (el.closest("[data-cancel-reset]")) setConfirming(false);
});

// レンジ表の外をクリックしたら、ハンドの選択を解除する（全ハンドの合計に戻る）。
// マスのクリックは上の app のリスナーで処理済み（再描画で外れた要素も closest で辿れる）。
// 絞り込み中の履歴の操作と、モーダルの操作（閉じたときの背景のクリックも含む）では解除しない
document.addEventListener("click", (e) => {
  if (state.reportHand === null || state.confirmingReset || state.openedEntry !== null) return;
  if ((e.target as HTMLElement).closest(".range-grid, .analyze-history, .modal-backdrop")) return;
  state.reportHand = null;
  render();
});

document.addEventListener("keydown", (e) => {
  if (isMenuOpen() || e.key !== "Escape") return;
  if (state.openedEntry !== null) closeEntry();
  else if (state.confirmingReset) setConfirming(false);
});

mountHeader(document.querySelector<HTMLElement>("#header")!, "analyze");
loadBook(state.mode);
render();
