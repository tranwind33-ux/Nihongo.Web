import type { CustomGameSession } from "../features/game/GamePage";
import type { GamePair, KanjiDetail, KanjiSummary, SentenceLesson, VocabularyItem } from "../types";

function splitTokens(s: string): string[] {
  return s
    .split(/[;,/()・·、]/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

function uniqueStrings(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

/** Builds a full Dojo game session from the currently studied Kanji and its compounds (topped up from the active list if < 10 pairs). */
export function buildKanjiSession(detail: KanjiDetail, fallbackList: KanjiSummary[]): CustomGameSession {
  const pairs: GamePair[] = [];
  const usedIds = new Set<string>();

  const primaryMeaning = detail.meaningVi || detail.meaningsEn.slice(0, 2).join("; ") || detail.hanViet;
  const hvParts = splitTokens(detail.hanViet);
  pairs.push({
    id: `kanji:${detail.character}`,
    prompt: detail.character,
    hint: [...detail.onyomi.slice(0, 2), ...detail.kunyomi.slice(0, 2)].join(" · ") || detail.hanViet,
    answer: primaryMeaning,
    answerSub: detail.hanViet,
    acceptedInputs: uniqueStrings([detail.hanViet, ...hvParts, ...detail.onyomi, ...detail.kunyomi, detail.character]),
    primaryInput: hvParts[0] || detail.hanViet || detail.character,
  });
  usedIds.add(detail.character);

  for (const c of detail.compounds) {
    const ans = c.meaningVi?.trim();
    if (!ans || usedIds.has(c.word)) continue;
    usedIds.add(c.word);
    const cHvParts = splitTokens(c.hanViet || "");
    pairs.push({
      id: `comp:${c.id}`,
      prompt: c.word,
      hint: c.reading || "",
      answer: ans,
      answerSub: c.hanViet || "",
      acceptedInputs: uniqueStrings([c.reading || "", c.word, c.hanViet || "", ...cHvParts]),
      primaryInput: c.reading || cHvParts[0] || c.word,
    });
  }

  // If this Kanji has fewer than 10 pairs, gently top up from other Kanji in the current study page
  if (pairs.length < 10) {
    for (const k of fallbackList) {
      if (pairs.length >= 12) break;
      if (usedIds.has(k.character)) continue;
      const ans = k.meaningVi?.trim() || k.hanViet?.trim();
      if (!ans) continue;
      usedIds.add(k.character);
      const kHvParts = splitTokens(k.hanViet || "");
      pairs.push({
        id: `kanji:${k.character}`,
        prompt: k.character,
        hint: k.hanViet || "",
        answer: ans,
        answerSub: k.hanViet || "",
        acceptedInputs: uniqueStrings([k.hanViet || "", ...kHvParts, k.character]),
        primaryInput: kHvParts[0] || k.hanViet || k.character,
      });
    }
  }

  return {
    title: `Kanji ${detail.character} (${detail.hanViet}) & từ ghép`,
    badge: detail.character,
    topic: "kanji",
    level: detail.level || "N5",
    pairs,
  };
}

/** Builds a full Dojo game session from the active Vocabulary lesson/page. */
export function buildVocabularySession(
  title: string,
  badge: string,
  level: string,
  items: VocabularyItem[]
): CustomGameSession {
  const seen = new Set<string>();
  const pairs: GamePair[] = [];

  for (const v of items) {
    const ans = (v.meaningVi || v.meaningsEn.slice(0, 2).join("; ")).trim();
    if (!v.word || !ans) continue;
    const key = `${v.word}|${ans}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    pairs.push({
      id: v.id,
      prompt: v.word,
      hint: v.reading || v.romaji || "",
      answer: ans,
      answerSub: v.romaji || (v.meaningVi && v.meaningsEn[0] ? v.meaningsEn[0] : ""),
      acceptedInputs: uniqueStrings([
        v.reading || "",
        v.romaji || "",
        v.word,
        ...splitTokens(v.romaji || ""),
        ...splitTokens(v.reading || ""),
      ]),
      primaryInput: v.romaji || v.reading || v.word,
    });
  }

  return {
    title,
    badge,
    topic: "vocabulary",
    level: level || "N5",
    pairs,
  };
}

/** Builds a full Dojo game session from the active Grammar lesson/page. */
export function buildGrammarSession(
  title: string,
  badge: string,
  level: string,
  items: { id: string; pattern: string; reading?: string; romaji?: string; formation?: string; meaning: string }[]
): CustomGameSession {
  const seen = new Set<string>();
  const pairs: GamePair[] = [];

  for (const g of items) {
    const ans = g.meaning.trim();
    if (!g.pattern || !ans) continue;
    const key = `${g.pattern}|${ans}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    pairs.push({
      id: g.id,
      prompt: g.pattern,
      hint: g.formation || g.reading || g.romaji || "",
      answer: ans,
      answerSub: g.romaji || "",
      acceptedInputs: uniqueStrings([
        g.pattern,
        g.reading || "",
        g.romaji || "",
        ...splitTokens(ans),
      ]),
      primaryInput: g.romaji || g.reading || g.pattern,
    });
  }

  return {
    title,
    badge,
    topic: "vocabulary",
    level: level || "N5",
    pairs,
  };
}

/** Builds a full Dojo game session from the active Sentence lesson's key phrases & clauses. */
export function buildSentenceSession(lesson: SentenceLesson, siblingLessons: SentenceLesson[]): CustomGameSession {
  const seen = new Set<string>();
  const pairs: GamePair[] = [];

  const pushPart = (id: string, text: string, reading: string, role: string, meaning: string) => {
    const ans = meaning.trim();
    if (!text || !ans) return;
    const key = `${text}|${ans}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push({
      id,
      prompt: text,
      hint: reading || "",
      answer: ans,
      answerSub: role || "",
      acceptedInputs: uniqueStrings([reading || "", text, ...splitTokens(ans)]),
      primaryInput: reading || text,
    });
  };

  lesson.parts.forEach((p, idx) => pushPart(`${lesson.id}-p-${idx}`, p.text, p.reading, p.role, p.meaning));

  if (pairs.length < 8) {
    for (const sib of siblingLessons) {
      if (sib.id === lesson.id) continue;
      for (let i = 0; i < sib.parts.length && pairs.length < 12; i++) {
        const p = sib.parts[i];
        pushPart(`${sib.id}-p-${i}`, p.text, p.reading, p.role, p.meaning);
      }
      if (pairs.length >= 12) break;
    }
  }

  return {
    title: `${lesson.sourceRef || lesson.level} · ${lesson.title}`,
    badge: lesson.level || "N3",
    topic: "vocabulary",
    level: lesson.level || "N3",
    pairs,
  };
}

/** Builds a full Dojo game session from the active Kana script (Hiragana or Katakana). */
export function buildKanaSession(
  script: "hiragana" | "katakana",
  items: { character: string; reading: string; script: string }[]
): CustomGameSession {
  return {
    title: script === "hiragana" ? "Bảng Hiragana (46 chữ)" : "Bảng Katakana (46 chữ)",
    badge: script === "hiragana" ? "あ" : "ア",
    topic: "kana",
    level: "",
    pairs: items.map((k) => ({
      id: `${k.script}:${k.character}`,
      prompt: k.character,
      hint: k.script === "hiragana" ? "Hiragana" : "Katakana",
      answer: k.reading,
      answerSub: "",
      acceptedInputs: [k.reading, k.character],
      primaryInput: k.reading,
    })),
  };
}
