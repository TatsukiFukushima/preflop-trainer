import "./styles/base.css";
import "./styles/practice.css";
import { suitOf, rankOf, type Card } from "./cards";
import { toHandClass } from "./hand";
import { encodeActions, encodeHand, loadHandLogs, saveHandLogs, type HandLog } from "./handLog";
import { isMenuOpen, mountHeader } from "./header";
import { allowsBlindChop, loadModeId, modeSelectHtml, parseModeId, saveModeId, type ModeId } from "./mode";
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

const state: {
  hand: HandState;
  selected: number | null;
  rules: Rules;
  mode: ModeId;
  /** 選択中のモードの履歴 */
  logs: HandLog[] | null;
} = {
  hand: initHand(),
  /** モーダルで表示中の履歴のインデックス */
  selected: null,
  rules: loadRules(),
  mode: initialMode,
  logs: loadLogsOrNull(initialMode),
};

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
 */
type HistoryItem = { position: Position; handClass: string; action: string; spot: string; current: boolean };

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
  const done = hand.history.map((r, i) => ({ position: r.position, handClass: handOf(r.position), action: historyLabel(r), spot: spotOf(i), current: false }));
  if (hand.toAct === null) return done;
  const actor = hand.seats[hand.toAct]!;
  return [...done, { position: actor.position, handClass: toHandClass(actor.cards), action: "??", spot: spotOf(hand.history.length), current: true }];
}

function modalHtml(item: HistoryItem): string {
  return `
    <div class="modal-backdrop" data-close-modal>
      <div class="modal" role="dialog" aria-modal="true">
        <button class="modal-close" data-close-modal aria-label="閉じる">×</button>
        <dl>
          <dt>ポジション</dt><dd>${item.position}</dd>
          <dt>ハンド</dt><dd>${item.handClass}</dd>
          <dt>アクション</dt><dd>${item.action}</dd>
          <dt>それまでのアクション</dt><dd class="spot">${item.spot === "" ? "なし" : item.spot}</dd>
        </dl>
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

  const controls = done
    ? `<div class="result">
         <button data-next="skip" class="btn btn-skip">保存しない</button>
         <button data-next="save" class="btn btn-save">保存して次のハンド <kbd>Space</kbd></button>
       </div>`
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
  state.hand = initHand();
  render();
}

/** 終了したハンドを（save なら保存して）次のハンドへ */
function next(save: boolean): void {
  if (state.hand.toAct !== null) return;
  if (save) recordHand(state.hand);
  state.hand = initHand();
  render();
}

function openModal(index: number): void {
  state.selected = index;
  render();
}

function closeModal(): void {
  state.selected = null;
  render();
}

app.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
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
    next(true);
  }
});

mountHeader(document.querySelector<HTMLElement>("#header")!, "practice");
render();
