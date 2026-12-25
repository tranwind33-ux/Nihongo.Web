export type PageKey =
  | "overview"
  | "alphabet"
  | "vocabulary"
  | "kanji"
  | "grammar"
  | "lessons"
  | "sentences"
  | "review"
  | "game"
  | "progress";

export interface NavItem {
  section?: string;
  key: PageKey;
  label: string;
}

export const NAV_ITEMS: NavItem[] = [
  { section: "HỌC", key: "overview", label: "Tổng quan" },
  { key: "alphabet", label: "Bảng chữ cái" },
  { key: "vocabulary", label: "Từ vựng" },
  { key: "kanji", label: "Kanji" },
  { key: "grammar", label: "Ngữ pháp" },
  { key: "lessons", label: "Bài học N3" },
  { key: "sentences", label: "Tập dịch câu" },
  { section: "LUYỆN", key: "review", label: "Ôn tập FSRS" },
  { key: "game", label: "Trò chơi" },
  { section: "THEO DÕI", key: "progress", label: "Tiến độ & Điểm yếu" },
];
