export function NavIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    overview: "M3,10 L12,3 21,10 M5,9 L5,21 10,21 10,14 14,14 14,21 19,21 19,9",
    alphabet: "M3,5 L16,5 M9,2 L9,7 C9,13 6,18 3,20 M4,10 C6,14 10,17 13,18 M17,8 L12,21 M17,8 L22,21 M14,17 L20,17",
    vocabulary: "M7,6 L20,6 20,21 7,21 Z M16,3 L3,3 3,17 M11,11 L16,11 M11,15 L16,15",
    kanji: "M4,4 L20,4 20,20 4,20 Z M12,4 L12,20 M4,12 L20,12",
    grammar: "M12,5 L12,21 M12,5 C8,2 4,3 2,4 L2,19 C6,18 9,19 12,21 C15,19 18,18 22,19 L22,4 C18,3 15,2 12,5",
    lessons: "M4,5 L20,5 M4,10 L16,10 M4,15 L20,15 M4,20 L14,20",
    sentences: "M4,6 L20,6 M4,12 L18,12 M4,18 L12,18 M16,16 L20,20 M20,16 L16,20",
    review: "M20,7 A9,9 0 1 0 21,15 M20,2 L20,8 14,8 M12,6 L12,12 16,14",
    game: "M6,8 L18,8 C20.2,8 22,9.8 22,12 L21,17 C20.7,18.7 19.3,20 17.6,20 C16.4,20 15.3,19.4 14.7,18.4 L13.8,17 L10.2,17 L9.3,18.4 C8.7,19.4 7.6,20 6.4,20 C4.7,20 3.3,18.7 3,17 L2,12 C2,9.8 3.8,8 6,8 Z M8,11 L8,15 M6,13 L10,13",
    progress: "M3,3 L3,21 22,21 M8,16 L8,11 M14,16 L14,7 M20,16 L20,3",
    admin: "M12,2 L4,5.5 V11.5 C4,16.8 7.4,20.9 12,22 C16.6,20.9 20,16.8 20,11.5 V5.5 L12,2 Z M9.5,12 L11.2,13.7 L15,9.8",
  };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] || paths.overview} />
    </svg>
  );
}
