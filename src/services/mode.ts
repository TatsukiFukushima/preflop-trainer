import { DEFAULT_MODE, parseModeId, type ModeId } from "../constants/modes";

const MODE_STORAGE_KEY = "preflop-trainer:mode";

/** 最後に選んだモード。未保存や不明な値なら先頭のモード */
export function loadModeId(): ModeId {
  return parseModeId(localStorage.getItem(MODE_STORAGE_KEY)) ?? DEFAULT_MODE;
}

export function saveModeId(id: ModeId): void {
  localStorage.setItem(MODE_STORAGE_KEY, id);
}
