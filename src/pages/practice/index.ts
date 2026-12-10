import "../../styles/base.css";
import "../../styles/practice.css";
import { isMenuOpen, mountHeader } from "../../components/header";
import { allowsBlindChop, parseModeId, type ModeId } from "../../constants/modes";
import { encodeHand, type HandLog } from "../../lib/handCodec";
import { loadRangeBook } from "../../lib/range";
import { applyAction, initHand, legalActions, type Action, type HandState, type Rules } from "../../lib/table";
import { loadHandLogs, saveHandLogs } from "../../services/handLogs";
import { loadModeId, saveModeId } from "../../services/mode";
import { loadDiceMode, loadRules, saveDiceMode, saveRules } from "../../services/practiceSettings";
import { actionLines, evaluationOf } from "./history";
import type { PracticeState } from "./state";
import { practiceHtml } from "./tableView";

/** 読み込みに失敗した場合は null（既存データを上書きしないよう保存も止める） */
function loadLogsOrNull(mode: ModeId): HandLog[] | null {
  try {
    return loadHandLogs(mode);
  } catch (e) {
    console.error("ハンド履歴を読み込めなかったため、このモードでは履歴を保存しません", e);
    return null;
  }
}

const initialMode = loadModeId();

const state: PracticeState = {
  hand: initHand(),
  selected: null,
  rangeHand: null,
  rules: loadRules(),
  mode: initialMode,
  logs: loadLogsOrNull(initialMode),
  book: { status: "loading" },
  peeked: false,
  resultClosed: false,
  diceMode: loadDiceMode(),
  dice: null,
  diceLog: [],
};
rollDice();

const KEY_TO_ACTION: Record<string, Action> = { r: "raise", c: "call", x: "check", f: "fold" };

const app = document.querySelector<HTMLDivElement>("#app")!;

function render(): void {
  app.innerHTML = practiceHtml(state, actionLines(state.hand, state.diceLog));

  // 履歴が見切れる場合のみ、最新（右端）が見えるようにスクロール
  const history = app.querySelector<HTMLElement>(".hand-history");
  if (history && history.scrollWidth > history.clientWidth) {
    history.scrollLeft = history.scrollWidth - history.clientWidth;
  }
}

function loadBook(mode: ModeId): void {
  state.book = { status: "loading" };
  loadRangeBook(mode).then(
    (book) => {
      // 読み込み中にモードが切り替わっていたら捨てる
      if (state.mode !== mode) return;
      state.book = { status: "ready", book };
      if (state.selected !== null) render();
    },
    (e: unknown) => {
      if (state.mode !== mode) return;
      console.error("レンジを読み込めませんでした", e);
      state.book = { status: "error" };
      if (state.selected !== null) render();
    },
  );
}

function recordHand(hand: HandState): void {
  if (state.logs === null) return;
  // ハンド終了後なので、履歴はすべてアクション済み（手番の「??」は無い）
  const evaluations = actionLines(hand, state.diceLog).map((item) => evaluationOf(state.book, item));
  const logs = [...state.logs, encodeHand(hand, evaluations)];
  try {
    saveHandLogs(state.mode, logs);
    state.logs = logs;
  } catch (e) {
    console.error(e);
  }
}

function choose(action: Action): void {
  if (!legalActions(state.hand).includes(action)) return;
  state.diceLog = [...state.diceLog, state.diceMode ? state.dice : null];
  state.hand = applyAction(state.hand, action, effectiveRules());
  rollDice();
  render();
}

/** 選択中のモードで実際に使うルール（チョップ不可のモードでは、保存済みの設定は残したまま OFF にする） */
function effectiveRules(): Rules {
  return allowsBlindChop(state.mode) ? state.rules : { ...state.rules, blindChop: false };
}

function setBlindChop(enabled: boolean): void {
  state.rules = { ...state.rules, blindChop: enabled };
  saveRules(state.rules);
  render();
}

/** モードを切り替え、そのモードの履歴を読み込んで新しいハンドを配る（途中のハンドは保存しない） */
function setMode(mode: ModeId): void {
  state.mode = mode;
  saveModeId(mode);
  state.logs = loadLogsOrNull(mode);
  loadBook(mode);
  dealNewHand();
  render();
}

function dealNewHand(): void {
  state.hand = initHand();
  state.peeked = false;
  state.resultClosed = false;
  state.diceLog = [];
  rollDice();
}

/**
 * 今の手番の乱数（0〜99）を出す。ハンド終了後は null。
 * モードの ON/OFF に関係なく手番ごとに決めておき、表示だけを切り替える（切り替え直しで振り直せないように）
 */
function rollDice(): void {
  state.dice = state.hand.toAct !== null ? Math.floor(Math.random() * 100) : null;
}

function toggleDiceMode(): void {
  state.diceMode = !state.diceMode;
  saveDiceMode(state.diceMode);
  render();
}

/** 終了したハンドを（save なら保存して）次のハンドへ。プレイ中に回答を見たハンドは保存しない */
function next(save: boolean): void {
  if (state.hand.toAct !== null) return;
  if (save && !state.peeked) recordHand(state.hand);
  dealNewHand();
  render();
}

function openModal(index: number): void {
  // 手番の人（まだアクションしていない）の履歴を開いたら、回答を見たものとする
  if (actionLines(state.hand, state.diceLog)[index]?.current) state.peeked = true;
  state.selected = index;
  state.rangeHand = null;
  render();
}

function closeResult(): void {
  state.resultClosed = true;
  render();
}

function closeModal(): void {
  state.selected = null;
  state.rangeHand = null;
  render();
}

/** レンジ表で頻度を表示するハンドを切り替える */
function selectRangeHand(hand: string): void {
  state.rangeHand = hand;
  render();
}

app.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  const rangeCell = el.closest<HTMLElement>("[data-range-hand]");
  if (rangeCell) return selectRangeHand(rangeCell.dataset.rangeHand!);
  // ボタン内のヘルプアイコンは説明を出すだけ（ボタンを押したことにしない）
  if (el.closest(".help")) return;
  // モーダル内側のクリックでは閉じない（背景と×ボタンのみ）
  if (el.closest(".modal") && !el.closest(".modal-close")) return;
  if (el.closest("[data-close-modal]")) return closeModal();
  if (el.closest("[data-close-result]")) return closeResult();

  if (el.closest("[data-dice]")) return toggleDiceMode();

  const historyItem = el.closest<HTMLElement>("[data-history]");
  if (historyItem) return openModal(Number(historyItem.dataset.history));

  const target = el.closest<HTMLElement>("[data-action], [data-next]");
  if (!target) return;
  if (target.dataset.next !== undefined) next(target.dataset.next === "save");
  else choose(target.dataset.action as Action);
});

app.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "blind-chop") setBlindChop(el.checked);
  if (el.id === "mode-select") {
    const mode = parseModeId(el.value);
    if (mode !== null) setMode(mode);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  // プルダウン操作中（矢印キーや文字キーでの選択）はショートカット無効
  if (e.target instanceof HTMLSelectElement) return;
  // メニュー表示中はショートカット無効（Esc で閉じる処理はヘッダー側）
  if (isMenuOpen()) return;
  // モーダル表示中は Esc で閉じるのみ（アクションのショートカットは無効）
  if (state.selected !== null) {
    if (e.key === "Escape") closeModal();
    return;
  }
  const done = state.hand.toAct === null;
  if (e.key === "Escape" && done && !state.resultClosed) return closeResult();
  const action = KEY_TO_ACTION[e.key.toLowerCase()];
  if (action && !done) choose(action);
  else if ((e.key === " " || e.key === "Enter") && done) {
    e.preventDefault();
    next(true); // 回答を見たハンドは next 側で保存せずに進む
  }
});

mountHeader(document.querySelector<HTMLElement>("#header")!, "practice");
loadBook(state.mode);
render();
