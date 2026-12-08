import { CircleQuestionMark, createElement } from "lucide";

const HELP_ICON = createElement(CircleQuestionMark, { width: 14, height: 14, "aria-hidden": "true" }).outerHTML;

/** ホバー（またはフォーカス）で説明を出すヘルプアイコン */
export function helpHtml(text: string): string {
  return `<span class="help" tabindex="0" aria-label="${text}">${HELP_ICON}<span class="tooltip" role="tooltip">${text}</span></span>`;
}
