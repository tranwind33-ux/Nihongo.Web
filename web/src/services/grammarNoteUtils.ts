import type { ExampleItem, RubySegment } from "../types";

export interface CondensedNote {
  short: string;
  full: string;
  hasMore: boolean;
}

const MAX_SHORT_LEN = 155;

const OCR_NOISE_RE = /^(文型\s*[0-9０-９]+|練習しましょう|例[：:]|Q[：:]|A[：:]|[0-9０-９]+\s*[日月円時分]?|[✕×○〇]+|＝|=|→|★)/;
const VIETNAMESE_CHAR_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const KANA_ONLY_SHORT_RE = /^[\u3040-\u309f\u30a0-\u30ff\s・ー〜～]+$/;
const RULE_HINT_RE = /(※|\*|lưu ý|chú ý|cách dùng|dùng khi|không dùng|khác với|phân biệt|lịch sự|thể ngắn|ngoại lệ|nhóm\s*[123I]|trợ từ|đứng sau|đứng trước)/i;

function truncateCleanly(text: string, maxLen = MAX_SHORT_LEN): { short: string; truncated: boolean } {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return { short: clean, truncated: false };

  // Prefer cutting at first sentence ending if it's reasonably informative (>= 45 chars)
  const sentMatch = clean.slice(0, maxLen + 10).match(/^(.{45,}?[.!?。])\s/);
  if (sentMatch && sentMatch[1].length <= maxLen) {
    return { short: sentMatch[1].trim(), truncated: clean.length > sentMatch[1].length + 4 };
  }

  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s-]+$/, "");
  return { short: trimmed + "…", truncated: true };
}

/**
 * Condenses verbose OpenJLPT notes or raw Minna OCR slide dumps into a crisp,
 * 1–2 line Vietnamese takeaway suitable for the yellow mnemonic strip.
 */
export function condenseGrammarNote(rawNote: string | undefined | null, meaning = ""): CondensedNote {
  const raw = (rawNote || "").trim();
  if (!raw) return { short: "", full: "", hasMore: false };

  const isMultilineDump = raw.includes("\n") && (raw.split(/\r?\n/).length >= 3 || raw.length > 180);

  if (!isMultilineDump) {
    const { short, truncated } = truncateCleanly(raw, MAX_SHORT_LEN);
    return { short, full: raw, hasMore: truncated };
  }

  // Filter out broken OCR furigana lines and slide headers from Minna NotebookLM notes
  const meaningNorm = meaning.trim().toLowerCase();
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => {
      if (l.length < 6) return false;
      if (OCR_NOISE_RE.test(l)) return false;
      if (KANA_ONLY_SHORT_RE.test(l) && l.length < 18) return false;
      if (/^Ý nghĩa\s*[:：]?$/i.test(l)) return false;
      if (meaningNorm && l.toLowerCase() === meaningNorm) return false;
      return true;
    });

  // 1) Prioritize explicit Vietnamese rule / caution lines (※, Lưu ý, Dùng khi...)
  const ruleLines = lines.filter((l) => VIETNAMESE_CHAR_RE.test(l) && RULE_HINT_RE.test(l));
  // 2) Fallback to clean Vietnamese explanation lines
  const viLines = lines.filter((l) => VIETNAMESE_CHAR_RE.test(l) && l.length >= 14);

  const chosen = (ruleLines.length > 0 ? ruleLines : viLines)
    .map((l) => l.replace(/^[※＊*•\-–]+\s*/, "").replace(/^Ý nghĩa\s*[:：]\s*/i, "").trim())
    .filter((l) => l.length >= 10);

  if (chosen.length === 0) {
    return { short: "", full: raw, hasMore: false };
  }

  const deduped: string[] = [];
  for (const line of chosen) {
    if (!deduped.some((d) => d.toLowerCase().includes(line.toLowerCase()))) {
      deduped.push(line);
    }
    if (deduped.join(" · ").length >= MAX_SHORT_LEN) break;
  }

  const combined = deduped.join(" · ");
  const { short, truncated } = truncateCleanly(combined, MAX_SHORT_LEN);
  const fullClean = deduped.join("\n");
  return {
    short,
    full: fullClean.length > short.length + 10 ? fullClean : raw,
    hasMore: truncated || deduped.length > 2,
  };
}

export interface FormulaLine {
  tokens: string[];
}

/** Parses a grammar formation string into visual building-block rows split on `+` / `＋`. */
export function parseFormulaLines(formation: string | undefined | null): FormulaLine[] {
  const raw = (formation || "").trim();
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 4)
    .map((line) => ({
      tokens: line
        .split(/\s*[+＋]\s*/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    }))
    .filter((l) => l.tokens.length > 0);
}

export interface RelatedConjugationHint {
  tab: "verb" | "i-adj" | "na-adj" | "noun" | "rules";
  formKey?: string;
  label: string;
}

/** Detects which conjugation tree is directly related to a grammar pattern or its formation. */
export function detectRelatedConjugation(pattern: string, formation = ""): RelatedConjugationHint | null {
  const hay = `${pattern} ${formation}`;
  if (/V\s*ない|〜ない|なければ|ないで/.test(hay)) return { tab: "verb", formKey: "nai", label: "Xem cây chia thể ない" };
  if (/V\s*て|〜て|ても|てから|ている|てください|てはいけない/.test(hay)) return { tab: "verb", formKey: "te", label: "Xem sơ đồ chia thể て" };
  if (/V\s*た|〜た|たり|たら|たことがある/.test(hay)) return { tab: "verb", formKey: "ta", label: "Xem sơ đồ chia thể た" };
  if (/V\s*ます|ます形|〜たい/.test(hay)) return { tab: "verb", formKey: "masu", label: "Xem cây chia thể ます" };
  if (/可能|ことができる/.test(hay)) return { tab: "verb", formKey: "potential", label: "Xem cây thể khả năng" };
  if (/意向|〜よう|〜おう/.test(hay)) return { tab: "verb", formKey: "volitional", label: "Xem cây thể ý chí" };
  if (/受身|られる/.test(hay)) return { tab: "verb", formKey: "passive", label: "Xem cây thể bị động" };
  if (/使役|させる/.test(hay)) return { tab: "verb", formKey: "causative", label: "Xem cây thể sai khiến" };
  if (/ば|条件/.test(hay)) return { tab: "verb", formKey: "ba", label: "Xem cây điều kiện ば" };
  if (/い形容詞|Aい|〜い|〜くない|〜く/.test(hay)) return { tab: "i-adj", label: "Xem cây chia Tính từ -い" };
  if (/な形容詞|Aな|〜な/.test(hay)) return { tab: "na-adj", label: "Xem cây chia Tính từ -な" };
  if (/V\s*る|辞書形|普通形/.test(hay)) return { tab: "rules", label: "Xem cây phân nhóm động từ" };
  return null;
}

/** Localizes common English OpenJLPT formula tokens into natural Vietnamese study labels. */
export function localizeFormulaToken(token: string): string {
  let out = token.trim();
  const replacements: [RegExp, string][] = [
    [/\bVerb\s*\((?:dictionary|dict)(?:\s*form)?\)/gi, "Động từ (thể từ điển)"],
    [/\bVerb\s*\((?:masu-?stem|stem)\)/gi, "Động từ (bỏ ます)"],
    [/\bVerb\s*\((?:te|て)-?form\)/gi, "Động từ (thể て)"],
    [/\bVerb\s*\((?:ta|た)-?form\)/gi, "Động từ (thể た)"],
    [/\bVerb\s*\((?:nai|ない)-?form\)/gi, "Động từ (thể ない)"],
    [/\bVerb\s*\(plain(?:\s*form)?\)/gi, "Động từ (thể ngắn)"],
    [/\bPlain\s*form\b/gi, "Thể ngắn"],
    [/\bDictionary\s*form\b/gi, "Thể từ điển"],
    [/\b(?:i|い)-?adjectives?\b/gi, "Tính từ -い"],
    [/\b(?:i|い)-?adj\b/gi, "Tính từ -い"],
    [/\b(?:na|な)-?adjectives?\b/gi, "Tính từ -な"],
    [/\b(?:na|な)-?adj\b/gi, "Tính từ -な"],
    [/\bSentences?\b/gi, "Mệnh đề"],
    [/\bClauses?\b/gi, "Mệnh đề"],
    [/\bPhrases?\b/gi, "Cụm từ"],
    [/\bVerbs?\b/gi, "Động từ"],
    [/\bNouns?\b/gi, "Danh từ"],
    [/\bAdjectives?\b/gi, "Tính từ"],
  ];
  for (const [re, vi] of replacements) {
    out = out.replace(re, vi);
  }
  return out;
}

/** Extracts clean Japanese surface token candidates from a grammar pattern string. */
export function extractPatternCandidates(pattern: string): string[] {
  const withoutParens = pattern
    .replace(/\([^)]*\)/g, "")
    .replace(/（[^）]*）/g, "")
    .trim();
  const rawParts = withoutParens
    .split(/[/／|｜]/)
    .map((p) => p.replace(/^[〜～~\s・]+|[〜～~\s・。]+$/g, "").trim())
    .filter((p) => p.length > 0 && /[\u3040-\u30ff\u4e00-\u9fff]/.test(p));

  const out: string[] = [];
  const push = (s: string) => {
    if (s.length > 0 && !out.includes(s)) out.push(s);
  };
  for (const p of rawParts) {
    // Handle split patterns like あまり〜ない -> keep first segment too
    if (/[〜～~]/.test(p)) {
      for (const piece of p.split(/[〜～~]+/).map((x) => x.trim()).filter(Boolean)) push(piece);
    } else {
      push(p);
      // Polite variants commonly appearing in N5/N4 example sentences
      if (p.endsWith("いけない")) push(p.slice(0, -4) + "いけません");
      if (p.endsWith("ある")) push(p.slice(0, -2) + "あります");
      if (p.endsWith("いる")) push(p.slice(0, -2) + "います");
      if (p.endsWith("できる")) push(p.slice(0, -3) + "できます");
      if (p.endsWith("なる")) push(p.slice(0, -2) + "なります");
      if (p.endsWith("する")) push(p.slice(0, -2) + "します");
      if (p.endsWith("ない")) push(p.slice(0, -2) + "ません");
    }
  }
  return out;
}

/** Locates the best matching span of a grammar pattern inside a Japanese example sentence. */
export function findPatternSpanInSentence(sentence: string, pattern: string): { start: number; end: number; matched: string } | null {
  const candidates = extractPatternCandidates(pattern);
  for (const cand of candidates) {
    if (cand.length === 1) {
      // Prefer clause connector before comma (e.g. 安いですが、 / すみませんが、)
      const beforeComma = sentence.indexOf(cand + "、");
      if (beforeComma > 0) return { start: beforeComma, end: beforeComma + 1, matched: cand };
      const afterDesu = sentence.indexOf("です" + cand);
      if (afterDesu >= 0) return { start: afterDesu + 2, end: afterDesu + 3, matched: cand };
      const afterMasu = sentence.indexOf("ます" + cand);
      if (afterMasu >= 0) return { start: afterMasu + 2, end: afterMasu + 3, matched: cand };
      const plainIdx = sentence.indexOf(cand);
      if (plainIdx > 0) return { start: plainIdx, end: plainIdx + 1, matched: cand };
    } else {
      const idx = sentence.indexOf(cand);
      if (idx >= 0) return { start: idx, end: idx + cand.length, matched: cand };
    }
  }
  return null;
}

/** Slices a RubySegment array to a UTF-16 character range [start, end) while preserving Kanji ruby alignment. */
export function sliceRubySegments(ruby: RubySegment[] | undefined | null, start: number, end: number): RubySegment[] | undefined {
  if (!ruby || ruby.length === 0 || end <= start) return undefined;
  const result: RubySegment[] = [];
  let cursor = 0;
  for (const seg of ruby) {
    const segStart = cursor;
    const segEnd = cursor + seg.text.length;
    cursor = segEnd;
    if (segEnd <= start || segStart >= end) continue;
    const localStart = Math.max(0, start - segStart);
    const localEnd = Math.min(seg.text.length, end - segStart);
    if (localStart === 0 && localEnd === seg.text.length) {
      result.push(seg);
    } else {
      result.push({ text: seg.text.slice(localStart, localEnd) });
    }
  }
  return result.length > 0 ? result : undefined;
}

export interface ClauseDiagramModel {
  kind: "two-clause" | "formula-flow";
  leftTitle: string;
  leftFormulaTokens: string[];
  leftExampleText: string;
  leftExampleRuby?: RubySegment[];
  connector: string;
  rightTitle: string;
  rightExampleText: string;
  rightExampleRuby?: RubySegment[];
  rightMeaning: string;
}

/**
 * Builds the Tier-2 visual structure / 2-clause diagram for Mẫu 3 directly from the
 * authentic formula and lead example sentence (zero fabricated Japanese text).
 */
export function buildClauseDiagram(
  pattern: string,
  formation: string | undefined | null,
  meaning: string,
  examples: ExampleItem[]
): ClauseDiagramModel {
  const lines = parseFormulaLines(formation);
  const firstTokens = (lines[0]?.tokens ?? []).map(localizeFormulaToken);
  const primaryCore = extractPatternCandidates(pattern)[0] || pattern;

  // Separate pre-pattern building blocks from the trailing pattern token
  const leftFormulaTokens =
    firstTokens.length > 1 ? firstTokens.slice(0, -1) : firstTokens.length === 1 ? firstTokens : ["Mệnh đề / Từ loại"];

  // Look for an example that splits cleanly into two real clauses around the pattern
  for (const ex of examples) {
    const span = findPatternSpanInSentence(ex.japanese, pattern);
    if (!span) continue;
    let afterStart = span.end;
    const hasCommaAfter = ex.japanese[afterStart] === "、";
    if (hasCommaAfter) afterStart += 1;

    const leftText = ex.japanese.slice(0, span.start).trim();
    const rightText = ex.japanese.slice(afterStart).trim();
    const meaningfulRight = rightText.replace(/[。！？.!?]/g, "").trim();

    if (leftText.length >= 2 && meaningfulRight.length >= 2) {
      return {
        kind: "two-clause",
        leftTitle: "Vế 1 · Tiền đề / Cấu trúc",
        leftFormulaTokens,
        leftExampleText: leftText,
        leftExampleRuby: sliceRubySegments(ex.ruby, 0, span.start),
        connector: `+ ${span.matched}${hasCommaAfter ? "、" : ""}`,
        rightTitle: "Vế 2 · Nội dung nối tiếp",
        rightExampleText: rightText,
        rightExampleRuby: sliceRubySegments(ex.ruby, afterStart, ex.japanese.length),
        rightMeaning: ex.vietnamese || ex.english || meaning,
      };
    }
  }

  // Single-clause pattern (pattern sits at sentence end, e.g. 〜てはいけない / 〜たい / 〜ことができる)
  const lead = examples[0];
  const leadSpan = lead ? findPatternSpanInSentence(lead.japanese, pattern) : null;
  return {
    kind: "formula-flow",
    leftTitle: "Thành phần đứng trước",
    leftFormulaTokens,
    leftExampleText: lead && leadSpan && leadSpan.start > 0 ? lead.japanese.slice(0, leadSpan.start) : "",
    leftExampleRuby: lead && leadSpan && leadSpan.start > 0 ? sliceRubySegments(lead.ruby, 0, leadSpan.start) : undefined,
    connector: `+ ${leadSpan?.matched || primaryCore}`,
    rightTitle: "Ý nghĩa áp dụng",
    rightExampleText: meaning,
    rightMeaning: lead?.vietnamese || lead?.english || "",
  };
}

export interface GrammarPeerItem {
  id: string;
  pattern: string;
  meaning: string;
}

export interface GrammarMiniQuiz {
  kind: "fill-blank" | "meaning";
  totalCandidates: number;
  beforeText: string;
  beforeRuby?: RubySegment[];
  afterText: string;
  afterRuby?: RubySegment[];
  fullSentence: string;
  cueVi: string;
  promptText: string;
  options: string[];
  correctOption: string;
  explanationVi: string;
}

const FALLBACK_PARTICLE_DISTRACTORS = [
  "が", "から", "ので", "けど", "と", "ても", "のに", "たり", "ながら", "ば", "なら", "まで", "より", "ほど", "しか", "だけ",
];

function deterministicHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let state = deterministicHash(seedStr) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a deterministic 1-question micro-check directly from the grammar item's real
 * example sentences and peer items in the same lesson/level (never invents sentences).
 */
export function buildGrammarMiniQuiz(
  pattern: string,
  meaning: string,
  examples: ExampleItem[],
  peers: GrammarPeerItem[],
  seed = 0
): GrammarMiniQuiz | null {
  if (!pattern.trim()) return null;

  const matchedExamples = examples
    .map((ex) => ({ ex, span: findPatternSpanInSentence(ex.japanese, pattern) }))
    .filter((x): x is { ex: ExampleItem; span: NonNullable<ReturnType<typeof findPatternSpanInSentence>> } => x.span !== null);

  if (matchedExamples.length > 0) {
    const chosen = matchedExamples[((seed % matchedExamples.length) + matchedExamples.length) % matchedExamples.length];
    const correct = chosen.span.matched;
    const targetLen = correct.length;

    // Gather plausible peer pattern tokens with similar length first
    const peerTokens: string[] = [];
    const seen = new Set<string>([correct]);
    for (const peer of peers) {
      const cand = extractPatternCandidates(peer.pattern)[0];
      if (!cand || seen.has(cand)) continue;
      if (cand.length > 8) continue;
      // Avoid substring collisions that might accidentally also be grammatically identical
      if (cand === correct) continue;
      seen.add(cand);
      peerTokens.push(cand);
    }
    peerTokens.sort((a, b) => Math.abs(a.length - targetLen) - Math.abs(b.length - targetLen));

    const distractors: string[] = [];
    for (const tok of peerTokens) {
      distractors.push(tok);
      if (distractors.length >= 3) break;
    }
    if (distractors.length < 3) {
      for (const fb of FALLBACK_PARTICLE_DISTRACTORS) {
        if (!seen.has(fb)) {
          seen.add(fb);
          distractors.push(fb);
          if (distractors.length >= 3) break;
        }
      }
    }

    const options = deterministicShuffle([correct, ...distractors.slice(0, 3)], `${pattern}|${seed}|${chosen.ex.japanese}`);
    return {
      kind: "fill-blank",
      totalCandidates: matchedExamples.length,
      beforeText: chosen.ex.japanese.slice(0, chosen.span.start),
      beforeRuby: sliceRubySegments(chosen.ex.ruby, 0, chosen.span.start),
      afterText: chosen.ex.japanese.slice(chosen.span.end),
      afterRuby: sliceRubySegments(chosen.ex.ruby, chosen.span.end, chosen.ex.japanese.length),
      fullSentence: chosen.ex.japanese,
      cueVi: chosen.ex.vietnamese || chosen.ex.english || meaning,
      promptText: "Chọn mẫu ngữ pháp điền vào chỗ trống",
      options,
      correctOption: correct,
      explanationVi: `「${pattern}」 → ${meaning}`,
    };
  }

  // Fallback: Meaning recognition check using peer grammar items
  if (!meaning.trim()) return null;
  const seenM = new Set<string>([meaning.trim()]);
  const distractors: string[] = [];
  for (const peer of peers) {
    const m = peer.meaning.trim();
    if (!m || seenM.has(m)) continue;
    seenM.add(m);
    distractors.push(m);
    if (distractors.length >= 3) break;
  }
  if (distractors.length < 2) return null;

  return {
    kind: "meaning",
    totalCandidates: 1,
    beforeText: "",
    afterText: "",
    fullSentence: examples[0]?.japanese || pattern,
    cueVi: "",
    promptText: `Mẫu ngữ pháp 「${pattern}」 có nghĩa là gì?`,
    options: deterministicShuffle([meaning.trim(), ...distractors], `${pattern}|meaning|${seed}`),
    correctOption: meaning.trim(),
    explanationVi: `「${pattern}」 có nghĩa là: ${meaning}`,
  };
}

