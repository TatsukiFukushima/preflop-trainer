import type { ModeId } from "../constants/modes";
import type { ReviewSummary } from "../pages/analyze/spotReview";

/** 保存した AI レビュー */
export type SavedReview = {
  readonly text: string;
  readonly updatedAt: Date;
};

const storageKey = (mode: ModeId) => `preflop-trainer:review:${mode}`;

/** そのモードで最後に生成したレビュー。未保存なら null、形式が不正なら例外（以前保存していた集計データ summary があっても読まない） */
export function loadSavedReview(mode: ModeId): SavedReview | null {
  const key = storageKey(mode);
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) throw new Error(`保存されたレビューの形式が不正です（${key}）`);
  const { text, updatedAt } = parsed as Record<string, unknown>;
  const date = typeof updatedAt === "string" ? new Date(updatedAt) : null;
  if (typeof text !== "string" || date === null || Number.isNaN(date.getTime())) {
    throw new Error(`保存されたレビューの形式が不正です（${key}）`);
  }
  return { text, updatedAt: date };
}

export function saveReview(mode: ModeId, review: SavedReview): void {
  localStorage.setItem(storageKey(mode), JSON.stringify({ text: review.text, updatedAt: review.updatedAt.toISOString() }));
}

export function clearSavedReview(mode: ModeId): void {
  localStorage.removeItem(storageKey(mode));
}

/** 集計をサーバー（/api/review）に送り、AI のレビューの文章を受け取る。失敗したら、表示できるメッセージ付きの例外 */
export async function requestReview(summary: ReviewSummary): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(summary),
    });
  } catch (e) {
    throw new Error("サーバーに接続できませんでした", { cause: e });
  }
  const body: unknown = await response.json().catch(() => null);
  const field = (name: string): unknown => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined);
  if (!response.ok) {
    const message = field("error");
    throw new Error(typeof message === "string" ? message : `レビューの生成に失敗しました（${response.status}）`);
  }
  const text = field("text");
  if (typeof text !== "string") throw new Error("サーバーの応答の形式が不正です");
  return text;
}
