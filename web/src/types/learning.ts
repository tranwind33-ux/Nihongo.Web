import type { ExampleItem, GrammarItem, KanjiSummary, VocabularyItem } from "./catalog";

export interface SentencePart {
  text: string;
  reading: string;
  role: string;
  meaning: string;
  explanation?: string;
}

export interface SentenceNote {
  label: string;
  explanation: string;
}

export interface SentenceItem {
  japanese: string;
  reading: string;
  translation: string;
  grammar: string;
}

export interface SentenceQuiz {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface SentenceLesson {
  id: string;
  level: string;
  title: string;
  japanese: string;
  translation: string;
  context: string;
  predicate: string;
  core: string;
  parts: SentencePart[];
  particles: SentenceNote[];
  clauses: SentenceNote[];
  checkpoints: string[];
  topic?: string;
  sourceRef?: string;
  sentences?: SentenceItem[];
  quiz?: SentenceQuiz | null;
}

export interface NotebookLesson {
  id: string;
  title: string;
  count: number;
}

export interface NotebookGrammarEntry {
  id: string;
  lessonId: string;
  lessonTitle: string;
  pattern: string;
  meaning: string;
  formation: string;
  notes: string;
  examples: ExampleItem[];
  complexityTier?: "simple" | "medium" | "complex" | string;
}

export interface NotebookGrammarPage {
  lessons: NotebookLesson[];
  entries: NotebookGrammarEntry[];
}

export interface N3LessonSummary {
  id: string;
  order: number;
  title: string;
  goal: string;
  vocabCount: number;
  kanjiCount: number;
  grammarCount: number;
  questionCount: number;
  bestCorrect: number | null;
  bestTotal: number | null;
  isCompleted: boolean;
}

export interface N3CourseOverview {
  title: string;
  description: string;
  completedCount: number;
  totalCount: number;
  lessons: N3LessonSummary[];
}

export interface N3Question {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  kind?: "grammar" | "reading" | "dialogue" | string;
}

export interface N3DialogueLine {
  speaker: string;
  japanese: string;
  vietnamese: string;
}

export interface N3LessonDetail {
  id: string;
  order: number;
  title: string;
  goal: string;
  vocabulary: VocabularyItem[];
  kanji: KanjiSummary[];
  grammar: GrammarItem[];
  readingTitle: string;
  readingJapanese: string;
  readingVietnamese: string;
  dialogue: N3DialogueLine[];
  questions: N3Question[];
  bestCorrect: number | null;
  bestTotal: number | null;
}

export interface ReviewCard {
  id: string;
  kind: string;
  word: string;
  reading: string;
  meaningVi: string;
  level: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  dueAt: string;
}

export interface ReviewDeckResponse {
  totalCards: number;
  dueCount: number;
  reviewedToday: number;
  nextCard: ReviewCard | null;
  upcoming: ReviewCard[];
}

export interface MinnaVocabLessonSummary {
  id: string;
  number: number;
  level: string;
  title: string;
  count: number;
  quizletSetId?: string | null;
}

export interface MinnaVocabLessonDetail {
  id: string;
  number: number;
  level: string;
  title: string;
  items: VocabularyItem[];
  quizletSetId?: string | null;
}
