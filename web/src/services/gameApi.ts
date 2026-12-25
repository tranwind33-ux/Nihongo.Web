import type { GamePoolResponse, ProgressResponse, Quiz10Question } from "../types";
import { deleteVoid, getCachedJson, getJson, invalidateCache, postVoid } from "./http";

export const gameApi = {
  quiz10: (level: string) => getJson<Quiz10Question[]>(`/api/quiz/questions?level=${encodeURIComponent(level)}`),
  recordQuizAttempt: async (level: string, correct: number, total: number) => {
    await postVoid("/api/quiz/attempt", { level, correct, total });
    invalidateCache("/api/progress");
  },
  gamePool: (topic: string, level: string, count: number, weakOnly: boolean) =>
    getJson<GamePoolResponse>(
      `/api/game/pool?topic=${encodeURIComponent(topic)}&level=${encodeURIComponent(level)}&count=${count}&weakOnly=${weakOnly}`
    ),
  recordWeakness: async (body: {
    topic: string;
    itemId: string;
    prompt: string;
    hint: string;
    answer: string;
    level: string;
    isCorrect: boolean;
  }) => {
    await postVoid("/api/weakness/record", body);
    invalidateCache("/api/progress");
  },
  dismissWeakness: async (key: string) => {
    await deleteVoid(`/api/weakness/${encodeURIComponent(key)}`);
    invalidateCache("/api/progress");
  },
  progress: () => getCachedJson<ProgressResponse>("/api/progress", 15_000),
};
