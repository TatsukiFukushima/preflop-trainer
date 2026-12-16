import { handleReview, type ReviewEnv } from "./review";

type Env = ReviewEnv & {
  /** 静的アセット（dist）。/api/* 以外はすべてここから返す */
  readonly ASSETS: Fetcher;
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/review") {
      if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
      return handleReview(request, env);
    }
    if (pathname.startsWith("/api/")) return new Response("Not Found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
