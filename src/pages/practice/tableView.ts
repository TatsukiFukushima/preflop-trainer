import { Dices, createElement } from "lucide";
import { suitOf, rankOf, type Card } from "../../lib/cards";
import { helpHtml } from "../../components/help";
import { modeSelectHtml } from "../../components/modeSelect";
import { allowsBlindChop } from "../../constants/modes";
import { legalActions, previewAction, previewLabel, type Action } from "../../lib/table";
import type { HistoryItem } from "./history";
import { historyModalHtml } from "./historyModal";
import { resultModalHtml } from "./resultModal";
import type { PracticeState } from "./state";

/** アクションのショートカットキー（ボタンに表示する表記） */
export const ACTION_KEY: Record<Action, string> = { raise: "R", call: "C", check: "X", fold: "F" };

const SUIT_SYMBOL = { s: "♠", h: "♥", d: "♦", c: "♣" } as const;
const CARD_BACKS = `<span class="card back"></span><span class="card back"></span>`;
const PEEKED_HELP = "プレイ中に回答を見たハンドはログに保存できません";
const DICE_HELP = "0~99の乱数を表示。数字が大きいほどアグレッシブなアクションが正解扱いになります";
const DICE_ICON = createElement(Dices, { width: 20, height: 20, "aria-hidden": "true" }).outerHTML;

function cardHtml(card: Card): string {
  const s = suitOf(card);
  return `<span class="card suit-${s}">${rankOf(card)}${SUIT_SYMBOL[s]}</span>`;
}

function seatsHtml(state: PracticeState, items: readonly HistoryItem[]): string {
  const { hand } = state;
  const done = hand.toAct === null;
  return hand.seats
    .map((seat, i) => {
      const isActor = i === hand.toAct;
      // その人の最新の履歴（まだアクションしておらず手番でもなければ -1。クリック不可）
      const latest = items.map((item) => item.position).lastIndexOf(seat.position);
      const cls = ["seat", `seat-${i}`, isActor && "acting", seat.folded && "folded", latest >= 0 && "has-history"].filter(Boolean).join(" ");
      const showCards = isActor || done;
      return `
        <div class="${cls}"${latest >= 0 ? ` data-history="${latest}"` : ""}>
          <div class="pos">${seat.position}</div>
          <div class="cards">${showCards ? seat.cards.map(cardHtml).join("") : CARD_BACKS}</div>
        </div>
        ${seat.committed > 0 ? `<div class="chips bet-${i}">${seat.committed}</div>` : ""}`;
    })
    .join("");
}

/** 卓の下のボタン（プレイ中はアクション、ハンド終了後は次のハンドへ） */
function controlsHtml(state: PracticeState): string {
  const { hand } = state;
  if (hand.toAct === null) {
    const resultButtons = state.peeked
      ? `<button data-next="skip" class="btn btn-skip">保存せず次のハンド ${helpHtml(PEEKED_HELP)} <kbd>Space</kbd></button>`
      : `<button data-next="skip" class="btn btn-skip">保存しない</button>
         <button data-next="save" class="btn btn-save">保存して次のハンド <kbd>Space</kbd></button>`;
    return `<div class="result">${resultButtons}</div>`;
  }
  return `<div class="actions">${[...legalActions(hand)]
    .reverse() // 表示は fold → check/call → raise の順
    .map(
      (a) => `<button data-action="${a}" class="btn btn-${previewAction(hand, a).allIn ? "allin" : a}">${previewLabel(hand, a)}
        <kbd>${ACTION_KEY[a]}</kbd></button>`,
    )
    .join("")}</div>`;
}

/** 卓の上の、現在のハンドのアクション履歴 */
function historyBarHtml(items: readonly HistoryItem[]): string {
  return `<ol class="hand-history">${items
    .map((item, i) => `<li data-history="${i}"${item.current ? ' class="current"' : ""}><span class="hh-player"><span>${item.position}</span><span>${item.handClass}</span></span><span class="hh-action">${item.action}</span></li>`)
    .join("")}</ol>`;
}

/** 卓の左下のサイコロ（乱数生成モード） */
function diceHtml(state: PracticeState): string {
  return `
    <div class="dice">
      <span class="dice-icon">
        <button type="button" class="dice-roll${state.diceMode ? " is-on" : ""}" data-dice aria-label="乱数生成モード" aria-pressed="${state.diceMode}">${DICE_ICON}</button>
        ${helpHtml(DICE_HELP)}
      </span>
      <span class="dice-value">${state.diceMode ? (state.dice ?? "") : ""}</span>
    </div>`;
}

/** Practice ページ全体（items は actionLines の結果） */
export function practiceHtml(state: PracticeState, items: readonly HistoryItem[]): string {
  const selectedItem = state.selected !== null ? items[state.selected] : undefined;
  return `
    <main>
      ${historyBarHtml(items)}
      <div class="table-area">
      <div class="table">
        ${modeSelectHtml(state.mode, "table-mode")}
        ${allowsBlindChop(state.mode)
          ? `<label class="chop-toggle">
              <input type="checkbox" id="blind-chop"${state.rules.blindChop ? " checked" : ""} />
              Blind chop
            </label>`
          : ""}
        ${seatsHtml(state, items)}
        <div class="dealer-button"></div>
        ${diceHtml(state)}
      </div>
      ${state.hand.toAct === null && !state.resultClosed ? resultModalHtml(state, items) : ""}
      </div>
      ${controlsHtml(state)}
    </main>
    ${selectedItem ? historyModalHtml(state, selectedItem) : ""}`;
}
