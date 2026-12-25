import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { useApp } from "../../contexts/AppContext";
import { useMobileHideBottomNav } from "../../contexts/MobileTopBarContext";
import { api, examApi, speakJa, stopSpeaking } from "../../services";
import type {
  JlptExamAttempt,
  JlptExamAttemptDetail,
  JlptExamCatalogResponse,
  JlptExamMode,
  JlptExamPaper,
  JlptSectionKey,
} from "../../services/examApi";

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const DRAFT_STORAGE_KEY = "nihongo.jlpt.draft.v1";

const SECTION_LABELS: Record<string, string> = {
  vocab: "Chữ viết & Từ vựng",
  grammar: "Ngữ pháp",
  reading: "Đọc hiểu",
  listening: "Nghe hiểu",
  weakness: "Phục thù Điểm yếu",
};

interface SavedExamDraft {
  ownerId?: string;
  paper: JlptExamPaper;
  answers: Record<string, number>;
  flagged: string[];
  playCount: Record<string, number>;
  questionSeconds: Record<string, number>;
  currentIdx: number;
  startedAtMs: number;
  endsAtMs: number;
  focusViolations: number;
  focusAwaySeconds: number;
}

interface Props {
  onExamActiveChange?: (active: boolean) => void;
  onGoToFsrs?: () => void;
}

function formatTimer(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatDurationVi(sec: number): string {
  if (sec < 60) return `${sec} giây`;
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return r > 0 ? `${m} phút ${r} giây` : `${m} phút`;
}

function formatExamDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function modeBadgeText(mode: string, focusSection?: string): string {
  if (mode === "quick") return "Thi nhanh";
  if (mode === "weakness") return "Phục thù Điểm yếu";
  if (mode === "section") return `Chuyên sâu ${SECTION_LABELS[focusSection || ""] || focusSection || ""}`.trim();
  return "Đề chuẩn 4 phần";
}

function loadValidDraft(expectedOwnerId: string): SavedExamDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedExamDraft;
    if (!parsed?.paper?.examId || !Array.isArray(parsed.paper.questions) || parsed.paper.questions.length === 0) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }
    if (!parsed.endsAtMs || parsed.endsAtMs <= Date.now() + 2000) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }
    if ((parsed.ownerId ?? "guest") !== expectedOwnerId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearSavedDraft() {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {}
}

function exitFullscreenSafe() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch {}
}

export function JlptExamPanel({ onExamActiveChange, onGoToFsrs }: Props) {
  const { user, setReviewDueCount } = useApp();
  const ownerId = user?.id ?? "guest";
  const [catalog, setCatalog] = useState<JlptExamCatalogResponse | null>(null);
  const [selectedLevel, setSelectedLevel] = useState("N5");
  const [strictChoice, setStrictChoice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [loadingAttemptId, setLoadingAttemptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Resume draft state (isolated per signed-in user / guest)
  const [savedDraft, setSavedDraft] = useState<SavedExamDraft | null>(() => loadValidDraft(ownerId));

  useEffect(() => {
    setSavedDraft(loadValidDraft(ownerId));
  }, [ownerId]);

  // Active exam state
  const [paper, setPaper] = useState<JlptExamPaper | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  const [playCount, setPlayCount] = useState<Record<string, number>>({});
  const [questionSeconds, setQuestionSeconds] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [endsAtMs, setEndsAtMs] = useState(0);
  const [focusViolations, setFocusViolations] = useState(0);
  const [focusAwaySeconds, setFocusAwaySeconds] = useState(0);
  const [focusNotice, setFocusNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [audioSlow, setAudioSlow] = useState(false);

  // Result / Review state (from either freshly submitted exam or historical attempt lookup)
  const [detail, setDetail] = useState<JlptExamAttemptDetail | null>(null);
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong">("all");
  const [fsrsPushBusy, setFsrsPushBusy] = useState(false);
  const [fsrsPushResult, setFsrsPushResult] = useState<{ added: number; existed: number } | null>(null);

  const submittingRef = useRef(false);
  const awaySinceRef = useRef<number | null>(null);

  const isActiveExam = Boolean(paper && !detail);

  useMobileHideBottomNav(isActiveExam);

  useEffect(() => {
    onExamActiveChange?.(isActiveExam);
    return () => onExamActiveChange?.(false);
  }, [isActiveExam, onExamActiveChange]);

  useEffect(() => {
    if (!paletteOpen && !sectionMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setSectionMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, sectionMenuOpen]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await examApi.catalog();
      setCatalog(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách kỳ thi JLPT.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    return () => {
      stopSpeaking();
      exitFullscreenSafe();
    };
  }, [loadCatalog]);

  // Track fullscreen status
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const requestFullscreenSafe = useCallback(() => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {}
  }, []);

  const startExam = useCallback(
    async (level: string, mode: JlptExamMode, section?: JlptSectionKey) => {
      setStarting(true);
      setError(null);
      stopSpeaking();
      try {
        const next = await examApi.generate(level, mode, section, strictChoice);
        const now = Date.now();
        const ends = now + next.durationMinutes * 60_000;
        clearSavedDraft();
        setSavedDraft(null);
        setPaper(next);
        setCurrentIdx(0);
        setAnswers({});
        setFlagged(new Set());
        setPlayCount({});
        setQuestionSeconds({});
        setStartedAtMs(now);
        setEndsAtMs(ends);
        setSecondsLeft(next.durationMinutes * 60);
        setFocusViolations(0);
        setFocusAwaySeconds(0);
        setFocusNotice(null);
        setConfirmSubmit(false);
        setConfirmExit(false);
        setPaletteOpen(false);
        setSectionMenuOpen(false);
        setDetail(null);
        setFsrsPushResult(null);
        setReviewFilter("all");
        submittingRef.current = false;
        awaySinceRef.current = null;
        if (next.strictMode) {
          requestFullscreenSafe();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không thể khởi tạo đề thi JLPT.");
      } finally {
        setStarting(false);
      }
    },
    [strictChoice, requestFullscreenSafe]
  );

  const resumeDraft = useCallback(() => {
    if (!savedDraft) return;
    const remSec = Math.max(1, Math.ceil((savedDraft.endsAtMs - Date.now()) / 1000));
    setError(null);
    setPaper(savedDraft.paper);
    setAnswers(savedDraft.answers || {});
    setFlagged(new Set(savedDraft.flagged || []));
    setPlayCount(savedDraft.playCount || {});
    setQuestionSeconds(savedDraft.questionSeconds || {});
    setCurrentIdx(Math.min(savedDraft.currentIdx || 0, savedDraft.paper.questions.length - 1));
    setStartedAtMs(savedDraft.startedAtMs);
    setEndsAtMs(savedDraft.endsAtMs);
    setSecondsLeft(remSec);
    setFocusViolations(savedDraft.focusViolations || 0);
    setFocusAwaySeconds(savedDraft.focusAwaySeconds || 0);
    setFocusNotice(null);
    setConfirmSubmit(false);
    setConfirmExit(false);
    setPaletteOpen(false);
    setSectionMenuOpen(false);
    setDetail(null);
    setFsrsPushResult(null);
    setReviewFilter("all");
    submittingRef.current = false;
    awaySinceRef.current = null;
    if (savedDraft.paper.strictMode) {
      requestFullscreenSafe();
    }
  }, [savedDraft, requestFullscreenSafe]);

  const discardDraft = useCallback(() => {
    clearSavedDraft();
    setSavedDraft(null);
  }, []);

  // Auto-save active exam draft to localStorage
  useEffect(() => {
    if (!paper || detail || !endsAtMs) return;
    const draft: SavedExamDraft = {
      ownerId,
      paper,
      answers,
      flagged: Array.from(flagged),
      playCount,
      questionSeconds,
      currentIdx,
      startedAtMs,
      endsAtMs,
      focusViolations,
      focusAwaySeconds,
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {}
  }, [ownerId, paper, detail, answers, flagged, playCount, questionSeconds, currentIdx, startedAtMs, endsAtMs, focusViolations, focusAwaySeconds]);

  // Browser close / reload guard while an exam is active
  useEffect(() => {
    if (!isActiveExam) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isActiveExam]);

  // Strict exam focus / tab-switch monitor (web equivalent of ExamInvigilation)
  useEffect(() => {
    if (!isActiveExam || !paper?.strictMode) return;

    const markLeave = () => {
      if (awaySinceRef.current !== null) return;
      awaySinceRef.current = Date.now();
      setFocusViolations((v) => v + 1);
      setFocusNotice("Phát hiện rời khỏi cửa sổ phòng thi. Số lần rời tab được ghi vào phiếu điểm.");
    };

    const markReturn = () => {
      if (awaySinceRef.current === null) return;
      const awaySec = Math.max(1, Math.round((Date.now() - awaySinceRef.current) / 1000));
      awaySinceRef.current = null;
      setFocusAwaySeconds((s) => s + awaySec);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") markLeave();
      else markReturn();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", markLeave);
    window.addEventListener("focus", markReturn);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", markLeave);
      window.removeEventListener("focus", markReturn);
    };
  }, [isActiveExam, paper?.strictMode]);

  const submitExam = useCallback(async () => {
    if (!paper || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setConfirmSubmit(false);
    setConfirmExit(false);
    setPaletteOpen(false);
    setSectionMenuOpen(false);
    stopSpeaking();
    exitFullscreenSafe();

    try {
      let extraAway = 0;
      if (awaySinceRef.current !== null) {
        extraAway = Math.max(1, Math.round((Date.now() - awaySinceRef.current) / 1000));
        awaySinceRef.current = null;
      }

      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      const submittedAnswers = paper.questions.map((q) => ({
        questionId: q.id,
        selectedIndex: answers[q.id] !== undefined ? answers[q.id] : null,
        timeSpentSeconds: questionSeconds[q.id] ?? 0,
      }));

      const graded = await examApi.submit({
        examId: paper.examId,
        durationSeconds: elapsedSec,
        answers: submittedAnswers,
        strictMode: paper.strictMode,
        focusViolations,
        focusAwaySeconds: focusAwaySeconds + extraAway,
      });
      clearSavedDraft();
      setSavedDraft(null);
      setDetail(graded);
      setFsrsPushResult(null);
      setReviewFilter("all");
      loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nộp bài thất bại, vui lòng thử lại.");
      submittingRef.current = false;
    } finally {
      setSubmitting(false);
    }
  }, [paper, answers, questionSeconds, startedAtMs, focusViolations, focusAwaySeconds, loadCatalog]);

  const openHistoricalAttempt = useCallback(async (attempt: JlptExamAttempt) => {
    if (!attempt.hasReviewDetail) return;
    setLoadingAttemptId(attempt.id);
    setError(null);
    try {
      const loaded = await examApi.attemptDetail(attempt.id);
      setPaper(null);
      setDetail(loaded);
      setFsrsPushResult(null);
      setReviewFilter("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải chi tiết bài thi cũ.");
    } finally {
      setLoadingAttemptId(null);
    }
  }, []);

  const currentQuestion = paper?.questions[currentIdx] ?? null;

  // Drift-free live countdown + per-question active timer
  useEffect(() => {
    if (!isActiveExam || !endsAtMs || !currentQuestion) return;
    const activeQId = currentQuestion.id;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((endsAtMs - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (document.visibilityState === "visible") {
        setQuestionSeconds((prev) => ({ ...prev, [activeQId]: (prev[activeQId] ?? 0) + 1 }));
      }
      if (rem <= 0) {
        window.clearInterval(id);
        submitExam();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isActiveExam, endsAtMs, currentQuestion, submitExam]);

  // Keyboard shortcuts during exam: 1-4 or A-D select option, Left/Right navigate, F flag
  useEffect(() => {
    if (!isActiveExam || !paper || !currentQuestion) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const lower = e.key.toLowerCase();
      if (["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < currentQuestion.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQuestion.id]: idx }));
        }
      } else if (["a", "b", "c", "d"].includes(lower)) {
        const idx = lower.charCodeAt(0) - 97;
        if (idx < currentQuestion.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQuestion.id]: idx }));
        }
      } else if (e.key === "ArrowRight") {
        setCurrentIdx((i) => Math.min(paper.questions.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setCurrentIdx((i) => Math.max(0, i - 1));
      } else if (lower === "f") {
        setFlagged((prev) => {
          const next = new Set(prev);
          if (next.has(currentQuestion.id)) next.delete(currentQuestion.id);
          else next.add(currentQuestion.id);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActiveExam, paper, currentQuestion]);

  const answeredCount = useMemo(
    () => (paper ? paper.questions.filter((q) => answers[q.id] !== undefined).length : 0),
    [paper, answers]
  );

  // Push all wrong vocabulary/grammar items from current score report straight into FSRS deck
  const pushWrongItemsToFsrs = useCallback(async () => {
    if (!detail || fsrsPushBusy) return;
    const seen = new Set<string>();
    const toPush = detail.questions
      .filter((q) => !q.isCorrect && q.weakItemId && q.weakPrompt && q.weakAnswer)
      .filter((q) => {
        const key = `${q.weakTopic}:${q.weakItemId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((q) => ({
        kind: q.weakTopic || "vocabulary",
        itemId: q.weakItemId,
        word: q.weakPrompt,
        reading: q.weakHint,
        meaningVi: q.weakAnswer,
        level: detail.attempt.level,
      }));
    if (toPush.length === 0) return;

    setFsrsPushBusy(true);
    try {
      const res = await api.addReviewItems(toPush);
      setReviewDueCount(res.deck.dueCount ?? 0);
      setFsrsPushResult({ added: res.addedCount, existed: res.alreadyExistedCount });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đưa câu sai vào thẻ ôn FSRS.");
    } finally {
      setFsrsPushBusy(false);
    }
  }, [detail, fsrsPushBusy, setReviewDueCount]);

  // =========================================================================
  // PHASE 3: SCORE REPORT, MONDAI ANALYTICS, FSRS PUSH & FULL ANSWER REVIEW
  // =========================================================================
  if (detail) {
    const { attempt, mondaiStats, questions } = detail;
    const wrongQuestions = questions.filter((q) => !q.isCorrect);
    const pushableWrongCount = new Set(
      wrongQuestions
        .filter((q) => q.weakItemId && q.weakPrompt && q.weakAnswer)
        .map((q) => `${q.weakTopic}:${q.weakItemId}`)
    ).size;

    const reviewList = questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => reviewFilter === "all" || !q.isCorrect);

    const failedSections = attempt.sections.filter((s) => !s.passedSection);
    const slowestMondai = mondaiStats.length > 0
      ? [...mondaiStats].sort((a, b) => b.avgSeconds - a.avgSeconds)[0]
      : null;

    return (
      <div className="jlpt-wrap">
        {error && <div className="auth-alert auth-alert--err">{error}</div>}

        <div className={`card jlpt-result-hero ${attempt.passed ? "is-passed" : "is-failed"}`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
            <div>
              <div className="eyebrow">
                Phiếu báo điểm JLPT (合否結果通知書) · {modeBadgeText(attempt.mode, attempt.focusSection)}
              </div>
              <h2 style={{ margin: "4px 0 6px", fontSize: 24 }}>
                {attempt.passed ? `合格 · ĐỖ JLPT ${attempt.level}!` : `不合格 · CHƯA ĐẠT JLPT ${attempt.level}`}
              </h2>
              <p className="page-sub" style={{ margin: 0 }}>
                {attempt.passed
                  ? `Chúc mừng! Bạn đã vượt qua ngưỡng đỗ ${attempt.passScore}/${attempt.maxScore} điểm và không bị liệt phần thi nào.`
                  : failedSections.length > 0
                    ? `Chưa đạt điểm liệt ở phần: ${failedSections.map((s) => `${s.titleVi} (${s.score}/${s.minPassScore}đ)`).join(", ")}.`
                    : `Tổng điểm ${attempt.totalScore}/${attempt.maxScore} chưa đạt ngưỡng đỗ ${attempt.passScore}/${attempt.maxScore}.`}
              </p>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <span className="badge badge-info">Chấm điểm Server ✓</span>
                {attempt.strictMode ? (
                  attempt.focusViolations === 0 ? (
                    <span className="badge badge-success">Phòng thi chuẩn</span>
                  ) : (
                    <span className="badge badge-warn">
                      Phòng thi chuẩn · Rời tab {attempt.focusViolations} lần ({formatDurationVi(attempt.focusAwaySeconds)})
                    </span>
                  )
                ) : (
                  <span className="badge badge-info">Chế độ Luyện tập</span>
                )}
              </div>
            </div>

            <div className="jlpt-score-badge">
              <div className="jlpt-score-big">{attempt.totalScore}<span>/{attempt.maxScore}</span></div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                Đúng {attempt.correctCount}/{attempt.totalQuestions} · {formatDurationVi(attempt.durationSeconds)}
              </div>
            </div>
          </div>

          <div className="jlpt-section-results" style={{ gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, attempt.sections.length))}, minmax(0, 1fr))` }}>
            {attempt.sections.map((sec) => {
              const pct = sec.maxScore > 0 ? Math.min(100, Math.round((sec.score * 100) / sec.maxScore)) : 0;
              const minPct = sec.maxScore > 0 ? Math.min(100, Math.round((sec.minPassScore * 100) / sec.maxScore)) : 0;
              return (
                <div key={sec.key} className="jlpt-sec-result-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 13.5 }}>{sec.titleVi}</strong>
                    <span className={`badge ${sec.passedSection ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10.5 }}>
                      {sec.score}/{sec.maxScore}đ {sec.passedSection ? "✓" : "Liệt"}
                    </span>
                  </div>
                  <div className="jlpt-sec-bar-track">
                    <div
                      className={`jlpt-sec-bar-fill ${sec.passedSection ? "is-ok" : "is-fail"}`}
                      style={{ width: `${pct}%` }}
                    />
                    <span className="jlpt-sec-min-line" style={{ left: `${minPct}%` }} title={`Điểm liệt: ≥ ${sec.minPassScore}đ`} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)" }}>
                    <span>Đúng {sec.correct}/{sec.total} câu</span>
                    <span>{sec.timeSpentSeconds ? `⏱ ${formatDurationVi(sec.timeSpentSeconds)}` : `Tối thiểu: ${sec.minPassScore}đ`}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Post-exam actions including 1-click FSRS push */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={starting}
              onClick={() =>
                startExam(
                  attempt.level,
                  (attempt.mode as JlptExamMode) || "standard",
                  attempt.mode === "section" ? (attempt.focusSection as JlptSectionKey) : undefined
                )
              }
            >
              Thi đề mới {attempt.level}
            </button>

            {pushableWrongCount > 0 && !fsrsPushResult && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={fsrsPushBusy}
                onClick={pushWrongItemsToFsrs}
              >
                {fsrsPushBusy ? "Đang nạp FSRS…" : `＋ Đưa ${pushableWrongCount} câu sai vào thẻ ôn FSRS`}
              </button>
            )}

            {fsrsPushResult && (
              <span className="badge badge-success" style={{ padding: "6px 10px", fontSize: 12 }}>
                ✓ Đã nạp {fsrsPushResult.added} thẻ mới vào FSRS
                {fsrsPushResult.existed > 0 ? ` (${fsrsPushResult.existed} thẻ đã có sẵn)` : ""}
              </span>
            )}

            {fsrsPushResult && onGoToFsrs && (
              <button type="button" className="btn btn-primary btn-compact" onClick={onGoToFsrs}>
                Ôn thẻ FSRS ngay →
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPaper(null);
                setDetail(null);
              }}
            >
              ← Về danh sách kỳ thi JLPT
            </button>
          </div>
        </div>

        {/* Per-Mondai Speed & Accuracy Analytics */}
        {mondaiStats.length > 0 && (
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <div>
                <div className="eyebrow">Phân tích tốc độ &amp; độ chính xác theo dạng bài</div>
                <h3 style={{ margin: "2px 0 0", fontSize: 16 }}>Thống kê chi tiết từng Mondai (問題)</h3>
              </div>
              {slowestMondai && slowestMondai.avgSeconds > 0 && (
                <span className="badge badge-warn">
                  Làm chậm nhất: {slowestMondai.mondaiCode} (~{slowestMondai.avgSeconds}s/câu)
                </span>
              )}
            </div>

            <div className="jlpt-mondai-grid">
              {mondaiStats.map((m) => {
                const isWeak = m.accuracyPercent < 60;
                return (
                  <div key={`${m.sectionKey}-${m.mondaiCode}`} className={`jlpt-mondai-card ${isWeak ? "is-weak" : ""}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span className="badge badge-info" style={{ fontSize: 10.5 }}>{m.mondaiCode}</span>
                      <span className={`badge ${m.accuracyPercent >= 75 ? "badge-success" : isWeak ? "badge-danger" : "badge-warn"}`} style={{ fontSize: 10.5 }}>
                        {m.accuracyPercent}% ({m.correct}/{m.total})
                      </span>
                    </div>
                    <strong style={{ fontSize: 13, marginTop: 4, display: "block" }}>{m.mondaiTitle}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                      {m.totalSeconds > 0
                        ? `⏱ ${formatDurationVi(m.totalSeconds)} · TB ${m.avgSeconds}s/câu`
                        : "Chưa có dữ liệu thời gian"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Detailed Question-by-Question Review */}
        {questions.length > 0 && (
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Phân tích đáp án</div>
                <h3 style={{ margin: "2px 0 0", fontSize: 16 }}>Lời giải chi tiết &amp; Script Nghe hiểu</h3>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-compact ${reviewFilter === "all" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setReviewFilter("all")}
                >
                  Tất cả ({questions.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-compact ${reviewFilter === "wrong" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setReviewFilter("wrong")}
                >
                  Câu sai ({wrongQuestions.length})
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              {reviewList.map(({ q, idx }) => (
                <div key={q.id} className={`jlpt-review-item ${q.isCorrect ? "is-ok" : "is-wrong"}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--secondary)" }}>
                      Câu {idx + 1} · {q.mondaiCode} — {q.mondaiTitle}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {q.timeSpentSeconds > 0 && (
                        <span style={{ fontSize: 11.5, color: "var(--muted)" }}>⏱ {q.timeSpentSeconds}s</span>
                      )}
                      <span className={`badge ${q.isCorrect ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10.5 }}>
                        {q.isCorrect ? "Đúng ✓" : q.selectedIndex === null ? "Bỏ trống" : "Sai ✕"}
                      </span>
                    </div>
                  </div>

                  {q.passageJa && <div className="jlpt-passage-box jp" style={{ marginBottom: 8 }}>{q.passageJa}</div>}
                  {q.audioTextJa && (
                    <div className="jlpt-audio-script">
                      <button type="button" className="btn btn-secondary btn-compact" onClick={() => speakJa(q.audioTextJa!)}>
                        🔊 Nghe lại
                      </button>
                      <span className="jp" style={{ fontSize: 14.5 }}>{q.audioTextJa}</span>
                    </div>
                  )}

                  <div className="jp" style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}>{q.prompt}</div>

                  <div className="jlpt-review-opts">
                    {q.options.map((opt, oi) => {
                      const isCorrectOpt = oi === q.correctIndex;
                      const isPickedWrong = oi === q.selectedIndex && !isCorrectOpt;
                      return (
                        <div
                          key={oi}
                          className={`jlpt-review-opt ${isCorrectOpt ? "is-correct" : ""} ${isPickedWrong ? "is-wrong" : ""}`}
                        >
                          <strong>{OPTION_LETTERS[oi]}.</strong> {opt}
                          {isCorrectOpt && <span style={{ marginLeft: 6, fontWeight: 700 }}>✓</span>}
                          {isPickedWrong && <span style={{ marginLeft: 6, fontWeight: 700 }}>(Bạn chọn)</span>}
                        </div>
                      );
                    })}
                  </div>

                  <div className="jlpt-explain-box">{q.explanationVi}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: LIVE JLPT EXAM RUNNER (CLEAN SECTION HEADER + CENTERED TIMER + GREEN GRID + BOTTOM SUBMIT)
  // =========================================================================
  if (paper && currentQuestion) {
    const activeSectionIdx = Math.max(0, paper.sections.findIndex((s) => s.key === currentQuestion.sectionKey));
    const activeSection = paper.sections[activeSectionIdx] ?? paper.sections[0];
    const activeSectionLabel = paper.sections.length > 1
      ? `Phần ${activeSectionIdx + 1} · ${activeSection.titleVi}`
      : activeSection.titleVi;
    const isFlagged = flagged.has(currentQuestion.id);
    const isLowTime = secondsLeft <= 180;
    const unansweredCount = paper.questions.length - answeredCount;
    const playedSoFar = playCount[currentQuestion.id] ?? 0;
    const audioLimitReached = paper.maxAudioPlays !== null && playedSoFar >= paper.maxAudioPlays;

    return (
      <div className="jlpt-wrap jlpt-exam-active-wrap">
        {/* MOBILE TOPBAR: Shows ONLY the active exam section (clickable to jump section & auto-hides) */}
        <MobileContextPicker
          icon="review"
          label={activeSectionLabel}
          sheetTitle="Chuyển phần đang thi"
          staticOnly={paper.sections.length <= 1}
        >
          {paper.sections.length > 1
            ? (close) => (
                <div className="mobile-picker-body">
                  <div className="mobile-picker-list">
                    {paper.sections.map((sec, sIdx) => {
                      const secQs = paper.questions.filter((q) => q.sectionKey === sec.key);
                      const secDone = secQs.filter((q) => answers[q.id] !== undefined).length;
                      const firstIdx = paper.questions.findIndex((q) => q.sectionKey === sec.key);
                      const isAct = activeSection.key === sec.key;
                      return (
                        <button
                          key={sec.key}
                          type="button"
                          className={`mobile-picker-option ${isAct ? "active" : ""}`}
                          onClick={() => {
                            if (firstIdx >= 0) setCurrentIdx(firstIdx);
                            close();
                          }}
                        >
                          <div>
                            <strong>Phần {sIdx + 1} · {sec.titleVi}</strong>
                            <small>{secDone}/{secQs.length} câu đã chọn</small>
                          </div>
                          {isAct && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            : undefined}
        </MobileContextPicker>

        {error && <div className="auth-alert auth-alert--err">{error}</div>}

        {/* DESKTOP TOP SECTION BAR: Shows ONLY the active exam section (auto-hiding dropdown if > 1 section) */}
        <div className="desktop-only jlpt-desktop-section-bar">
          {paper.sections.length > 1 ? (
            <div style={{ position: "relative" }}>
              <button
                type="button"
                className="jlpt-section-title-btn"
                aria-expanded={sectionMenuOpen}
                onClick={() => setSectionMenuOpen((v) => !v)}
              >
                <span>{activeSectionLabel}</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              {sectionMenuOpen && (
                <div className="jlpt-section-popover" role="menu">
                  {paper.sections.map((sec, sIdx) => {
                    const secQs = paper.questions.filter((q) => q.sectionKey === sec.key);
                    const secDone = secQs.filter((q) => answers[q.id] !== undefined).length;
                    const firstIdx = paper.questions.findIndex((q) => q.sectionKey === sec.key);
                    const isAct = activeSection.key === sec.key;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        className={`jlpt-section-popover-item ${isAct ? "active" : ""}`}
                        onClick={() => {
                          if (firstIdx >= 0) setCurrentIdx(firstIdx);
                          setSectionMenuOpen(false);
                        }}
                      >
                        <span>Phần {sIdx + 1} · {sec.titleVi}</span>
                        <span className="jlpt-answered-mini">{secDone}/{secQs.length}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="jlpt-section-title-btn is-static">{activeSectionLabel}</div>
          )}
        </div>

        {/* CLEAN 3-COLUMN EXAM HUD: [Exit / Fullscreen] | [BIG CENTERED TIMER] | [GREEN CLICKABLE ANSWERED COUNT -> QUESTION GRID] */}
        <div className="card jlpt-exam-hud">
          <div className="jlpt-exam-hud-left">
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={submitting}
              title="Tạm rời / Thoát phòng thi"
              aria-label="Thoát phòng thi"
              onClick={() => {
                setConfirmSubmit(false);
                setConfirmExit((v) => !v);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            {paper.strictMode && (
              <button
                type="button"
                className="icon-btn icon-btn--sm desktop-only"
                title={isFullscreen ? "Thu nhỏ màn hình" : "Toàn màn hình"}
                aria-label={isFullscreen ? "Thu nhỏ màn hình" : "Toàn màn hình"}
                onClick={() => (isFullscreen ? exitFullscreenSafe() : requestFullscreenSafe())}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 3 21 3 21 9" />
                  <polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              </button>
            )}
          </div>

          <div className={`jlpt-timer-hero ${isLowTime ? "is-low" : ""}`} aria-label="Thời gian còn lại">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15.5 14" />
            </svg>
            <span>{formatTimer(secondsLeft)}</span>
          </div>

          <div className="jlpt-exam-hud-right">
            <button
              type="button"
              className={`jlpt-answered-pill ${paletteOpen ? "is-open" : ""}`}
              aria-expanded={paletteOpen}
              aria-label={`Mở lưới câu hỏi, đã chọn ${answeredCount} trên ${paper.questions.length} câu`}
              title="Bấm để mở lưới câu hỏi"
              onClick={() => setPaletteOpen((v) => !v)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              <span>{answeredCount}/{paper.questions.length}</span>
            </button>
          </div>
        </div>

        {focusNotice && (
          <div className="card jlpt-confirm-bar">
            <span>⚠ {focusNotice}</span>
            <button type="button" className="btn btn-secondary btn-compact" onClick={() => setFocusNotice(null)}>
              Đã hiểu
            </button>
          </div>
        )}

        {confirmSubmit && (
          <div className="card jlpt-confirm-bar">
            <span>
              Bạn còn <strong>{unansweredCount} câu chưa chọn đáp án</strong>. Bạn có chắc muốn nộp bài ngay?
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-primary btn-compact" onClick={submitExam}>Nộp bài luôn</button>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => setConfirmSubmit(false)}>Làm tiếp</button>
            </div>
          </div>
        )}

        {confirmExit && (
          <div className="card jlpt-confirm-bar">
            <span>
              Bài thi đang được <strong>tự động lưu nháp</strong>. Bạn muốn tạm rời hay hủy hẳn bài thi?
            </span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary btn-compact"
                onClick={() => {
                  stopSpeaking();
                  exitFullscreenSafe();
                  setSavedDraft(loadValidDraft(ownerId));
                  setPaper(null);
                  setConfirmExit(false);
                }}
              >
                Tạm lưu &amp; Về sảnh
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                style={{ color: "var(--danger)" }}
                onClick={() => {
                  stopSpeaking();
                  exitFullscreenSafe();
                  clearSavedDraft();
                  setSavedDraft(null);
                  setPaper(null);
                  setConfirmExit(false);
                }}
              >
                Hủy bài thi
              </button>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => setConfirmExit(false)}>
                Làm tiếp
              </button>
            </div>
          </div>
        )}

        {/* Focused Question Sheet (copy-protected in Strict Mode) */}
        <div
          className={`card jlpt-question-card ${paper.strictMode ? "jlpt-strict-no-copy" : ""}`}
          onCopy={paper.strictMode ? (e) => e.preventDefault() : undefined}
          onContextMenu={paper.strictMode ? (e) => e.preventDefault() : undefined}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="badge badge-info">{currentQuestion.mondaiCode}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--secondary)" }}>{currentQuestion.mondaiTitle}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--muted)" }}>
                Câu {currentIdx + 1}/{paper.questions.length}
              </span>
              <button
                type="button"
                className={`jlpt-flag-btn ${isFlagged ? "is-flagged" : ""}`}
                aria-pressed={isFlagged}
                onClick={() =>
                  setFlagged((prev) => {
                    const next = new Set(prev);
                    if (next.has(currentQuestion.id)) next.delete(currentQuestion.id);
                    else next.add(currentQuestion.id);
                    return next;
                  })
                }
              >
                {isFlagged ? "★ Đã đánh dấu" : "☆ Đánh dấu"}
              </button>
            </div>
          </div>

          {currentQuestion.passageJa && (
            <div className="jlpt-passage-box jp">{currentQuestion.passageJa}</div>
          )}

          {currentQuestion.audioTextJa && (
            <div className="jlpt-audio-box">
              <button
                type="button"
                className="btn btn-primary"
                disabled={audioLimitReached}
                onClick={() => {
                  if (audioLimitReached) return;
                  speakJa(currentQuestion.audioTextJa!, undefined, undefined, audioSlow ? 0.78 : 0.96);
                  setPlayCount((p) => ({ ...p, [currentQuestion.id]: (p[currentQuestion.id] ?? 0) + 1 }));
                }}
              >
                {audioLimitReached ? "Đã hết lượt nghe" : "🔊 Nghe câu tiếng Nhật"}
              </button>
              <button
                type="button"
                className={`btn btn-secondary btn-compact ${audioSlow ? "active" : ""}`}
                onClick={() => setAudioSlow((v) => !v)}
              >
                Tốc độ: {audioSlow ? "0.8x Chậm" : "1.0x Chuẩn"}
              </button>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                {paper.maxAudioPlays !== null
                  ? `Lượt nghe: ${playedSoFar}/${paper.maxAudioPlays}`
                  : `Đã nghe: ${playedSoFar} lần`}{" "}
                · Script sẽ hiện sau khi nộp bài
              </span>
            </div>
          )}

          <div className="jlpt-prompt jp">{currentQuestion.prompt}</div>
          {currentQuestion.subPrompt && <div className="jlpt-subprompt">{currentQuestion.subPrompt}</div>}

          <div className="jlpt-options-grid">
            {currentQuestion.options.map((opt, idx) => {
              const selected = answers[currentQuestion.id] === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`jlpt-option-btn ${selected ? "is-selected" : ""}`}
                  onClick={() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: idx }))}
                >
                  <span className="jlpt-option-letter">{OPTION_LETTERS[idx]}</span>
                  <span className="jlpt-option-text jp">{opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* CENTERED BOTTOM ACTION BAR: [← Câu trước] | [CENTERED NỘP BÀI] | [Câu tiếp →] */}
        <div className="jlpt-bottom-action-bar">
          <button
            type="button"
            className="btn btn-secondary jlpt-bottom-nav-btn"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          >
            ← <span className="desktop-only">Câu trước</span><span className="mobile-only">Trước</span>
          </button>

          <button
            type="button"
            className="btn btn-primary jlpt-submit-center-btn"
            disabled={submitting}
            onClick={() => {
              setConfirmExit(false);
              if (unansweredCount > 0) setConfirmSubmit(true);
              else submitExam();
            }}
          >
            {submitting ? "Đang chấm…" : "Nộp bài"}
          </button>

          <button
            type="button"
            className="btn btn-secondary jlpt-bottom-nav-btn"
            disabled={currentIdx >= paper.questions.length - 1}
            onClick={() => setCurrentIdx((i) => Math.min(paper.questions.length - 1, i + 1))}
          >
            <span className="desktop-only">Câu tiếp</span><span className="mobile-only">Tiếp</span> →
          </button>
        </div>

        {/* CLICKABLE QUESTION GRID MODAL (Green = Answered, Neutral = Unanswered, Red = Flagged) */}
        {paletteOpen &&
          createPortal(
            <div
              className="jlpt-grid-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Lưới câu hỏi kỳ thi JLPT"
              onClick={() => setPaletteOpen(false)}
            >
              <div className="jlpt-grid-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="jlpt-grid-head">
                  <div>
                    <strong style={{ fontSize: 15 }}>Lưới câu hỏi ({answeredCount}/{paper.questions.length})</strong>
                    <div className="jlpt-grid-legend">
                      <span className="jlpt-legend-item"><i className="is-done" /> Đã làm</span>
                      <span className="jlpt-legend-item"><i className="is-empty" /> Chưa làm</span>
                      <span className="jlpt-legend-item"><i className="is-flagged" /> Đánh dấu</span>
                    </div>
                  </div>
                  <button type="button" className="modal-close-btn" aria-label="Đóng lưới câu hỏi" onClick={() => setPaletteOpen(false)}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                <div className="jlpt-grid-scroll">
                  {paper.sections.map((sec, sIdx) => {
                    const secEntries = paper.questions
                      .map((q, globalIdx) => ({ q, globalIdx }))
                      .filter(({ q }) => q.sectionKey === sec.key);
                    if (secEntries.length === 0) return null;
                    return (
                      <div key={sec.key} className="jlpt-grid-section-group">
                        {paper.sections.length > 1 && (
                          <div className="jlpt-grid-sec-label">
                            Phần {sIdx + 1} · {sec.titleVi}
                          </div>
                        )}
                        <div className="jlpt-palette-grid">
                          {secEntries.map(({ q, globalIdx }) => {
                            const isCurrent = globalIdx === currentIdx;
                            const isDone = answers[q.id] !== undefined;
                            const isMark = flagged.has(q.id);
                            return (
                              <button
                                key={q.id}
                                type="button"
                                className={`jlpt-palette-dot ${isCurrent ? "is-current" : ""} ${isMark ? "is-flagged" : isDone ? "is-done" : ""}`}
                                onClick={() => {
                                  setCurrentIdx(globalIdx);
                                  setPaletteOpen(false);
                                }}
                                title={`Câu ${globalIdx + 1}${isMark ? " (Đánh dấu)" : isDone ? " (Đã làm)" : " (Chưa làm)"}`}
                              >
                                {globalIdx + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  // =========================================================================
  // PHASE 1: JLPT EXAM LOBBY (RESUME DRAFT + STRICT/PRACTICE + FOCUS EXAMS)
  // =========================================================================
  const activeSpec = catalog?.levels.find((l) => l.level === selectedLevel) ?? catalog?.levels[0] ?? null;

  return (
    <div className="jlpt-wrap">
      {error && <div className="auth-alert auth-alert--err">{error}</div>}

      {/* Auto-saved Draft Resume Banner */}
      {savedDraft && (
        <div className="card jlpt-resume-banner">
          <div>
            <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Phiên thi chưa hoàn tất</div>
            <strong style={{ fontSize: 15 }}>
              {savedDraft.paper.title} · Đã làm {Object.keys(savedDraft.answers || {}).length}/{savedDraft.paper.questions.length} câu
            </strong>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
              Còn lại khoảng {formatTimer(Math.max(0, Math.ceil((savedDraft.endsAtMs - Date.now()) / 1000)))}
              {savedDraft.paper.strictMode ? " · Phòng thi chuẩn" : " · Chế độ luyện tập"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-compact" onClick={resumeDraft}>
              Tiếp tục làm bài →
            </button>
            <button type="button" className="btn btn-secondary btn-compact" onClick={discardDraft}>
              Hủy bản nháp
            </button>
          </div>
        </div>
      )}

      {loading && !catalog ? (
        <div className="card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
          Đang tải cấu trúc kỳ thi JLPT N5–N1…
        </div>
      ) : (
        <>
          {/* 5 JLPT Level Selector Cards */}
          <div className="jlpt-level-grid" role="tablist" aria-label="Chọn cấp độ kỳ thi JLPT">
            {(catalog?.levels ?? []).map((lv) => {
              const isSel = lv.level === selectedLevel;
              return (
                <button
                  key={lv.level}
                  type="button"
                  role="tab"
                  aria-selected={isSel}
                  className={`card jlpt-level-card ${isSel ? "is-selected" : ""}`}
                  onClick={() => setSelectedLevel(lv.level)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                    <span className="jlpt-level-code">{lv.level}</span>
                    {lv.hasPassed ? (
                      <span className="badge badge-success" style={{ fontSize: 10 }}>Đỗ ✓</span>
                    ) : lv.bestScore !== null ? (
                      <span className="badge badge-warn" style={{ fontSize: 10 }}>{lv.bestScore}/180</span>
                    ) : (
                      <span className="badge badge-info" style={{ fontSize: 10 }}>≥{lv.passScore}đ</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6, textAlign: "left" }}>
                    {lv.standardDurationMinutes} phút · {lv.sections.reduce((a, s) => a + s.questionCount, 0)} câu
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected JLPT Level Blueprint, Mode Selector & Launch Card */}
          {activeSpec && (
            <div className="card jlpt-blueprint-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div style={{ maxWidth: 660 }}>
                  <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Cấu trúc chuẩn kỳ thi JLPT · Chấm điểm Server</div>
                  <h2 style={{ margin: "3px 0 6px", fontSize: 21 }}>{activeSpec.title}</h2>
                  <p className="page-sub" style={{ margin: 0, lineHeight: 1.55 }}>{activeSpec.description}</p>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge badge-danger">Thang 180 điểm</span>
                  <span className="badge badge-success">Đỗ ≥ {activeSpec.passScore}/180</span>
                </div>
              </div>

              <div className="jlpt-blueprint-sections">
                {activeSpec.sections.map((sec, idx) => (
                  <div key={sec.key} className="jlpt-bp-box">
                    <div className="eyebrow">Phần {idx + 1} · <span className="jp">{sec.titleJa}</span></div>
                    <strong style={{ fontSize: 14.5, display: "block", marginTop: 2 }}>{sec.titleVi}</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                      {sec.questionCount} câu · Tối đa <strong>{sec.maxScore}đ</strong> · Liệt &lt;{sec.minPassScore}đ
                    </div>
                  </div>
                ))}
              </div>

              {/* Practice vs Strict Exam Room Toggle (inspired by ClassIn ExamInstructions & Invigilation) */}
              <div className="jlpt-discipline-bar">
                <button
                  type="button"
                  className={`jlpt-discipline-opt ${!strictChoice ? "is-active" : ""}`}
                  onClick={() => setStrictChoice(false)}
                >
                  <strong>Chế độ Luyện tập</strong>
                  <span>Nghe 聴解 không giới hạn · Tự do thao tác · Tự động lưu nháp</span>
                </button>
                <button
                  type="button"
                  className={`jlpt-discipline-opt ${strictChoice ? "is-active" : ""}`}
                  onClick={() => setStrictChoice(true)}
                >
                  <strong>🛡 Phòng thi chuẩn (Strict)</strong>
                  <span>Toàn màn hình · Khóa copy đề · Nghe 聴解 tối đa 2 lần · Giám sát rời tab</span>
                </button>
              </div>

              {/* Main Full-Exam Launch Buttons */}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={starting}
                  onClick={() => startExam(activeSpec.level, "standard")}
                >
                  {starting ? "Đang tạo đề thi…" : `Bắt đầu thi chuẩn ${activeSpec.level} (${activeSpec.standardDurationMinutes} phút)`}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={starting}
                  onClick={() => startExam(activeSpec.level, "quick")}
                >
                  Thi nhanh 4 phần ({activeSpec.quickDurationMinutes} phút · 16 câu)
                </button>
              </div>

              {/* Single-Section & Weakness Focus Bar */}
              <div className="jlpt-focus-strip">
                <span className="eyebrow" style={{ marginRight: 4 }}>Luyện chuyên sâu từng kỹ năng:</span>
                <button type="button" className="btn btn-secondary btn-compact" disabled={starting} onClick={() => startExam(activeSpec.level, "section", "vocab")}>
                  Từ vựng (文字・語彙)
                </button>
                <button type="button" className="btn btn-secondary btn-compact" disabled={starting} onClick={() => startExam(activeSpec.level, "section", "grammar")}>
                  Ngữ pháp (文法)
                </button>
                <button type="button" className="btn btn-secondary btn-compact" disabled={starting} onClick={() => startExam(activeSpec.level, "section", "reading")}>
                  Đọc hiểu (読解)
                </button>
                <button type="button" className="btn btn-secondary btn-compact" disabled={starting} onClick={() => startExam(activeSpec.level, "section", "listening")}>
                  Nghe hiểu (聴解)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  style={{ borderColor: "var(--accent)", color: "var(--accent-text)" }}
                  disabled={starting}
                  onClick={() => startExam(activeSpec.level, "weakness")}
                >
                  ⚡ Phục thù Điểm yếu {activeSpec.weaknessCount > 0 ? `(${activeSpec.weaknessCount})` : ""}
                </button>
              </div>
            </div>
          )}

          {/* User's Recent JLPT Exam History with Reopen Detailed Review */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div>
                <div className="eyebrow">Lịch sử thi thử</div>
                <h3 style={{ margin: "2px 0 0", fontSize: 16 }}>
                  Kết quả kỳ thi JLPT của bạn ({catalog?.recentAttempts.length ?? 0})
                </h3>
              </div>
            </div>

            {!catalog || catalog.recentAttempts.length === 0 ? (
              <div className="admin-empty">
                Bạn chưa hoàn thành kỳ thi JLPT nào. Chọn cấp độ N5–N1 ở trên để bắt đầu đề thi chuẩn 4 kỹ năng nhé!
              </div>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {catalog.recentAttempts.map((a) => (
                  <div key={a.id} className="admin-weak-row" style={{ flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="badge badge-danger">JLPT {a.level}</span>
                      <span className={`badge ${a.passed ? "badge-success" : "badge-warn"}`} style={{ fontSize: 10.5 }}>
                        {a.passed ? "ĐỖ" : "CHƯA ĐẠT"}
                      </span>
                      <span className="badge badge-info" style={{ fontSize: 10.5 }}>
                        {modeBadgeText(a.mode, a.focusSection)}
                      </span>
                      {a.strictMode && (
                        <span className={`badge ${a.focusViolations > 0 ? "badge-warn" : "badge-success"}`} style={{ fontSize: 10 }}>
                          {a.focusViolations > 0 ? `Rời tab: ${a.focusViolations}` : "Phòng thi chuẩn"}
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <strong style={{ fontSize: 15 }}>{a.totalScore}/{a.maxScore} điểm</strong>{" "}
                      <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                        (Đúng {a.correctCount}/{a.totalQuestions} · {formatDurationVi(a.durationSeconds)})
                      </span>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{formatExamDate(a.completedAtUtc)}</div>
                    </div>
                    <div className="admin-section-pills">
                      {a.sections.map((s) => (
                        <span key={s.key} className={`admin-sec-chip ${s.passedSection ? "" : "is-fail"}`}>
                          {s.titleVi}: <strong>{s.score}/{s.maxScore}</strong>
                        </span>
                      ))}
                    </div>
                    {a.hasReviewDetail && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact"
                        disabled={loadingAttemptId === a.id}
                        onClick={() => openHistoricalAttempt(a)}
                      >
                        {loadingAttemptId === a.id ? "Đang tải…" : "Xem lại lời giải"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
