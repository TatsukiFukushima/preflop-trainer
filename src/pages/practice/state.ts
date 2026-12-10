import type { HandLog } from "../../lib/handCodec";
import type { ModeId } from "../../constants/modes";
import type { RangeBook } from "../../lib/range";
import type { HandState, Rules } from "../../lib/table";

/** 選択中のモードのレンジ（非同期で読み込む） */
export type BookState = { status: "loading" } | { status: "ready"; book: RangeBook } | { status: "error" };

/** Practice ページの状態（書き換えるのは main.ts のみ。ビューは読むだけ） */
export type PracticeState = {
  hand: HandState;
  /** モーダルで表示中の履歴のインデックス */
  selected: number | null;
  /** レンジ表でクリックして選んだハンド。null ならその履歴のハンド */
  rangeHand: string | null;
  rules: Rules;
  mode: ModeId;
  /** 選択中のモードの履歴。読み込みに失敗した場合は null（保存もしない） */
  logs: HandLog[] | null;
  book: BookState;
  /** 現在のハンドで、プレイ中に回答（レンジ表）を見たか。見たハンドはログに保存しない */
  peeked: boolean;
  /** 現在のハンドの結果を閉じたか（ハンド終了時に表示し、閉じたらそのハンドでは再表示しない） */
  resultClosed: boolean;
  /** 乱数生成モード。ON の間は手番ごとに乱数を出す */
  diceMode: boolean;
  /** 今の手番の乱数（0〜99）。モード OFF の間も保持し、表示しないだけ。ハンド終了後は null */
  dice: number | null;
  /** 現在のハンドの各アクション時の乱数（hand.history と同じ並び）。モード OFF で選んだアクションは null */
  diceLog: (number | null)[];
};
