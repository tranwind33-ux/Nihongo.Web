import { getJson, invalidateCache, postJson } from "./http";

export type JlptExamMode = "standard" | "quick" | "section" | "weakness";
export type JlptSectionKey = "vocab" | "grammar" | "reading" | "listening";

export interface JlptSectionBlueprint {
  key: string;
  titleJa: string;
  titleVi: string;
  maxScore: number;
  minPassScore: number;
  questionCount: number;
}

export interface JlptLevelOverview {
  level: string;
  title: string;
  description: string;
  passScore: number;
  maxScore: number;
  standardDurationMinutes: number;
  quickDurationMinutes: number;
  sections: JlptSectionBlueprint[];
  attemptsCount: number;
  bestScore: number | null;
  hasPassed: boolean;
  weaknessCount: number;
}

/** Active exam question sent during the test (answer key & explanation are withheld server-side). */
export interface JlptExamQuestion {
  id: string;
  sectionKey: string;
  mondaiCode: string;
  mondaiTitle: string;
  prompt: string;
  subPrompt: string | null;
  passageJa: string | null;
  audioTextJa: string | null;
  options: string[];
}

export interface JlptExamPaper {
  examId: string;
  level: string;
  mode: JlptExamMode;
  focusSection: string;
  strictMode: boolean;
  maxAudioPlays: number | null;
  title: string;
  durationMinutes: number;
  maxScore: number;
  passScore: number;
  sections: JlptSectionBlueprint[];
  questions: JlptExamQuestion[];
}

export interface JlptSectionResult {
  key: string;
  titleVi: string;
  score: number;
  maxScore: number;
  minPassScore: number;
  passedSection: boolean;
  correct: number;
  total: number;
  timeSpentSeconds?: number;
}

export interface JlptMondaiStat {
  mondaiCode: string;
  mondaiTitle: string;
  sectionKey: string;
  correct: number;
  total: number;
  accuracyPercent: number;
  totalSeconds: number;
  avgSeconds: number;
}

export interface JlptExamAnswerSubmission {
  questionId: string;
  selectedIndex: number | null;
  timeSpentSeconds: number;
}

export interface JlptExamSubmitRequest {
  examId: string;
  durationSeconds: number;
  answers: JlptExamAnswerSubmission[];
  strictMode: boolean;
  focusViolations: number;
  focusAwaySeconds: number;
}

export interface JlptExamReviewItem {
  id: string;
  sectionKey: string;
  mondaiCode: string;
  mondaiTitle: string;
  prompt: string;
  subPrompt: string | null;
  passageJa: string | null;
  audioTextJa: string | null;
  options: string[];
  correctIndex: number;
  selectedIndex: number | null;
  isCorrect: boolean;
  timeSpentSeconds: number;
  explanationVi: string;
  weakTopic: string;
  weakItemId: string;
  weakPrompt: string;
  weakHint: string;
  weakAnswer: string;
}

export interface JlptExamAttempt {
  id: string;
  level: string;
  mode: string;
  totalScore: number;
  maxScore: number;
  passScore: number;
  passed: boolean;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  sections: JlptSectionResult[];
  completedAtUtc: string;
  focusSection: string;
  strictMode: boolean;
  focusViolations: number;
  focusAwaySeconds: number;
  hasReviewDetail: boolean;
}

export interface JlptExamAttemptDetail {
  attempt: JlptExamAttempt;
  mondaiStats: JlptMondaiStat[];
  questions: JlptExamReviewItem[];
}

export interface JlptExamCatalogResponse {
  levels: JlptLevelOverview[];
  recentAttempts: JlptExamAttempt[];
}

export const examApi = {
  catalog: () => getJson<JlptExamCatalogResponse>("/api/exams/jlpt/catalog"),
  generate: (
    level: string,
    mode: JlptExamMode = "standard",
    section?: JlptSectionKey,
    strict = false
  ) => {
    const params = new URLSearchParams({ level, mode });
    if (section) params.set("section", section);
    if (strict) params.set("strict", "true");
    return getJson<JlptExamPaper>(`/api/exams/jlpt/generate?${params.toString()}`);
  },
  submit: async (payload: JlptExamSubmitRequest) => {
    const res = await postJson<JlptExamAttemptDetail>("/api/exams/jlpt/submit", payload);
    invalidateCache("/api/progress");
    return res;
  },
  attemptDetail: (id: string) =>
    getJson<JlptExamAttemptDetail>(`/api/exams/jlpt/attempts/${encodeURIComponent(id)}`),
};
