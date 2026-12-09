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

export const DEFAULT_MODE: ModeId = MODES[0].id;

export const modeOf = (id: ModeId) => MODES.find((m) => m.id === id)!;

export function allowsBlindChop(id: ModeId): boolean {
  return modeOf(id).blindChop;
}

/** 不正な値なら null */
export function parseModeId(value: string | null): ModeId | null {
  return MODES.find((m) => m.id === value)?.id ?? null;
}
