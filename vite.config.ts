import { defineConfig } from "vite";

// ページ（HTML）を追加したら input にも登録する（パスはプロジェクトルートからの相対）
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        analyze: "analyze.html",
      },
    },
  },
});
