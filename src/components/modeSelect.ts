import { MODES, modeOf, type ModeId } from "../constants/modes";
import { helpHtml } from "./help";

/** モード選択のプルダウンと、選択中のモードの詳細を出すヘルプアイコン */
export function modeSelectHtml(selected: ModeId, cls: string): string {
  const options = MODES.map(
    (m) => `<option value="${m.id}"${m.id === selected ? " selected" : ""}>${m.label}</option>`,
  ).join("");
  const { detail } = modeOf(selected);
  return `
    <div class="mode-picker ${cls}">
      <select class="mode-select" id="mode-select" aria-label="モード">${options}</select>
      ${helpHtml(detail)}
    </div>`;
}
