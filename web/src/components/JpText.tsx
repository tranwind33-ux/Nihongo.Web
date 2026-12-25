import { useKanjiHover } from "./KanjiHoverCard";

export function isKanjiChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
}

interface Props {
  text: string;
  onKanjiClick?: (ch: string) => void;
  className?: string;
  /** Optional full surrounding word or sentence used by KanjiHoverCard to prioritize attached compounds. */
  contextText?: string;
  /** UTF-16 start index of `text` inside `contextText`. */
  contextOffset?: number;
}

export function JpText({ text, onKanjiClick, className = "", contextText, contextOffset = 0 }: Props) {
  const { enterKanji, leaveKanji } = useKanjiHover();
  const fullContext = contextText ?? text;

  let utf16Cursor = contextText !== undefined ? contextOffset : 0;
  const nodes = [...text].map((ch, i) => {
    const chOffset = utf16Cursor;
    utf16Cursor += ch.length;
    return isKanjiChar(ch) ? (
      <span
        key={i}
        className="kanji-link"
        onMouseEnter={(e) => enterKanji(ch, e.currentTarget.getBoundingClientRect(), fullContext, chOffset)}
        onMouseLeave={leaveKanji}
        onClick={(e) => {
          if (!onKanjiClick) return;
          e.stopPropagation();
          leaveKanji();
          onKanjiClick(ch);
        }}
      >
        {ch}
      </span>
    ) : (
      <span key={i}>{ch}</span>
    );
  });

  return <span className={`jp ${className}`}>{nodes}</span>;
}
