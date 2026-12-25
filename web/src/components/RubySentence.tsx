import type { RubySegment } from "../types";
import { JpText } from "./JpText";

interface Props {
  text: string;
  ruby?: RubySegment[] | null;
  showFurigana: boolean;
  /** Optional target word or grammar pattern to highlight in coral inside the sentence. */
  highlightWord?: string;
  onKanjiClick?: (ch: string) => void;
  className?: string;
}

/**
 * Renders a Japanese sentence with dictionary-aligned Furigana directly above each Kanji run,
 * optional bold coral highlighting of a target word/pattern, and full-sentence Kanji hover context.
 * Toggling showFurigana only toggles <rt> visibility so layout height never shifts (0px shift).
 */
export function RubySentence({
  text,
  ruby,
  showFurigana,
  highlightWord,
  onKanjiClick,
  className = "",
}: Props) {
  const hl = highlightWord?.trim() || "";
  const hlStart = hl.length > 0 ? text.indexOf(hl) : -1;
  const hlEnd = hlStart >= 0 ? hlStart + hl.length : -1;

  // Fallback when server did not provide ruby segments
  if (!ruby || ruby.length === 0) {
    if (hlStart < 0) {
      return <JpText text={text} contextText={text} onKanjiClick={onKanjiClick} className={className} />;
    }
    return (
      <span className={`jp ${className}`}>
        <JpText text={text.slice(0, hlStart)} contextText={text} contextOffset={0} onKanjiClick={onKanjiClick} />
        <strong style={{ color: "var(--accent-text)" }}>
          <JpText text={hl} contextText={text} contextOffset={hlStart} onKanjiClick={onKanjiClick} />
        </strong>
        <JpText text={text.slice(hlEnd)} contextText={text} contextOffset={hlEnd} onKanjiClick={onKanjiClick} />
      </span>
    );
  }

  let cursor = 0;
  return (
    <span className={`jp ${className}`}>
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
            <strong key={idx} style={{ color: "var(--accent-text)" }}>
              {inner}
            </strong>
          ) : (
            <span key={idx}>{inner}</span>
          );
        }

        // Plain segment (may contain partial highlight boundary, e.g. particle or okurigana)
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
            <strong style={{ color: "var(--accent-text)" }}>
              <JpText
                text={seg.text.slice(localStart, localEnd)}
                contextText={text}
                contextOffset={segStart + localStart}
                onKanjiClick={onKanjiClick}
              />
            </strong>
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
