import type { RubySegment } from "../types";
import { isKanjiChar, JpText } from "./JpText";

interface Props {
  text: string;
  ruby?: RubySegment[] | null;
  showFurigana: boolean;
  /** Optional target word or grammar pattern to highlight prominently inside the sentence. */
  highlightWord?: string;
  onKanjiClick?: (ch: string) => void;
  className?: string;
}

/** Finds the best character span [start, end) to highlight inside `text`, including inflected stems. */
function findHighlightSpan(text: string, highlightWord?: string): { start: number; end: number } | null {
  const raw = highlightWord?.trim() || "";
  if (!raw) return null;

  // Strip common dictionary markers like ～ or 〜
  const cleaned = raw.replace(/^[～〜~・\s]+|[～〜~・\s]+$/g, "");
  if (!cleaned) return null;

  const exactIdx = text.indexOf(cleaned);
  if (exactIdx >= 0) {
    return { start: exactIdx, end: exactIdx + cleaned.length };
  }

  // Fallback for conjugated verbs/adjectives: match leading Kanji stem (e.g., 休む -> 休 in 休みます)
  const chars = [...cleaned];
  let kanjiPrefixLen = 0;
  while (kanjiPrefixLen < chars.length && isKanjiChar(chars[kanjiPrefixLen])) {
    kanjiPrefixLen++;
  }
  if (kanjiPrefixLen > 0 && kanjiPrefixLen < chars.length) {
    const stem = chars.slice(0, kanjiPrefixLen).join("");
    const stemIdx = text.indexOf(stem);
    if (stemIdx >= 0) {
      return { start: stemIdx, end: stemIdx + stem.length };
    }
  }

  return null;
}

/**
 * Renders a Japanese sentence with dictionary-aligned Furigana directly above each Kanji run,
 * prominent coral highlighting of a target word/pattern, and full-sentence Kanji hover context.
 * Toggling showFurigana only toggles <rt> visibility so layout height/width never shift (0px shift).
 */
export function RubySentence({
  text,
  ruby,
  showFurigana,
  highlightWord,
  onKanjiClick,
  className = "",
}: Props) {
  const span = findHighlightSpan(text, highlightWord);
  const hlStart = span?.start ?? -1;
  const hlEnd = span?.end ?? -1;

  // Fallback when server did not provide ruby segments
  if (!ruby || ruby.length === 0) {
    if (hlStart < 0) {
      return <JpText text={text} contextText={text} onKanjiClick={onKanjiClick} className={`ruby-sentence ${className}`} />;
    }
    return (
      <span className={`jp ruby-sentence ${className}`}>
        <JpText text={text.slice(0, hlStart)} contextText={text} contextOffset={0} onKanjiClick={onKanjiClick} />
        <mark className="jp-highlight">
          <JpText text={text.slice(hlStart, hlEnd)} contextText={text} contextOffset={hlStart} onKanjiClick={onKanjiClick} />
        </mark>
        <JpText text={text.slice(hlEnd)} contextText={text} contextOffset={hlEnd} onKanjiClick={onKanjiClick} />
      </span>
    );
  }

  let cursor = 0;
  return (
    <span className={`jp ruby-sentence ${className}`}>
      {ruby.map((seg, idx) => {
        const segStart = cursor;
        const segEnd = segStart + seg.text.length;
        cursor = segEnd;

        const overlapsHighlight = hlStart >= 0 && segStart < hlEnd && segEnd > hlStart;

        if (seg.ruby) {
          const inner = (
            <ruby className="jp-ruby">
              <JpText text={seg.text} contextText={text} contextOffset={segStart} onKanjiClick={onKanjiClick} />
              <rt className={showFurigana ? "" : "rt-hidden"} aria-hidden={!showFurigana}>
                {seg.ruby}
              </rt>
            </ruby>
          );
          return overlapsHighlight ? (
            <mark key={idx} className="jp-highlight">
              {inner}
            </mark>
          ) : (
            <span key={idx}>{inner}</span>
          );
        }

        if (!overlapsHighlight) {
          return <JpText key={idx} text={seg.text} contextText={text} contextOffset={segStart} onKanjiClick={onKanjiClick} />;
        }

        const localStart = Math.max(0, hlStart - segStart);
        const localEnd = Math.min(seg.text.length, hlEnd - segStart);
        return (
          <span key={idx}>
            {localStart > 0 && (
              <JpText
                text={seg.text.slice(0, localStart)}
                contextText={text}
                contextOffset={segStart}
                onKanjiClick={onKanjiClick}
              />
            )}
            <mark className="jp-highlight">
              <JpText
                text={seg.text.slice(localStart, localEnd)}
                contextText={text}
                contextOffset={segStart + localStart}
                onKanjiClick={onKanjiClick}
              />
            </mark>
            {localEnd < seg.text.length && (
              <JpText
                text={seg.text.slice(localEnd)}
                contextText={text}
                contextOffset={segStart + localEnd}
                onKanjiClick={onKanjiClick}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}
