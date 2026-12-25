/** Pictographic icon representing Furigana (small kana ruby bars above a Kanji frame). */
export function FuriganaIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Top ruby / furigana indicator dots */}
      <line x1="6" y1="4.5" x2="10" y2="4.5" strokeWidth="2.2" />
      <line x1="14" y1="4.5" x2="18" y2="4.5" strokeWidth="2.2" />
      {/* Kanji glyph pictogram (漢 / 日-style strokes) */}
      <rect x="5" y="9" width="14" height="11" rx="2" />
      <line x1="12" y1="9" x2="12" y2="20" />
      <line x1="5" y1="14.5" x2="19" y2="14.5" />
      {/* Diagonal slash when Furigana is turned OFF */}
      {!active && <line x1="3" y1="21" x2="21" y2="3" strokeWidth="2.2" />}
    </svg>
  );
}
