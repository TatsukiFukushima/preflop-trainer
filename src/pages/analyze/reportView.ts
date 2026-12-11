import { Check, CheckCheck, CircleExclamationPoint, createElement, type IconNode } from "lucide";
import { handGridHtml } from "../../components/handGrid";
import { helpHtml } from "../../components/help";
import { ACTION_GROUPS, JUDGED_EVALUATIONS, countOf, judgedCount, type ActionGroup, type EvalTally, type JudgedEvaluation, type Report } from "./report";

const EVALUATION_LABEL: Record<JudgedEvaluation, string> = { best: "大正解", good: "正解", miss: "ミス" };
const EVALUATION_ICON: Record<JudgedEvaluation, IconNode> = { best: CheckCheck, good: Check, miss: CircleExclamationPoint };

/** 評価のアイコン。文言は読み上げとホバー用に残す。size は px */
export function evaluationIconHtml(ev: JudgedEvaluation, size = 24): string {
  const icon = createElement(EVALUATION_ICON[ev], { width: size, height: size, "stroke-width": 3, "aria-hidden": "true" }).outerHTML;
  return `<span class="eval-icon" title="${EVALUATION_LABEL[ev]}" aria-label="${EVALUATION_LABEL[ev]}">${icon}</span>`;
}
const GROUP_LABEL: Record<ActionGroup, string> = { raise: "Allin / Raise", call: "Call / Check", fold: "Fold" };

const REPORT_HELP = "判定不可のスポットは含みません。\n赤: Raise過多\n緑: call過多\n青: フォールド過多\n濃い緑: 正解\n無色: 未判定";

const percent = (n: number, of: number): string => (of === 0 ? "-" : `${((n / of) * 100).toFixed(1)}%`);

/**
 * マスの塗り分けの順番（左から）と色（CSS 変数）。
 * ミス・正解は取ったアクションごとに分け（ミスは明るい色、正解はやや暗い色）、大正解はアクションを問わず1色
 */
const SEGMENTS: readonly { color: string; count: (t: EvalTally) => number }[] = [
  ...ACTION_GROUPS.flatMap((g) => [
    { color: `--miss-${g}`, count: (t: EvalTally) => t.miss[g] },
    { color: `--good-${g}`, count: (t: EvalTally) => t.good[g] },
  ]),
  { color: "--eval-best", count: (t) => countOf(t, "best") },
];

/** 評価 × 取ったアクションの割合で左から塗り分ける背景。アクションが無ければ塗らない */
function tallyBackground(t: EvalTally | undefined): string {
  const n = t === undefined ? 0 : judgedCount(t);
  if (t === undefined || n === 0) return "transparent";
  let start = 0;
  const stops = SEGMENTS.flatMap(({ color, count }) => {
    const f = count(t) / n;
    if (f <= 0) return [];
    const end = start + f;
    const stop = `var(${color}) ${start * 100}% ${end * 100}%`;
    start = end;
    return [stop];
  });
  return `linear-gradient(to right, ${stops.join(", ")})`;
}

/** 評価 × 取ったアクションの 9 マス（割合と回数） */
function tallyTableHtml(t: EvalTally): string {
  const n = judgedCount(t);
  const cell = (count: number) => `<td>${percent(count, n)}<span class="report-count">${count}</span></td>`;
  return `
    <table class="report-tally">
      <thead><tr><th scope="col"></th>${ACTION_GROUPS.map((g) => `<th scope="col" class="group-${g}">${GROUP_LABEL[g]}</th>`).join("")}</tr></thead>
      <tbody>
        ${JUDGED_EVALUATIONS.map((ev) => `<tr><th scope="row" class="eval-${ev}">${evaluationIconHtml(ev)}</th>${ACTION_GROUPS.map((g) => cell(t[ev][g])).join("")}</tr>`).join("")}
      </tbody>
    </table>`;
}

/**
 * 評価のレポート。13×13 の表と、その下に選んだハンドの評価（未選択なら全ハンドの合計）。
 * 計算できない場合は "-"
 */
export function reportHtml(report: Report | null, selected: string | null): string {
  if (report === null) return `<p class="report-hands">-</p>`;
  const tally = selected === null ? report.total : report.byHand.get(selected);
  const target = selected ?? "全ハンド";
  return `
    <div class="report">
      <p class="report-hands">${judgedCount(report.total)} hands ${helpHtml(REPORT_HELP)}</p>
      ${handGridHtml(selected, (h) => tallyBackground(report.byHand.get(h)))}
      <p class="report-target">${target}<span class="report-judged">${tally === undefined ? 0 : judgedCount(tally)} hands</span></p>
      ${tally === undefined
        ? `<p class="report-empty">このハンドの記録はありません</p>`
        : `<div class="report-bar" style="background: ${tallyBackground(tally)}"></div>${tallyTableHtml(tally)}`}
    </div>`;
}
