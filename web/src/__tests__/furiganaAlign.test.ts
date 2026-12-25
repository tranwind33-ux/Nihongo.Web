import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { alignFurigana, isKanjiRune } from "../services/furiganaAlign";

test("aligns multi-kanji compound directly over kanji", () => {
  const segs = alignFurigana("水曜日", "すいようび");
  assert.deepEqual(segs, [{ text: "水曜日", ruby: "すいようび" }]);
});

test("separates okurigana kana from kanji ruby", () => {
  const segs = alignFurigana("食べる", "たべる");
  assert.deepEqual(segs, [
    { text: "食", ruby: "た" },
    { text: "べる" },
  ]);
});

test("strips unmatched leading/trailing tilde from kanji ruby", () => {
  const segs = alignFurigana("～時", "じ");
  assert.deepEqual(segs, [{ text: "～" }, { text: "時", ruby: "じ" }]);
});

test("aligns phrases with internal spaces cleanly", () => {
  const segs = alignFurigana("細かい お金", "こまかいおかね");
  assert.deepEqual(segs, [
    { text: "細", ruby: "こま" },
    { text: "かい お" },
    { text: "金", ruby: "かね" },
  ]);
});

test("aligns numeric counters and percentage signs cleanly", () => {
  const segs = alignFurigana("8人分", "はちにんぶん");
  assert.deepEqual(segs, [{ text: "8人分", ruby: "はちにんぶん" }]);

  const pct = alignFurigana("59％です", "ごじゅうきゅうパーセントです");
  assert.deepEqual(pct, [
    { text: "59％", ruby: "ごじゅうきゅうパーセント" },
    { text: "です" },
  ]);
});

test("aligns all 140 N3 reading sentences with 0 fallback clauses and 0 kanji inside rt", () => {
  const dataPath = resolve(process.cwd(), "..", "data", "Sentences", "n3_reading.json");
  const json = JSON.parse(readFileSync(dataPath, "utf8")) as {
    lessons: { id: string; sentences?: { japanese: string; reading: string }[] }[];
  };

  let sentenceCount = 0;
  for (const lesson of json.lessons) {
    for (const s of lesson.sentences ?? []) {
      sentenceCount++;
      const segs = alignFurigana(s.japanese, s.reading);
      assert.ok(segs.length > 0, `${lesson.id} produced empty segments`);
      for (const seg of segs) {
        if (seg.ruby) {
          assert.equal(
            [...seg.ruby].some(isKanjiRune),
            false,
            `${lesson.id}: Kanji leaked inside ruby "${seg.ruby}" for "${seg.text}"`
          );
          assert.ok(
            seg.text.length < s.japanese.length || [...s.japanese].every(isKanjiRune),
            `${lesson.id}: Fell back to whole-sentence ruby on "${s.japanese}"`
          );
        }
      }
    }
  }
  assert.equal(sentenceCount, 140);
});
