import type { RangeBookSource } from "../../lib/range";

// TODO: 仮のデータ。正しいレンジに置き換える
export default {
  version: 1,
  spots: {
    // UTG オープン
    "": { raise: "AA:1,KK:1,AKo:1,AKs:1,QQ:0.7,JJ:0.5,TT:0.3,72o:1,72s:1" },
    // HJ オープン
    f: { raise: "AA:1,KK:1,AKo:1,AKs:1,QQ:0.7,JJ:0.5,TT:0.3,72o:1,72s:1" },
    // CO オープン
    ff: { raise: "AA:1,KK:1,AKo:1,AKs:1,QQ:0.7,JJ:0.5,TT:0.3,72o:1,72s:1" },
    // BTN オープン
    fff: { raise: "AA:1,KK:1,AKo:1,AKs:1,QQ:0.7,JJ:0.5,TT:0.3,72o:1,72s:1" },
    // SB オープン
    ffff: { raise: "AA:1,KK:1,AKo:1,AKs:1,QQ:0.7,JJ:0.5,TT:0.3,72o:1,72s:1" },
  },
} satisfies RangeBookSource;
