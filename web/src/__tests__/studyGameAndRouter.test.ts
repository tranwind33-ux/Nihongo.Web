import test from "node:test";
import assert from "node:assert/strict";
import { buildHashUrl, parseHashRoute } from "../app/router";
import { buildCustomQuiz10, matchesTypedInput, normalizeAnswer, pickSmartDistractors } from "../features/game/gameHelpers";
import { buildKanaSession, buildKanjiSession, buildVocabularySession } from "../services/studyGameBuilder";
import type { GamePair, KanjiDetail, KanjiSummary, VocabularyItem } from "../types";

test("hash router parses routes, direct path fallbacks, and unicode kanji params cleanly", () => {
  assert.deepEqual(parseHashRoute("#/kanji/%E6%B0%B4"), { page: "kanji", param: "水" });
  assert.deepEqual(parseHashRoute("#/vocabulary"), { page: "vocabulary" });
  assert.deepEqual(parseHashRoute("#/admin"), { page: "admin" });
  assert.deepEqual(parseHashRoute("", "overview", "/admin"), { page: "admin" });
  assert.deepEqual(parseHashRoute("#/unknown-page", "overview"), { page: "overview" });
  assert.equal(buildHashUrl("kanji", "水"), "#/kanji/%E6%B0%B4");
  assert.equal(buildHashUrl("sentences"), "#/sentences");
  assert.equal(buildHashUrl("admin"), "#/admin");
});

test("normalizeAnswer strips Vietnamese diacritics and đ", () => {
  assert.equal(normalizeAnswer("ĐẠI HỌC"), "dai hoc");
  assert.equal(normalizeAnswer("  Thủy - Nước  "), "thuy  nuoc");
});

test("buildKanjiSession prioritizes selected kanji & tops up from fallback list", () => {
  const detail: KanjiDetail = {
    character: "水",
    level: "N5",
    strokes: 4,
    radical: "水",
    radicalNumber: 85,
    hanViet: "THỦY",
    meaningVi: "Nước",
    meaningsEn: ["water"],
    onyomi: ["スイ"],
    kunyomi: ["みず"],
    remembered: false,
    strokePaths: [],
    components: [],
    compounds: [
      { id: "c1", word: "水曜日", reading: "すいようび", hanViet: "THỦY DIỆU NHẬT", meaningVi: "Thứ tư", level: "N5", exampleJa: "", exampleEn: "" },
      { id: "c2", word: "水道", reading: "すいどう", hanViet: "THỦY ĐẠO", meaningVi: "Nước máy", level: "N5", exampleJa: "", exampleEn: "" },
    ],
  };
  const fallback: KanjiSummary[] = [
    { character: "水", level: "N5", strokes: 4, hanViet: "THỦY", meaningVi: "Nước", remembered: false },
    { character: "火", level: "N5", strokes: 4, hanViet: "HỎA", meaningVi: "Lửa", remembered: false },
    { character: "木", level: "N5", strokes: 4, hanViet: "MỘC", meaningVi: "Cây", remembered: false },
  ];

  const session = buildKanjiSession(detail, fallback);
  assert.equal(session.pairs[0].prompt, "水");
  assert.equal(session.pairs.length, 5);
  assert.equal(new Set(session.pairs.map((p) => p.prompt)).size, 5);
});

test("buildVocabularySession deduplicates and builds valid custom quiz10", () => {
  const vocab: VocabularyItem[] = [
    { id: "1", word: "私", reading: "わたし", romaji: "watashi", level: "N5", meaningVi: "Tôi", meaningsEn: ["I"], examples: [] },
    { id: "2", word: "先生", reading: "せんせい", romaji: "sensei", level: "N5", meaningVi: "Giáo viên", meaningsEn: ["teacher"], examples: [] },
    { id: "3", word: "学生", reading: "がくせい", romaji: "gakusei", level: "N5", meaningVi: "Học sinh", meaningsEn: ["student"], examples: [] },
    { id: "4", word: "会社員", reading: "かいしゃいん", romaji: "kaishain", level: "N5", meaningVi: "Nhân viên công ty", meaningsEn: ["employee"], examples: [] },
    { id: "5", word: "私", reading: "わたし", romaji: "watashi", level: "N5", meaningVi: "Tôi", meaningsEn: ["I"], examples: [] },
  ];

  const session = buildVocabularySession("Minna Bài 1", "Minna", "N5", vocab);
  assert.equal(session.pairs.length, 4);

  const quiz = buildCustomQuiz10(session.pairs, "N5", 2);
  assert.equal(quiz.length, 4);
  for (const q of quiz) {
    assert.equal(q.options.length, 4);
    assert.equal(q.options[q.correctIndex], q.meaningVi);
  }
});

test("matchesTypedInput and pickSmartDistractors behave accurately", () => {
  const pairs: GamePair[] = buildKanaSession("hiragana", [
    { character: "あ", reading: "a", script: "hiragana" },
    { character: "い", reading: "i", script: "hiragana" },
    { character: "う", reading: "u", script: "hiragana" },
    { character: "え", reading: "e", script: "hiragana" },
    { character: "お", reading: "o", script: "hiragana" },
  ]).pairs;

  assert.equal(matchesTypedInput("a", pairs[0]), true);
  assert.equal(matchesTypedInput("A ", pairs[0]), true);
  assert.equal(matchesTypedInput("i", pairs[0]), false);

  const dist = pickSmartDistractors(pairs[0], pairs, 1);
  assert.equal(dist.length, 3);
  assert.ok(dist.every((d) => d.id !== pairs[0].id));
});
