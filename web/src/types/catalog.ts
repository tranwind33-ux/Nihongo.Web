export interface HealthResponse {
  status: string;
  backend: string;
  databaseName: string;
  vocabularyCount: number;
  kanjiCount: number;
  grammarCount: number;
}

export interface KanaItem {
  character: string;
  reading: string;
  script: string;
  remembered: boolean;
}

export interface KanaGridResponse {
  hiragana: KanaItem[];
  katakana: KanaItem[];
  rememberedCount: number;
  totalCount: number;
}

export interface RubySegment {
  text: string;
  ruby?: string | null;
}

export interface ExampleItem {
  japanese: string;
  english: string;
  vietnamese: string;
  ruby?: RubySegment[];
  label?: string;
}

export interface VocabularyItem {
  id: string;
  word: string;
  reading: string;
  romaji: string;
  level: string;
  meaningVi: string;
  meaningsEn: string[];
  examples: ExampleItem[];
  hanViet?: string;
}

export interface VocabularyPageResponse {
  items: VocabularyItem[];
  totalMatches: number;
  page: number;
  pageSize: number;
  levelCounts: Record<string, number>;
}

export interface KanjiSummary {
  character: string;
  level: string;
  strokes: number;
  hanViet: string;
  meaningVi: string;
  remembered: boolean;
}

export interface KanjiPageResponse {
  items: KanjiSummary[];
  totalMatches: number;
  page: number;
  pageSize: number;
  levelCounts: Record<string, number>;
  rememberedCount: number;
}

export interface StrokePath {
  order: number;
  path: string;
  componentId: string;
}

export interface KanjiComponent {
  id: string;
  element: string;
  name: string;
  meaning: string;
  position: string;
  strokeNumbers: number[];
}

export interface KanjiCompound {
  id: string;
  word: string;
  reading: string;
  hanViet: string;
  meaningVi: string;
  level: string;
  exampleJa?: string;
  exampleEn?: string;
  exampleRuby?: RubySegment[];
}

export interface KanjiDocPage {
  url: string;
  caption: string;
}

export interface KanjiDocSource {
  sourceId: string;
  title: string;
  pages: KanjiDocPage[];
}

export interface KanjiDocuments {
  character: string;
  sources: KanjiDocSource[];
}

export interface KanjiDetail {
  character: string;
  level: string;
  strokes: number;
  radical: string;
  radicalNumber: number | null;
  hanViet: string;
  meaningVi: string;
  meaningsEn: string[];
  onyomi: string[];
  kunyomi: string[];
  remembered: boolean;
  strokePaths: StrokePath[];
  components: KanjiComponent[];
  compounds: KanjiCompound[];
}

export interface GrammarItem {
  id: string;
  pattern: string;
  reading: string;
  romaji: string;
  level: string;
  meaningVi: string;
  meaningEn: string;
  formation: string;
  notes: string;
  examples: ExampleItem[];
  complexityTier?: "simple" | "medium" | "complex" | string;
}

export interface GrammarPageResponse {
  items: GrammarItem[];
  totalMatches: number;
  page: number;
  pageSize: number;
  levelCounts: Record<string, number>;
}

export interface ClassroomSource {
  id: string;
  title: string;
  kanjiCount: number;
  vocabCount: number;
}

export interface ClassroomSourceItems {
  id: string;
  title: string;
  kanji: KanjiSummary[];
  vocabulary: VocabularyItem[];
}
