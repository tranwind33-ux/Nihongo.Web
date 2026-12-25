import test from "node:test";
import assert from "node:assert/strict";
import { CONJUGATION_SAMPLES, buildConjugationGameSession, conjugateSample } from "../services/conjugationEngine";
import {
  buildClauseDiagram,
  buildGrammarMiniQuiz,
  condenseGrammarNote,
  detectRelatedConjugation,
  localizeFormulaToken,
  parseFormulaLines,
} from "../services/grammarNoteUtils";
import { matchesQuery, normalizeSearchText } from "../services/searchUtils";

test("normalizeSearchText & matchesQuery support unaccented Vietnamese and Kana folding", () => {
  assert.equal(normalizeSearchText("ĐẠI HỌC · THỦY"), "dai hoc · thuy");
  assert.equal(normalizeSearchText("スイ"), "すい");
  assert.equal(matchesQuery("thuy", "水", "THỦY", "Nước"), true);
  assert.equal(matchesQuery("nuoc", "水", "THỦY", "Nước"), true);
  assert.equal(matchesQuery("すい", "スイ"), true);
  assert.equal(matchesQuery("hoc sinh", "学生", "がくせい", "Học sinh"), true);
  assert.equal(matchesQuery("khong ton tai", "学生", "Học sinh"), false);
});

test("condenseGrammarNote strips Minna OCR slide dumps and keeps short Vietnamese rule", () => {
  const messyMinna = `文型５
朝ご飯
あさ はん
まもう 朝ご飯を 食べました。
Q：もう V ましたか。
A：はい、もう V ました。
※ Dùng để hỏi đã hoàn thành hành động hay chưa; nếu chưa thì trả lời いいえ、まだです。`;

  const res = condenseGrammarNote(messyMinna, "Đã làm chưa");
  assert.ok(res.short.length > 0 && res.short.length <= 160);
  assert.ok(res.short.includes("hoàn thành hành động"));
  assert.equal(res.short.includes("あさ はん"), false);

  const longOpenJlpt =
    "Động từ nhóm 1 đổi âm u sang a rồi thêm ない. Động từ nhóm 2 bỏ る thêm ない. Bất quy tắc する thành しない, 来る thành こない, ある thành ない. Ngoài ra quá khứ phủ định là なかった.";
  const shortRes = condenseGrammarNote(longOpenJlpt);
  assert.ok(shortRes.short.length <= 160);
  assert.equal(shortRes.hasMore, true);
});

test("conjugationEngine produces textbook-accurate forms for Godan, Ichidan, Irregulars & Adjectives", () => {
  const byId = (id: string) => {
    const s = CONJUGATION_SAMPLES.find((x) => x.id === id);
    assert.ok(s, `Missing sample ${id}`);
    return Object.fromEntries(conjugateSample(s).map((f) => [f.key, f]));
  };

  // Godan 書く
  const kaku = byId("v-kaku");
  assert.equal(kaku.masu.full, "書きます");
  assert.equal(kaku.nai.full, "書かない");
  assert.equal(kaku.te.full, "書いて");
  assert.equal(kaku.ta.full, "書いた");
  assert.equal(kaku.potential.full, "書ける");
  assert.equal(kaku.volitional.full, "書こう");
  assert.equal(kaku.ba.full, "書けば");
  assert.equal(kaku.imperative.full, "書け");
  assert.equal(kaku.passive.full, "書かれる");
  assert.equal(kaku.causative.full, "書かせる");

  // Godan う-ending exception: 買う -> 買わない
  const kau = byId("v-kau");
  assert.equal(kau.nai.full, "買わない");
  assert.equal(kau.te.full, "買って");

  // Godan exceptions: 行く -> 行って / 行った, ある -> ない
  const iku = byId("v-iku");
  assert.equal(iku.te.full, "行って");
  assert.equal(iku.ta.full, "行った");
  assert.equal(byId("v-aru").nai.full, "ない");

  // Ichidan 食べる
  const taberu = byId("v-taberu");
  assert.equal(taberu.masu.full, "食べます");
  assert.equal(taberu.nai.full, "食べない");
  assert.equal(taberu.te.full, "食べて");
  assert.equal(taberu.potential.full, "食べられる");
  assert.equal(taberu.volitional.full, "食べよう");
  assert.equal(taberu.imperative.full, "食べろ");

  // Irregular 来る (くる / きます / こない / きて / こられる / こい)
  const kuru = byId("v-kuru");
  assert.equal(kuru.masu.reading, "きます");
  assert.equal(kuru.nai.reading, "こない");
  assert.equal(kuru.te.reading, "きて");
  assert.equal(kuru.potential.reading, "こられる");
  assert.equal(kuru.imperative.reading, "こい");

  // Irregular する
  const suru = byId("v-suru");
  assert.equal(suru.potential.full, "できる");
  assert.equal(suru.volitional.full, "しよう");
  assert.equal(suru.passive.full, "される");

  // Irregular い-adj いい -> よくない / よかった
  const ii = byId("ia-ii");
  assert.equal(ii.present.full, "いい");
  assert.equal(ii.negative.full, "よくない");
  assert.equal(ii.past.full, "よかった");
  assert.equal(ii.te.full, "よくて");

  // な-adj きれい
  const kirei = byId("na-kirei");
  assert.equal(kirei.modify.full, "きれいな + N");
  assert.equal(kirei.te.full, "きれいで");

  // Game session builder
  const kakuSample = CONJUGATION_SAMPLES.find((x) => x.id === "v-kaku")!;
  const session = buildConjugationGameSession(kakuSample, conjugateSample(kakuSample));
  assert.equal(session.pairs.length, 14);
});

test("parseFormulaLines splits block formulas and detectRelatedConjugation links to matching tree", () => {
  const lines = parseFormulaLines("Vない (bỏ い) + なければならない\nN + でなければならない");
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].tokens, ["Vない (bỏ い)", "なければならない"]);
  assert.deepEqual(lines[1].tokens, ["N", "でなければならない"]);

  assert.equal(detectRelatedConjugation("〜なければならない", "Vない + なければならない")?.formKey, "nai");
  assert.equal(detectRelatedConjugation("〜てください", "Vて + ください")?.formKey, "te");
  assert.equal(detectRelatedConjugation("〜たことがある", "Vた + ことがある")?.formKey, "ta");
  assert.equal(detectRelatedConjugation("〜な（na-adjective）", "Aな + N")?.tab, "na-adj");
});

test("localizeFormulaToken, buildClauseDiagram and buildGrammarMiniQuiz power Mẫu 3 cleanly", () => {
  assert.equal(localizeFormulaToken("Sentence"), "Mệnh đề");
  assert.equal(localizeFormulaToken("Verb (te-form)"), "Động từ (thể て)");
  assert.equal(localizeFormulaToken("i-adjective"), "Tính từ -い");

  const exs = [
    {
      japanese: "日本語は難しいですが、おもしろいです。",
      english: "Japanese is difficult, but interesting.",
      vietnamese: "Tiếng Nhật khó nhưng thú vị.",
      ruby: [
        { text: "日本語", ruby: "にほんご" },
        { text: "は" },
        { text: "難", ruby: "むずか" },
        { text: "しいですが、おもしろいです。" },
      ],
    },
  ];

  const diag = buildClauseDiagram("~が (but)", "Sentence + が", "nhưng…; tuy nhiên…", exs);
  assert.equal(diag.kind, "two-clause");
  assert.equal(diag.leftExampleText, "日本語は難しいです");
  assert.equal(diag.connector, "+ が、");
  assert.equal(diag.rightExampleText, "おもしろいです。");
  assert.ok(diag.leftExampleRuby?.some((s) => s.text === "日本語" && s.ruby === "にほんご"));

  const quiz = buildGrammarMiniQuiz(
    "~が (but)",
    "nhưng…; tuy nhiên…",
    exs,
    [
      { id: "p1", pattern: "〜から (because)", meaning: "vì" },
      { id: "p2", pattern: "〜ので", meaning: "bởi vì" },
      { id: "p3", pattern: "〜ても", meaning: "dù" },
    ],
    0
  );
  assert.ok(quiz);
  assert.equal(quiz.kind, "fill-blank");
  assert.equal(quiz.correctOption, "が");
  assert.equal(quiz.options.length, 4);
  assert.ok(quiz.options.includes("が"));
  assert.equal(quiz.beforeText, "日本語は難しいです");
  assert.equal(quiz.afterText, "、おもしろいです。");
});
