/** Normalizes Vietnamese (diacritic-free + đ→d) & Kana (Katakana→Hiragana) for forgiving search. */
export function normalizeSearchText(input: string): string {
  return (input || "")
    .trim()
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/** Returns true if any candidate field matches the search query (accent- & kana-insensitive). */
export function matchesQuery(query: string, ...fields: (string | undefined | null)[]): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  return fields.some((f) => f && normalizeSearchText(f).includes(q));
}
