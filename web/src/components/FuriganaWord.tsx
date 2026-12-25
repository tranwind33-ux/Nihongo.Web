import { alignFurigana } from "../services/furiganaAlign";
import { JpText } from "./JpText";

interface Props {
  word: string;
  reading?: string;
  showFurigana: boolean;
  onKanjiClick?: (ch: string) => void;
  className?: string;
  /** Reserve uniform ruby vertical space even for kana-only words (ideal for word lists/grids). */
  uniformHeight?: boolean;
  /** Optional larger surrounding sentence context for attached-compound hover lookup. */
  contextText?: string;
  contextOffset?: number;
}

/**
 * Renders Japanese words or sentences with Furigana aligned straight ABOVE each Kanji.
 * Always keeps <rt> in the DOM (toggling visibility/opacity only) so turning Furigana
 * on/off causes ZERO layout shift (0px height change, 0px width change).
 */
export function FuriganaWord({
  word,
  reading = "",
  showFurigana,
  onKanjiClick,
  className = "",
  uniformHeight = true,
  contextText,
  contextOffset = 0,
}: Props) {
  const segments = alignFurigana(word, reading);
  const hasRuby = segments.some((s) => s.ruby);
  const fullContext = contextText ?? word;
  const baseOffset = contextText !== undefined ? contextOffset : 0;

  if (!hasRuby) {
    if (!uniformHeight) {
      return (
        <span className={`jp furigana-word ${className}`}>
          <JpText text={word} onKanjiClick={onKanjiClick} contextText={fullContext} contextOffset={baseOffset} />
        </span>
      );
    }
    return (
      <span className={`jp furigana-word ${className}`}>
        <ruby className="jp-ruby">
          <JpText text={word} onKanjiClick={onKanjiClick} contextText={fullContext} contextOffset={baseOffset} />
          <rt className="rt-hidden" aria-hidden="true">{"\u200B"}</rt>
        </ruby>
      </span>
    );
  }

  let cursor = baseOffset;
  return (
    <span className={`jp furigana-word ${className}`}>
      {segments.map((seg, idx) => {
        const segOffset = cursor;
        cursor += seg.text.length;
        return seg.ruby ? (
          <ruby key={idx} className="jp-ruby">
            <JpText text={seg.text} onKanjiClick={onKanjiClick} contextText={fullContext} contextOffset={segOffset} />
            <rt className={showFurigana ? "" : "rt-hidden"} aria-hidden={!showFurigana}>
              {seg.ruby}
            </rt>
          </ruby>
        ) : (
          <span key={idx}>{seg.text}</span>
        );
      })}
    </span>
  );
}
