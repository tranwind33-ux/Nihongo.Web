import type { AuthUser } from "./authApi";
import { deleteVoid, getJson, postJson, postVoid, putVoid } from "./http";
import type { JlptExamAttempt, JlptSectionResult } from "./examApi";

export interface AdminContentStats {
  vocabTotal: number;
  kanjiTotal: number;
  grammarTotal: number;
  grammarEnriched: number;
  minnaLessons: number;
  minnaItems: number;
  n3Lessons: number;
  sentenceLessons: number;
  classroomSources: number;
  vocabByLevel: Record<string, number>;
  kanjiByLevel: Record<string, number>;
  grammarByLevel: Record<string, number>;
}

export interface AdminGlobalWeakItem {
  itemKey: string;
  topic: string;
  level: string;
  prompt: string;
  hint: string;
  answer: string;
  learnersCount: number;
  totalWrong: number;
  totalCorrect: number;
  accuracyPercent: number;
}

export interface AdminAuditLog {
  id: number;
  adminUsername: string;
  action: string;
  target: string;
  detail: string;
  createdAtUtc: string;
}

export interface AdminStudentExamResult {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  examType: "JLPT" | "Quiz10";
  level: string;
  mode: string;
  score: number;
  maxScore: number;
  passed: boolean;
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  durationSeconds: number;
  sections: JlptSectionResult[];
  completedAtUtc: string;
  focusSection?: string;
  strictMode?: boolean;
  focusViolations?: number;
  focusAwaySeconds?: number;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  adminCount: number;
  disabledUsers: number;
  newUsersLast7Days: number;
  activeSessions: number;
  totalStudySeconds: number;
  totalStudySecondsToday: number;
  totalKanjiRemembered: number;
  totalKanaRemembered: number;
  totalVocabRemembered: number;
  totalFsrsCards: number;
  totalN3Completed: number;
  totalSentencesDone: number;
  totalDojoXp: number;
  totalQuizAttempts: number;
  avgQuizAccuracyPercent: number;
  totalJlptExams: number;
  totalJlptPassed: number;
  jlptPassRatePercent: number;
  totalWeaknessItems: number;
  backendName: string;
  databaseName: string;
  uptimeSeconds: number;
  memoryMb: number;
  dataRoot: string;
  startedAtUtc: string;
  content: AdminContentStats;
  topGlobalWeaknesses: AdminGlobalWeakItem[];
  topForgottenVocab: AdminGlobalWeakItem[];
  recentExamResults: AdminStudentExamResult[];
  recentAuditLogs: AdminAuditLog[];
  systemStudyDaily?: AdminStudyDay[];
  guestDevicesCount?: number;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "user" | "guest";
  isDisabled: boolean;
  createdAtUtc: string;
  lastLoginAtUtc: string | null;
  lastActiveAtUtc: string | null;
  activeSessions: number;
  studySecondsTotal: number;
  studySecondsToday: number;
  kanjiRemembered: number;
  kanaRemembered: number;
  vocabRemembered: number;
  fsrsCards: number;
  n3Completed: number;
  sentencesDone: number;
  dojoXp: number;
  weakItemsCount: number;
  topWeakTopic: string;
  quizAttempts: number;
  jlptExamsCount: number;
  jlptPassedCount: number;
  bestJlptScore: number | null;
}

export interface AdminUsersResponse {
  users: AdminUserSummary[];
  guestSummary: AdminUserSummary;
}

export interface AdminStudyDay {
  date: string;
  seconds: number;
}

export interface AdminUserWeakItem {
  itemKey: string;
  topic: string;
  level: string;
  prompt: string;
  hint: string;
  answer: string;
  wrongCount: number;
  correctCount: number;
  consecutiveWrongs: number;
  accuracyPercent: number;
  lastWrongAtUtc: string | null;
}

export interface AdminUserQuizAttempt {
  id: string;
  level: string;
  correct: number;
  total: number;
  accuracyPercent: number;
  completedAtUtc: string;
}

export interface AdminUserDetailResponse {
  user: AdminUserSummary;
  studySessionsCount: number;
  studyDaily: AdminStudyDay[];
  studyByPage: Record<string, number>;
  kanjiByLevel: Record<string, number>;
  recentRememberedKanji: string[];
  fsrsDueCount: number;
  fsrsTotalLapses: number;
  weakByTopic: Record<string, number>;
  topWeaknesses: AdminUserWeakItem[];
  fsrsForgottenCards: AdminUserWeakItem[];
  jlptExams: JlptExamAttempt[];
  quizAttempts: AdminUserQuizAttempt[];
}

export const adminApi = {
  overview: () => getJson<AdminOverviewResponse>("/api/admin/overview"),
  users: (q = "", role = "", status = "") => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    const qs = params.toString();
    return getJson<AdminUsersResponse>(`/api/admin/users${qs ? `?${qs}` : ""}`);
  },
  userDetail: (id: string) =>
    getJson<AdminUserDetailResponse>(`/api/admin/users/${encodeURIComponent(id)}/detail`),
  examResults: (level = "", type = "", q = "", limit = 100) => {
    const params = new URLSearchParams();
    if (level) params.set("level", level);
    if (type) params.set("type", type);
    if (q.trim()) params.set("q", q.trim());
    params.set("limit", String(limit));
    return getJson<AdminStudentExamResult[]>(`/api/admin/exam-results?${params.toString()}`);
  },
  createUser: (payload: { username: string; password: string; displayName?: string; role?: "admin" | "user" }) =>
    postJson<AuthUser>("/api/admin/users", payload),
  updateRole: (id: string, role: "admin" | "user") =>
    putVoid(`/api/admin/users/${encodeURIComponent(id)}/role`, { role }),
  setDisabled: (id: string, isDisabled: boolean) =>
    putVoid(`/api/admin/users/${encodeURIComponent(id)}/status`, { isDisabled }),
  resetPassword: (id: string, newPassword: string) =>
    postVoid(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, { newPassword }),
  revokeSessions: (id: string) =>
    postJson<{ revoked: number }>(`/api/admin/users/${encodeURIComponent(id)}/revoke-sessions`),
  deleteUser: (id: string) =>
    deleteVoid(`/api/admin/users/${encodeURIComponent(id)}`),
  purgeExpiredSessions: () =>
    postJson<{ purged: number }>("/api/admin/sessions/purge"),
  auditLogs: (limit = 50) =>
    getJson<AdminAuditLog[]>(`/api/admin/audit-logs?limit=${limit}`),
};
