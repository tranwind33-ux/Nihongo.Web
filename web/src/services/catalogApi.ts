import type {
  ClassroomSource,
  ClassroomSourceItems,
  GrammarPageResponse,
  HealthResponse,
  KanaGridResponse,
  KanjiCompound,
  KanjiDetail,
  KanjiDocuments,
  KanjiPageResponse,
  NotebookGrammarPage,
  VocabularyPageResponse,
} from "../types";
import { getCachedJson, invalidateCache, postJson } from "./http";

const STATIC_TTL = 10 * 60_000;
const CATALOG_TTL = 2 * 60_000;
const USER_TTL = 15_000;

export const catalogApi = {
  health: () => getCachedJson<HealthResponse>("/api/health", STATIC_TTL),
  kana: () => getCachedJson<KanaGridResponse>("/api/kana", USER_TTL),
  toggleKana: async (ch: string) => {
    const res = await postJson<{ character: string; remembered: boolean }>(`/api/kana/${encodeURIComponent(ch)}/remember`);
    invalidateCache("/api/kana", "/api/progress");
    return res;
  },
  vocabulary: (q: string, level: string, page: number, pageSize = 12, signal?: AbortSignal) =>
    getCachedJson<VocabularyPageResponse>(
      `/api/vocabulary?q=${encodeURIComponent(q)}&level=${encodeURIComponent(level)}&page=${page}&pageSize=${pageSize}`,
      CATALOG_TTL,
      signal
    ),
  kanji: (q: string, level: string, page: number, pageSize = 24, signal?: AbortSignal) =>
    getCachedJson<KanjiPageResponse>(
      `/api/kanji?q=${encodeURIComponent(q)}&level=${encodeURIComponent(level)}&page=${page}&pageSize=${pageSize}`,
      CATALOG_TTL,
      signal
    ),
  kanjiDetail: (ch: string) => getCachedJson<KanjiDetail>(`/api/kanji/${encodeURIComponent(ch)}`, STATIC_TTL),
  kanjiContextCompounds: (ch: string, text: string, index: number) =>
    getCachedJson<KanjiCompound[]>(
      `/api/kanji/${encodeURIComponent(ch)}/context?text=${encodeURIComponent(text)}&index=${index}`,
      STATIC_TTL
    ),
  kanjiDocuments: (ch: string) => getCachedJson<KanjiDocuments>(`/api/kanji/${encodeURIComponent(ch)}/documents`, STATIC_TTL),
  toggleKanji: async (ch: string) => {
    const res = await postJson<{ character: string; remembered: boolean }>(`/api/kanji/${encodeURIComponent(ch)}/remember`);
    invalidateCache("/api/kanji", "/api/classroom", "/api/courses/n3", "/api/progress");
    return res;
  },
  grammar: (q: string, level: string, page: number, pageSize = 10, signal?: AbortSignal) =>
    getCachedJson<GrammarPageResponse>(
      `/api/grammar?q=${encodeURIComponent(q)}&level=${encodeURIComponent(level)}&page=${page}&pageSize=${pageSize}`,
      CATALOG_TTL,
      signal
    ),
  notebookGrammar: (lessonId: string, q: string, signal?: AbortSignal) =>
    getCachedJson<NotebookGrammarPage>(
      `/api/grammar/notebook?lessonId=${encodeURIComponent(lessonId)}&q=${encodeURIComponent(q)}`,
      STATIC_TTL,
      signal
    ),
  classroomSources: () => getCachedJson<ClassroomSource[]>("/api/classroom/sources", STATIC_TTL),
  classroomItems: (id: string) => getCachedJson<ClassroomSourceItems>(`/api/classroom/${encodeURIComponent(id)}`, CATALOG_TTL),
};
