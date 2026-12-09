import type { Rules } from "../lib/table";

const RULES_STORAGE_KEY = "preflop-trainer:rules";
const DICE_MODE_STORAGE_KEY = "preflop-trainer:dice-mode";
const DEFAULT_RULES: Rules = { blindChop: false };

export function loadRules(): Rules {
  const raw = localStorage.getItem(RULES_STORAGE_KEY);
  if (raw === null) return DEFAULT_RULES;
  try {
    return { ...DEFAULT_RULES, ...(JSON.parse(raw) as Partial<Rules>) };
  } catch (e) {
    console.warn("保存された設定を読み込めなかったため、初期設定を使います", e);
    return DEFAULT_RULES;
  }
}

export function saveRules(rules: Rules): void {
  localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules));
}

export function loadDiceMode(): boolean {
  return localStorage.getItem(DICE_MODE_STORAGE_KEY) === "1";
}

export function saveDiceMode(enabled: boolean): void {
  localStorage.setItem(DICE_MODE_STORAGE_KEY, enabled ? "1" : "0");
}
