import { helpHtml } from "./help";

/**
 * ゲームモード。id は保存キーに使うため、一度決めたら変更しない。
 * blindChop: ブラインドチョップを選べるか（false なら設定に関わらず常に OFF）
 */
export const MODES = [
  { id: "100bb_3bbcap_5rake_noante", label: "キャッシュゲーム", detail: "100BB, 3BB cap, 5% rake, アンティ無", blindChop: true },
  { id: "100bb_4_5bbcap_5rake_ante", label: "アンティ有キャッシュ", detail: "100BB, 4.5BB cap, 5% rake, アンティ有", blindChop: true },
  { id: "40bb_ante", label: "MTT", detail: "40BB, アンティ有", blindChop: false },
] as const;

export type ModeId = (typeof MODES)[number]["id"];

const modeOf = (id: ModeId) => MODES.find((m) => m.id === id)!;

export function allowsBlindChop(id: ModeId): boolean {
  return modeOf(id).blindChop;
}

const MODE_STORAGE_KEY = "preflop-trainer:mode";
const DEFAULT_MODE: ModeId = MODES[0].id;

function isModeId(value: string | null): value is ModeId {
  return MODES.some((m) => m.id === value);
}

/** 最後に選んだモード。未保存や不明な値なら先頭のモード */
export function loadModeId(): ModeId {
  const raw = localStorage.getItem(MODE_STORAGE_KEY);
  return isModeId(raw) ? raw : DEFAULT_MODE;
}

export function saveModeId(id: ModeId): void {
  localStorage.setItem(MODE_STORAGE_KEY, id);
}

/** 不正な値なら null */
export function parseModeId(value: string): ModeId | null {
  return isModeId(value) ? value : null;
}

/** モード選択のプルダウンと、選択中のモードの詳細を出すヘルプアイコン */
export function modeSelectHtml(selected: ModeId, cls: string): string {
  const options = MODES.map(
    (m) => `<option value="${m.id}"${m.id === selected ? " selected" : ""}>${m.label}</option>`,
  ).join("");
  const { detail } = modeOf(selected);
  return `
    <div class="mode-picker ${cls}">
      <select class="mode-select" id="mode-select" aria-label="モード">${options}</select>
      ${helpHtml(detail)}
    </div>`;
}
