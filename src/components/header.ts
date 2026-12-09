/** 全ページ共通のヘッダー。PC はリンクを直接並べ、480px 以下はハンバーガーメニュー（切り替えは CSS） */
import "../styles/header.css";

export type Page = "practice" | "analyze";

const MENU_ITEMS: readonly { page: Page; label: string; href: string }[] = [
  { page: "practice", label: "Practice", href: "/" },
  { page: "analyze", label: "Analyze", href: "/analyze" },
];

let menuOpen = false;

export function isMenuOpen(): boolean {
  return menuOpen;
}

function headerHtml(current: Page, open: boolean): string {
  const link = (m: (typeof MENU_ITEMS)[number], cls: string) =>
    `<a class="${cls}" href="${m.href}"${m.page === current ? ' aria-current="page"' : ""}>${m.label}</a>`;
  const menu = open
    ? `<ul class="menu" id="site-menu">${MENU_ITEMS.map((m) => `<li>${link(m, "menu-link")}</li>`).join("")}</ul>`
    : "";
  return `
    <header class="site-header">
      <div class="site-header-inner">
        <h1 class="site-title">Preflop Trainer</h1>
        <nav class="nav-inline">${MENU_ITEMS.map((m) => link(m, "nav-link")).join("")}</nav>
        <button id="menu-toggle" class="menu-toggle" aria-label="メニュー" aria-expanded="${open}" aria-controls="site-menu">
          <span></span><span></span><span></span>
        </button>
        ${menu}
      </div>
    </header>`;
}

/** root にヘッダーを描画し、メニューの開閉を管理する */
export function mountHeader(root: HTMLElement, current: Page): void {
  const render = () => {
    root.innerHTML = headerHtml(current, menuOpen);
  };
  const setOpen = (open: boolean) => {
    menuOpen = open;
    render();
  };

  // キャプチャ段階で処理し、メニュー表示中のクリックがページ側の操作にならないようにする
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target as HTMLElement;
      if (el.closest("#menu-toggle")) {
        e.stopPropagation();
        return setOpen(!menuOpen);
      }
      if (!menuOpen) return;
      e.stopPropagation();
      // メニュー内の余白クリックでは閉じない。項目のリンクはそのまま遷移させる
      if (el.closest(".menu") && !el.closest(".menu a")) return;
      setOpen(false);
    },
    true,
  );

  document.addEventListener("keydown", (e) => {
    if (menuOpen && e.key === "Escape") setOpen(false);
  });

  render();
}
