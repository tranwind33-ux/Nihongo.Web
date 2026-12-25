export interface GamePair {
  id: string;
  prompt: string;
  hint: string;
  answer: string;
  answerSub: string;
  acceptedInputs: string[];
  primaryInput: string;
}

export interface GamePoolResponse {
  topic: string;
  level: string;
  weakCount: number;
  pairs: GamePair[];
}

export interface WeakItem {
  key: string;
  topic: string;
  itemId: string;
  prompt: string;
  hint: string;
  answer: string;
  level: string;
  correctCount: number;
  wrongCount: number;
  accuracyPercent: number;
  severity: string;
  topicLabel: string;
}

export interface ProgressResponse {
  kanaRemembered: number;
  kanaTotal: number;
  kanjiRemembered: number;
  kanjiTotal: number;
  kanjiRememberedByLevel: Record<string, number>;
  kanjiTotalByLevel: Record<string, number>;
  quizCount: number;
  quizAccuracyPercent: number;
  weakTrackedCount: number;
  weakCount: number;
  weakAccuracyPercent: number;
  weakestTopic: string | null;
  weakestLevel: string | null;
  recommendation: string;
  topWeakItems: WeakItem[];
}

export interface Quiz10Question {
  id: string;
  word: string;
  reading: string;
  romaji: string;
  level: string;
  options: string[];
  correctIndex: number;
  meaningVi: string;
  exampleJa: string;
  exampleEn: string;
}
