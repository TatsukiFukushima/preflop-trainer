import { handleReview, type ReviewEnv } from "./review";

type Env = ReviewEnv & {
  /** 静的アセット（dist）。/api/* 以外はすべてここから返す */
  readonly ASSETS: Fetcher;
  /** AI レビューの回数制限（wrangler.jsonc の ratelimits） */
  readonly REVIEW_RATE_LIMITER: RateLimit;
};

/**
 * 同じ IP からの AI レビューの依頼を、60 秒に 1 回までにする（Claude API の料金がかかるため）。
 * 制限はおおよそ（Cloudflare の拠点ごとに数える）で、厳密な保証ではない
 */
async function isRateLimited(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.REVIEW_RATE_LIMITER.limit({ key: ip });
  return !success;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/review") {
      if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
      if (await isRateLimited(request, env)) {
        return Response.json({ error: "レビューの更新は 1 分に 1 回までです。少し待ってから再度お試しください" }, { status: 429 });
      }
      return handleReview(request, env);
    }
    if (pathname.startsWith("/api/")) return new Response("Not Found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
