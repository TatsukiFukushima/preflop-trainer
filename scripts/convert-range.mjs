// コンボ単位のレンジを、このアプリの形式に変換して出力する。
// 使い方:
//   npm run convert-range -- <入力ファイル>
//   （ファイルを省略すると標準入力から読む）
import { readFileSync } from "node:fs";
import { convertComboRange } from "../src/lib/rangeConvert.ts";

const path = process.argv[2];
const input = readFileSync(path ?? 0, "utf8");

try {
  console.log(convertComboRange(input));
} catch (e) {
  console.error(`変換できませんでした: ${e.message}`);
  process.exit(1);
}
