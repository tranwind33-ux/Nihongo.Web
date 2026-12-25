export interface RubySegment {
  text: string;
  ruby?: string;
}

const CLAUSE_DELIMITERS = new Set([
  "。", "、", "「", "」", "（", "）", "！", "？", "・", "\n", "『", "』", "＜", "＞", "：", ":", "[", "]",
]);

export function isKanjiRune(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toHiragana(s: string) {
  return s.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function isDigitChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x30 && code <= 0x39) || (code >= 0xff10 && code <= 0xff19);
}

function isAnnotatedChar(ch: string, readingHasDigits: boolean, prevIsDigit: boolean): boolean {
  if (isKanjiRune(ch) || ch === "々" || ch === "ヶ" || ch === "ヵ") return true;
  if (!readingHasDigits) {
    if (isDigitChar(ch)) return true;
    if (prevIsDigit && (ch === "％" || ch === "%" || ch === "," || ch === "，")) return true;
  }
  return false;
}

/**
 * Aligns a single word or clause against its Hiragana reading so EVERY Kanji run
 * receives its exact furigana directly straight above it (handling spaces, optional 〜/～, and numbers).
 */
export function alignClause(text: string, reading: string): RubySegment[] {
  let workText = text;
  let workReading = reading.trim();
  const prefixSegments: RubySegment[] = [];
  const suffixSegments: RubySegment[] = [];

  const leadTilde = workText.match(/^([～〜\s]+)/);
  if (leadTilde && !workReading.startsWith(leadTilde[1].trim())) {
    prefixSegments.push({ text: leadTilde[1] });
    workText = workText.slice(leadTilde[1].length);
  }
  const trailTilde = workText.match(/([～〜\s]+)$/);
  if (trailTilde && !workReading.endsWith(trailTilde[1].trim())) {
    suffixSegments.unshift({ text: trailTilde[1] });
    workText = workText.slice(0, -trailTilde[1].length);
  }

  const chars = [...workText];
  const readingHasDigits = [...workReading].some(isDigitChar);
  const hasAnnotatable = chars.some((c) => isKanjiRune(c) || c === "々" || (!readingHasDigits && isDigitChar(c)));
  if (!workReading || workText === workReading || !hasAnnotatable) {
    return [...prefixSegments, { text: workText }, ...suffixSegments];
  }

  const runs: { text: string; annotated: boolean }[] = [];
  let prevDigit = false;
  for (const ch of chars) {
    const ann = isAnnotatedChar(ch, readingHasDigits, prevDigit);
    prevDigit = isDigitChar(ch) || (prevDigit && (ch === "," || ch === "，"));
    if (runs.length > 0 && runs[runs.length - 1].annotated === ann) {
      runs[runs.length - 1].text += ch;
    } else {
      runs.push({ text: ch, annotated: ann });
    }
  }

  const annotatedCount = runs.filter((r) => r.annotated).length;
  if (annotatedCount === 0) return [...prefixSegments, { text: workText }, ...suffixSegments];
  if (annotatedCount > 14) return [...prefixSegments, { text: workText, ruby: workReading }, ...suffixSegments];

  const patternParts = runs.map((r) => {
    if (r.annotated) return "(.+?)";
    const hira = toHiragana(r.text);
    const parts = hira.split(/[\s\u3000]+/);
    return parts.map((p) => escapeRegExp(p)).join("[\\s\\u3000]*");
  });

  try {
    const cleanTarget = toHiragana(workReading);
    const match = cleanTarget.match(new RegExp("^" + patternParts.join("") + "$"));
    if (match) {
      let groupIdx = 1;
      let cursor = 0;
      const segments: RubySegment[] = [];
      for (const r of runs) {
        if (r.annotated) {
          const matchedText = match[groupIdx++];
          const ruby = workReading.slice(cursor, cursor + matchedText.length);
          cursor += matchedText.length;
          segments.push({ text: r.text, ruby });
        } else {
          const hira = toHiragana(r.text);
          const nonSpaceLen = hira.replace(/[\s\u3000]+/g, "").length;
          let seen = 0;
          while (cursor < workReading.length && seen < nonSpaceLen) {
            if (!/[\s\u3000]/.test(workReading[cursor])) seen++;
            cursor++;
          }
          while (cursor < workReading.length && /[\s\u3000]/.test(workReading[cursor]) && /[\s\u3000]$/.test(r.text)) {
            cursor++;
          }
          segments.push({ text: r.text });
        }
      }
      return [...prefixSegments, ...segments, ...suffixSegments];
    }
  } catch {
    // fallback below
  }

  return [...prefixSegments, { text: workText, ruby: workReading }, ...suffixSegments];
}

function splitByDelimiters(s: string): { text: string; isDelim: boolean }[] {
  const out: { text: string; isDelim: boolean }[] = [];
  let buf = "";
  for (const ch of s) {
    if (CLAUSE_DELIMITERS.has(ch)) {
      if (buf) { out.push({ text: buf, isDelim: false }); buf = ""; }
      out.push({ text: ch, isDelim: true });
    } else {
      buf += ch;
    }
  }
  if (buf) out.push({ text: buf, isDelim: false });
  return out;
}

/** Aligns furigana directly straight above each Kanji run for single words and full sentences. */
export function alignFurigana(word: string, reading: string): RubySegment[] {
  const cleanReading = (reading || "").trim();
  const readingHasDigits = [...cleanReading].some(isDigitChar);
  const hasAnnotatable = [...word].some((c) => isKanjiRune(c) || c === "々" || (!readingHasDigits && isDigitChar(c)));
  if (!cleanReading || word === cleanReading || !hasAnnotatable) {
    return [{ text: word }];
  }

  const normalizedReading =
    cleanReading.startsWith("(") && cleanReading.endsWith(")") && !word.startsWith("(")
      ? cleanReading.slice(1, -1).trim()
      : cleanReading;

  const wParts = splitByDelimiters(word);
  const rParts = splitByDelimiters(normalizedReading);

  const wDelims = wParts.filter((p) => p.isDelim).map((p) => p.text).join("|");
  const rDelims = rParts.filter((p) => p.isDelim).map((p) => p.text).join("|");

  if (wDelims.length > 0 && wDelims === rDelims && wParts.length === rParts.length) {
    const allSegments: RubySegment[] = [];
    for (let i = 0; i < wParts.length; i++) {
      if (wParts[i].isDelim) {
        allSegments.push({ text: wParts[i].text });
      } else {
        allSegments.push(...alignClause(wParts[i].text, rParts[i].text));
      }
    }
    return allSegments;
  }

  return alignClause(word, normalizedReading);
}
