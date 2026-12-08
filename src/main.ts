import "./styles/base.css";
import "./styles/practice.css";
import { suitOf, rankOf, type Card } from "./cards";
import { toHandClass } from "./hand";
import { encodeActions, encodeHand, loadHandLogs, saveHandLogs, type HandLog } from "./handLog";
import { isMenuOpen, mountHeader } from "./header";
import { helpHtml } from "./help";
import { allowsBlindChop, loadModeId, modeSelectHtml, parseModeId, saveModeId, type ModeId } from "./mode";
import { loadRangeBook, strategyFor, type RangeBook } from "./range";
import { rangeGridHtml } from "./rangeGrid";
import {
  applyAction,
  initHand,
  legalActions,
  previewLabel,
  previewAction,
  actionLabel,
  type Position,
  type Action,
  type ActionRecord,
  type HandState,
  type Rules,
} from "./table";

const RULES_STORAGE_KEY = "preflop-trainer:rules";
const DEFAULT_RULES: Rules = { blindChop: false };

function loadRules(): Rules {
  const raw = localStorage.getItem(RULES_STORAGE_KEY);
  if (raw === null) return DEFAULT_RULES;
  try {
    return { ...DEFAULT_RULES, ...(JSON.parse(raw) as Partial<Rules>) };
  } catch (e) {
    console.warn("保存された設定を読み込めなかったため、初期設定を使います", e);
    return DEFAULT_RULES;
  }
}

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

/** 選択中のモードのレンジ（非同期で読み込む） */
type BookState = { status: "loading" } | { status: "ready"; book: RangeBook } | { status: "error" };

const state: {
  hand: HandState;
  selected: number | null;
  rules: Rules;
  mode: ModeId;
  /** 選択中のモードの履歴 */
  logs: HandLog[] | null;
  book: BookState;
  rangeHand: string | null;
  peeked: boolean;
} = {
  hand: initHand(),
  /** モーダルで表示中の履歴のインデックス */
  selected: null,
  /** レンジ表でクリックして選んだハンド。null ならその履歴のハンド */
  rangeHand: null,
  rules: loadRules(),
  mode: initialMode,
  logs: loadLogsOrNull(initialMode),
  book: { status: "loading" },
  /** 現在のハンドで、プレイ中に回答（レンジ表）を見たか。見たハンドはログに保存しない */
  peeked: false,
};

const PEEKED_HELP = "プレイ中に回答を見たハンドはログに保存できません";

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
  const logs = [...state.logs, encodeHand(hand)];
  try {
    saveHandLogs(state.mode, logs);
    state.logs = logs;
  } catch (e) {
    console.error(e);
  }
}

const SUIT_SYMBOL = { s: "♠", h: "♥", d: "♦", c: "♣" } as const;
const KEY_TO_ACTION: Record<string, Action> = { r: "raise", c: "call", x: "check", f: "fold" };
const ACTION_KEY: Record<Action, string> = { raise: "R", call: "C", check: "X", fold: "F" };

const app = document.querySelector<HTMLDivElement>("#app")!;

function cardHtml(card: Card): string {
  const s = suitOf(card);
  return `<span class="card suit-${s}">${rankOf(card)}${SUIT_SYMBOL[s]}</span>`;
}

const CARD_BACKS = `<span class="card back"></span><span class="card back"></span>`;

/**
 * 現在のハンドのアクション履歴（手番の人は「??」）。
 * spot = そのアクションの直前までのアクション列（レンジのキーと同じ形式）
 * taken = 選んだアクション（手番の人は null）
 */
type HistoryItem = { position: Position; handClass: string; action: string; spot: string; taken: Action | null; current: boolean };

/** 履歴用の短い表記（ボタンの表記とは別） */
function historyLabel(r: ActionRecord): string {
  switch (r.action) {
    case "fold":
      return "F";
    case "call":
      return "Call";
    default:
      return actionLabel(r);
  }
}

function actionLines(hand: HandState): HistoryItem[] {
  const handOf = (pos: Position) => toHandClass(hand.seats.find((s) => s.position === pos)!.cards);
  const spotOf = (i: number) => encodeActions(hand.history.slice(0, i));
  const done = hand.history.map((r, i) => ({ position: r.position, handClass: handOf(r.position), action: historyLabel(r), spot: spotOf(i), taken: r.action, current: false }));
  if (hand.toAct === null) return done;
  const actor = hand.seats[hand.toAct]!;
  return [...done, { position: actor.position, handClass: toHandClass(actor.cards), action: "??", spot: spotOf(hand.history.length), taken: null, current: true }];
}

/** 正解とみなす最低の頻度 */
const CORRECT_MIN_FREQ = 0.01;

/**
 * 選んだアクションが正解の頻度に 1% 以上含まれていれば ○、なければ ×。
 * アクション未選択・レンジ読み込み前・レンジ未登録のスポットは "-"
 */
function evaluationOf(item: HistoryItem): "○" | "×" | "-" {
  if (item.taken === null || state.book.status !== "ready") return "-";
  const strategy = strategyFor(state.book.book, item.spot, item.handClass);
  if (strategy === null) return "-";
  return strategy[item.taken] >= CORRECT_MIN_FREQ ? "○" : "×";
}

const EVALUATION_CLASS = { "○": "eval-ok", "×": "eval-ng", "-": "eval-none" } as const;

function rangeSectionHtml(item: HistoryItem): string {
  switch (state.book.status) {
    case "loading":
      return `<p class="range-message">レンジを読み込み中…</p>`;
    case "error":
      return `<p class="range-message">レンジを読み込めませんでした</p>`;
    case "ready":
      return rangeGridHtml(state.book.book, item.spot, state.rangeHand ?? item.handClass);
  }
}

function modalHtml(item: HistoryItem): string {
  const evaluation = evaluationOf(item);
  return `
    <div class="modal-backdrop" data-close-modal>
      <div class="modal modal-history" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <button class="modal-close" data-close-modal aria-label="閉じる">×</button>
        <p id="history-title" class="history-title">${item.position} ${item.handClass} : ${item.action}</p>
        <p class="history-label">評価 <span class="eval-mark ${EVALUATION_CLASS[evaluation]}">${evaluation}</span></p>
        ${rangeSectionHtml(item)}
      </div>
    </div>`;
}

function render(): void {
  app.innerHTML = practiceHtml();

  // 履歴が見切れる場合のみ、最新（右端）が見えるようにスクロール
  const history = app.querySelector<HTMLElement>(".hand-history");
  if (history && history.scrollWidth > history.clientWidth) {
    history.scrollLeft = history.scrollWidth - history.clientWidth;
  }
}

function practiceHtml(): string {
  const { hand } = state;
  const done = hand.toAct === null;

  const seatsHtml = hand.seats
    .map((seat, i) => {
      const isActor = i === hand.toAct;
      const cls = ["seat", `seat-${i}`, isActor && "acting", seat.folded && "folded"].filter(Boolean).join(" ");
      const showCards = isActor || done;
      return `
        <div class="${cls}">
          <div class="pos">${seat.position}</div>
          <div class="cards">${showCards ? seat.cards.map(cardHtml).join("") : CARD_BACKS}</div>
        </div>
        ${seat.committed > 0 ? `<div class="chips bet-${i}">${seat.committed}</div>` : ""}`;
    })
    .join("");

  const resultButtons = state.peeked
    ? `<button data-next="skip" class="btn btn-skip">保存せず次のハンド ${helpHtml(PEEKED_HELP)} <kbd>Space</kbd></button>`
    : `<button data-next="skip" class="btn btn-skip">保存しない</button>
       <button data-next="save" class="btn btn-save">保存して次のハンド <kbd>Space</kbd></button>`;
  const controls = done
    ? `<div class="result">${resultButtons}</div>`
    : `<div class="actions">${[...legalActions(hand)]
        .reverse() // 表示は fold → check/call → raise の順
        .map(
          (a) => `<button data-action="${a}" class="btn btn-${previewAction(hand, a).allIn ? "allin" : a}">${previewLabel(hand, a)}
            <kbd>${ACTION_KEY[a]}</kbd></button>`,
        )
        .join("")}</div>`;

  const items = actionLines(hand);
  const lineHtml = `<ol class="hand-history">${items
    .map((item, i) => `<li data-history="${i}"${item.current ? ' class="current"' : ""}><span class="hh-player"><span>${item.position}</span><span>${item.handClass}</span></span><span class="hh-action">${item.action}</span></li>`)
    .join("")}</ol>`;

  return `
    <main>
      ${lineHtml}
      <div class="table">
        ${modeSelectHtml(state.mode, "table-mode")}
        ${allowsBlindChop(state.mode)
          ? `<label class="chop-toggle">
              <input type="checkbox" id="blind-chop"${state.rules.blindChop ? " checked" : ""} />
              Blind chop
            </label>`
          : ""}
        ${seatsHtml}
        <div class="dealer-button"></div>
      </div>
      ${controls}
    </main>
    ${state.selected !== null && items[state.selected] ? modalHtml(items[state.selected]!) : ""}`;
}

function choose(action: Action): void {
  if (!legalActions(state.hand).includes(action)) return;
  state.hand = applyAction(state.hand, action, effectiveRules());
  render();
}

/** 選択中のモードで実際に使うルール（チョップ不可のモードでは、保存済みの設定は残したまま OFF にする） */
function effectiveRules(): Rules {
  return allowsBlindChop(state.mode) ? state.rules : { ...state.rules, blindChop: false };
}

function setBlindChop(enabled: boolean): void {
  state.rules = { ...state.rules, blindChop: enabled };
  localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(state.rules));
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
  if (actionLines(state.hand)[index]?.current) state.peeked = true;
  state.selected = index;
  state.rangeHand = null;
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
