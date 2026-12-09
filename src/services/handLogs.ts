import type { ModeId } from "../constants/modes";
import type { HandLog } from "../lib/handCodec";

/** モード導入前の保存キー。中身はアンティ無の 100BB モードとして引き継ぐ */
const LEGACY_STORAGE_KEY = "preflop-trainer:hands";
const LEGACY_MODE: ModeId = "100bb_3bbcap_5rake_noante";

const storageKey = (mode: ModeId) => `preflop-trainer:hands:${mode}`;

/** 旧キーの履歴を新キーへ移す。新キーに既にデータがあれば、上書きしないよう何もしない */
function migrateLegacyHandLogs(): void {
  const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (legacy === null) return;
  const key = storageKey(LEGACY_MODE);
  if (localStorage.getItem(key) !== null) {
    console.warn(`旧キー（${LEGACY_STORAGE_KEY}）と新キー（${key}）の両方に履歴があるため、移行しませんでした`);
    return;
  }
  localStorage.setItem(key, legacy);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function loadHandLogs(mode: ModeId): HandLog[] {
  migrateLegacyHandLogs();
  const key = storageKey(mode);
  const raw = localStorage.getItem(key);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`保存されたハンド履歴の形式が不正です（${key}）`);
  return parsed as HandLog[];
}

/** そのモードの保存済みハンド履歴をすべて削除する */
export function clearHandLogs(mode: ModeId): void {
  localStorage.removeItem(storageKey(mode));
}

export function saveHandLogs(mode: ModeId, logs: readonly HandLog[]): void {
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify(logs));
  } catch (e) {
    throw new Error(`ハンド履歴を保存できませんでした（${logs.length} ハンド）。容量上限の可能性があります`, { cause: e });
  }
}
