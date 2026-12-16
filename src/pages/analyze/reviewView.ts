import type { SavedReview } from "../../services/aiReview";

const pad = (n: number) => String(n).padStart(2, "0");
const formatTime = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** AI の文章をそのまま HTML に入れないためのエスケープ */
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);

/** レビューの生成の状態 */
export type ReviewRequest = { readonly status: "idle" } | { readonly status: "loading" } | { readonly status: "error"; readonly message: string };

export type ReviewViewState = {
  /** 最後に生成したレビュー（未生成なら null） */
  readonly saved: SavedReview | null;
  readonly request: ReviewRequest;
  /** レビューの文章を全部表示しているか（false なら先頭の数行のみ） */
  readonly expanded: boolean;
};

/**
 * AI レビューの枠。文章が長い場合は、先頭の数行と「もっと表示」「少なく表示」のボタンを出す
 * （短くて収まる場合のボタンは、描画後に hideUnneededReviewToggle で消す）
 */
export function reviewHtml({ saved, request, expanded }: ReviewViewState): string {
  const loading = request.status === "loading";
  const body = loading
    ? `<p class="review-placeholder">レビューを生成しています…</p>`
    : saved === null
      ? `<p class="review-placeholder">まだレビューがありません。「レビューを更新」を押すと、保存したハンドをもとに AI がレビューします。</p>`
      : `<div class="review-text${expanded ? "" : " is-collapsed"}">${escapeHtml(saved.text)}</div>
         <button type="button" class="review-toggle" data-toggle-review>${expanded ? "少なく表示" : "もっと表示"}</button>`;
  const error = request.status === "error" ? `<p class="review-error">${escapeHtml(request.message)}</p>` : "";
  return `
    <div class="review">
      ${body}
      ${error}
      <div class="review-footer">
        <span class="review-updated">${saved === null ? "未更新" : `更新: ${formatTime(saved.updatedAt)}`}</span>
        <button type="button" class="btn review-refresh" data-refresh-review${loading ? " disabled" : ""}>レビューを更新</button>
      </div>
    </div>`;
}

/** 畳んだ状態でも文章が全部収まっているなら、畳む表示と「もっと表示」のボタンを外す（高さは描画後でないと分からないため） */
export function hideUnneededReviewToggle(root: ParentNode): void {
  const text = root.querySelector<HTMLElement>(".review-text.is-collapsed");
  if (text === null || text.scrollHeight > text.clientHeight) return;
  text.classList.remove("is-collapsed");
  root.querySelector("[data-toggle-review]")?.remove();
}
