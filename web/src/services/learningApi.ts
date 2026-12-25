import type {
  MinnaVocabLessonDetail,
  MinnaVocabLessonSummary,
  N3CourseOverview,
  N3LessonDetail,
  ReviewDeckResponse,
  SentenceLesson,
} from "../types";
import { getCachedJson, invalidateCache, postJson, postVoid } from "./http";

export interface AddReviewCardItem {
  kind: string;
  itemId: string;
  word: string;
  reading: string;
  meaningVi: string;
  level: string;
}

export interface AddReviewItemsResponse {
  addedCount: number;
  alreadyExistedCount: number;
  deck: ReviewDeckResponse;
}

const STATIC_TTL = 10 * 60_000;
const COURSE_TTL = 2 * 60_000;
const USER_TTL = 15_000;

export const learningApi = {
  minnaVocabLessons: () => getCachedJson<MinnaVocabLessonSummary[]>("/api/vocabulary/minna", STATIC_TTL),
  minnaVocabLesson: (id: string) => getCachedJson<MinnaVocabLessonDetail>(`/api/vocabulary/minna/${encodeURIComponent(id)}`, STATIC_TTL),
  sentences: (level: string) => getCachedJson<SentenceLesson[]>(`/api/sentences?level=${encodeURIComponent(level)}`, STATIC_TTL),
  n3Course: () => getCachedJson<N3CourseOverview>("/api/courses/n3", COURSE_TTL),
  n3Lesson: (id: string) => getCachedJson<N3LessonDetail>(`/api/courses/n3/${encodeURIComponent(id)}`, COURSE_TTL),
  completeN3Lesson: async (id: string, correct: number, total: number) => {
    await postVoid(`/api/courses/n3/${encodeURIComponent(id)}/complete`, { correct, total });
    invalidateCache("/api/courses/n3", "/api/progress");
  },
  review: () => getCachedJson<ReviewDeckResponse>("/api/review", USER_TTL),
  addReviewBatch: async (kind: string, level: string, count = 10) => {
    const res = await postJson<ReviewDeckResponse>("/api/review/add-batch", { kind, level, count });
    invalidateCache("/api/review");
    return res;
  },
  addReviewItems: async (items: AddReviewCardItem[]) => {
    const res = await postJson<AddReviewItemsResponse>("/api/review/add-items", { items });
    invalidateCache("/api/review");
    return res;
  },
  rateReview: async (cardId: string, grade: number) => {
    const res = await postJson<ReviewDeckResponse>("/api/review/rate", { cardId, grade });
    invalidateCache("/api/review", "/api/progress");
    return res;
  },
};
