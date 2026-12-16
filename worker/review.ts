import Anthropic from "@anthropic-ai/sdk";
import { parseReviewSummary, reviewText } from "../src/pages/analyze/spotReview";

export type ReviewEnv = { readonly ANTHROPIC_API_KEY?: string };

const MODEL = "claude-haiku-5-5";

/** 集計の JSON の上限（通常は数 KB。大きすぎるものは読まずに断る） */
const MAX_BODY_BYTES = 32 * 1024;

const SYSTEM_PROMPT = `あなたは 6 人制ノーリミットホールデム（キャッシュゲーム）のプリフロップのコーチです。
ユーザーは、GTO のレンジを練習するトレーナーアプリで練習しています。アプリは、ユーザーの各判断を GTO の戦略と比べて評価し、その結果を集計しています。
渡される集計データをもとに、ユーザーのプリフロップの傾向をレビューしてください。

# 集計データの読み方
- 【オープン】【3bet（対オープン）】【4bet（対3bet）】は、判断したスポットの種類です。
  - オープン: 自分より前が全員フォールドしていて、最初に参加するかを決める判断。BB は、SB がリンプ（コール）した場合のみ。
  - 3bet（対オープン）: 前にオープンが 1 回だけあり、他は全員フォールドしている場面での、自分の最初の判断。オープンに対してどのようなアクションを取るかを決める。
  - 4bet（対3bet）: 前にレイズが 2 回ある場面での判断。3bet に対してどのようなアクションを取るかを決める。
    - IP / OOP: 自分がオープンして 3bet された場合。3bet した人に対して、ポストフロップで後に動ける（IP）か、先に動く（OOP）か。
    - cold4bet: まだ一度も動いていない状態で、オープンと 3bet に直面した場合。
- 「■ポジション別」と「■ハンド別（全ポジション合計）」は、同じ判断を 2 通りに分けたものです。スート = スーテッド、オフスート = オフスート、ポケット = ポケットペア。
- raise / call / fold は、ユーザーが実際に取ったアクションです（All-in は raise、Check は call に含みます）。
- 数値はミスの大きさを表すアプリ独自のスコアです。大きいほどミスが多いことを意味します。
  - スポットの難しさに応じて補正してあるため、オープン・3bet・4bet の間でもそのまま比べられます。
  - raise が大きいほどレイズしすぎ、call が大きいほどコールしすぎ、fold が大きいほど降りすぎを意味します。
  - 同じ分類の raise / call / fold を足すと、その分類全体のミスの大きさになります。
  - 0.0 はその方向のミスが無いことを意味します。"-" はその期間に判断が無いことを意味します。
- 見出しに「全期間 → 直近」とある場合、値は「全期間の値 → 直近の値」です。直近は最新のゲームだけを集計したもので、件数が少ないため参考程度です。見出しに期間が無い場合は、全期間の値のみです。

# 出力
- 日本語で、Markdown を使わないプレーンテキストで書いてください（見出しは【】で囲む）。
- 次の構成で、全体で 600 字程度にしてください。
  【総評】2〜3 文
  【良い点】ミスが少ない項目を具体的に挙げて褒める（箇条書き 2〜3 個、「・」で始める）
  【改善点】ミスが大きい項目を、レイズしすぎ・降りすぎなどの方向とあわせて挙げる（箇条書き 2〜3 個）
  【次に練習すること】最も優先すべきスポットを 1 つと、その理由
- データに無いこと（具体的なハンドの頻度など）は推測で書かないでください。
- 集計データのスコアの数値は、文章中に書かないでください。このスコアはアプリ独自の指標で、ユーザーには意味が伝わらないためです。多い・少ない、改善した・悪化した、などの言葉で表現してください。
- 「オープン対応」「3bet対応」「4bet対応」という表現は使わないでください。「オープンレンジ」「ディフェンスレンジ」「3betに対して〜」などの表現を推奨します。`;

/** ポジション名（"UTG/HJ" のような分類名のスラッシュを置き換えるため） */
const POSITION_PATTERN = "UTG|HJ|CO|BTN|SB|BB";
/** "CO/BTN" や "CO / BTN"、全角の "CO／BTN"。"UTG/HJ/CO" のように続く場合は、置き換えを繰り返して全部変える */
const POSITION_SLASH = new RegExp(`\\b(${POSITION_PATTERN})\\s*[/／]\\s*(?=(?:${POSITION_PATTERN})\\b)`, "g");

/**
 * プロンプトで禁止しても出てしまう言い回しを置き換える。
 * - 「オープン対応」→「オープンレンジ」、「3bet対応」→「3betレンジ」、「4bet対応」→「4betレンジ」（間の空白も許す）
 * - ポジションの間のスラッシュは「や」（「CO/BTN」→「COやBTN」）
 */
const fixWording = (text: string): string =>
  text
    .replace(/(オープン|3bet|4bet)\s*対応/gi, (_, spot: string) => `${spot}レンジ`)
    .replace(POSITION_SLASH, "$1や");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const errorResponse = (message: string, status: number): Response => json({ error: message }, status);

/** POST /api/review。集計の JSON を受け取り、AI のレビューの文章を返す */
export async function handleReview(request: Request, env: ReviewEnv): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY が設定されていません");
    return errorResponse("サーバーの設定が不足しています", 500);
  }

  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return errorResponse("送信データが大きすぎます", 413);
  let data: string;
  try {
    data = reviewText(parseReviewSummary(JSON.parse(raw)));
  } catch (e) {
    return errorResponse(`集計データが不正です: ${e instanceof Error ? e.message : String(e)}`, 400);
  }
  if (data === "") return errorResponse("レビューできる判断がまだありません", 400);

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: data }],
    });
    if (response.stop_reason === "refusal") {
      console.error("レビューの生成を拒否されました", response.stop_details);
      return errorResponse("レビューを生成できませんでした", 502);
    }
    const text = fixWording(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim());
    if (text === "") {
      console.error("レビューの本文が空です", response.stop_reason);
      return errorResponse("レビューを生成できませんでした", 502);
    }
    return json({ text });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      console.error("Claude API のレート制限", e);
      return errorResponse("混み合っています。しばらくしてから再度お試しください", 429);
    }
    if (e instanceof Anthropic.AuthenticationError) {
      console.error("Claude API の認証に失敗しました（API キーを確認）", e);
      return errorResponse("サーバーの設定に問題があります", 500);
    }
    if (e instanceof Anthropic.APIError) {
      console.error(`Claude API のエラー（${e.status}）`, e);
      return errorResponse("レビューの生成に失敗しました", 502);
    }
    console.error("レビューの生成中に予期しないエラー", e);
    return errorResponse("レビューの生成に失敗しました", 500);
  }
}
