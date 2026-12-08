import { suitOf, rankOf, type Card } from "./cards";
import { toHandClass } from "./hand";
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

const state: { hand: HandState; selected: number | null; rules: Rules; menuOpen: boolean } = {
  hand: initHand(),
  /** モーダルで表示中の履歴のインデックス */
  selected: null,
  rules: loadRules(),
  menuOpen: false,
};

const MENU_ITEMS = [
  { label: "Practice", href: "#/practice" },
  { label: "Analyze", href: "#/analyze" },
] as const;

/** 現在表示中のメニュー項目の href（ハッシュなしは Practice 扱い） */
function currentHref(): string {
  return MENU_ITEMS.some((m) => m.href === location.hash) ? location.hash : MENU_ITEMS[0].href;
}

/** PC はヘッダーに直接並べ、480px 以下はハンバーガーメニューにする（切り替えは CSS） */
function headerHtml(menuOpen: boolean): string {
  const current = currentHref();
  const link = (m: (typeof MENU_ITEMS)[number], cls: string) =>
    `<a class="${cls}" href="${m.href}"${m.href === current ? ' aria-current="page"' : ""}>${m.label}</a>`;
  const menu = menuOpen
    ? `<ul class="menu" id="site-menu">${MENU_ITEMS.map((m) => `<li>${link(m, "menu-link")}</li>`).join("")}</ul>`
    : "";
  return `
    <header class="site-header">
      <div class="site-header-inner">
        <h1 class="site-title">Preflop Trainer</h1>
        <nav class="nav-inline">${MENU_ITEMS.map((m) => link(m, "nav-link")).join("")}</nav>
        <button id="menu-toggle" class="menu-toggle" aria-label="メニュー" aria-expanded="${menuOpen}" aria-controls="site-menu">
          <span></span><span></span><span></span>
        </button>
        ${menu}
      </div>
    </header>`;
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

/** 現在のハンドのアクション履歴（手番の人は「??」） */
type HistoryItem = { position: Position; handClass: string; action: string; current: boolean };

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
  const done = hand.history.map((r) => ({ position: r.position, handClass: handOf(r.position), action: historyLabel(r), current: false }));
  if (hand.toAct === null) return done;
  const actor = hand.seats[hand.toAct]!;
  return [...done, { position: actor.position, handClass: toHandClass(actor.cards), action: "??", current: true }];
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
        </dl>
      </div>
    </div>`;
}

function render(): void {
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
         <button id="next" class="btn">次のハンド <kbd>Space</kbd></button>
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

  app.innerHTML = `
    ${headerHtml(state.menuOpen)}
    <main>
      ${lineHtml}
      <div class="table">
        <div class="table-info">no ante / no rake</div>
        <label class="chop-toggle">
          <input type="checkbox" id="blind-chop"${state.rules.blindChop ? " checked" : ""} />
          Blind chop
        </label>
        ${seatsHtml}
        <div class="dealer-button"></div>
      </div>
      ${controls}
    </main>
    ${state.selected !== null && items[state.selected] ? modalHtml(items[state.selected]!) : ""}`;

  // 履歴が見切れる場合のみ、最新（右端）が見えるようにスクロール
  const history = app.querySelector<HTMLElement>(".hand-history");
  if (history && history.scrollWidth > history.clientWidth) {
    history.scrollLeft = history.scrollWidth - history.clientWidth;
  }
}

function choose(action: Action): void {
  if (!legalActions(state.hand).includes(action)) return;
  state.hand = applyAction(state.hand, action, state.rules);
  render();
}

function setBlindChop(enabled: boolean): void {
  state.rules = { ...state.rules, blindChop: enabled };
  localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(state.rules));
  render();
}

function next(): void {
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

function setMenuOpen(open: boolean): void {
  state.menuOpen = open;
  render();
}

app.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  if (el.closest("#menu-toggle")) return setMenuOpen(!state.menuOpen);
  // メニュー表示中は、項目の選択・メニュー外のクリックのどちらでも閉じるだけ
  if (state.menuOpen) {
    if (!el.closest(".menu a") && el.closest(".menu")) return;
    return setMenuOpen(false);
  }

  // モーダル内側のクリックでは閉じない（背景と×ボタンのみ）
  if (el.closest(".modal") && !el.closest(".modal-close")) return;
  if (el.closest("[data-close-modal]")) return closeModal();

  const historyItem = el.closest<HTMLElement>("[data-history]");
  if (historyItem) return openModal(Number(historyItem.dataset.history));

  const target = el.closest<HTMLElement>("[data-action], #next");
  if (!target) return;
  if (target.id === "next") next();
  else choose(target.dataset.action as Action);
});

app.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "blind-chop") setBlindChop(el.checked);
});

// メニューの現在地表示を更新
window.addEventListener("hashchange", render);

document.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  // メニュー表示中は Esc で閉じるのみ
  if (state.menuOpen) {
    if (e.key === "Escape") setMenuOpen(false);
    return;
  }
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
    next();
  }
});

render();
