import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AudioButton } from "../../components/AudioButton";
import { CelebrationOverlay, type CelebrationPayload } from "../../components/CelebrationOverlay";
import { FuriganaWord } from "../../components/FuriganaWord";
import { useKanjiHover } from "../../components/KanjiHoverCard";
import { JpText } from "../../components/JpText";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { RubySentence } from "../../components/RubySentence";
import { api } from "../../services";
import { recordDojoOutcome } from "../../services/gameProgression";
import { condenseGrammarNote, findPatternSpanInSentence } from "../../services/grammarNoteUtils";
import type { N3CourseOverview, N3LessonDetail, N3Question } from "../../types";

const STAGES = ["Từ & chữ", "Ngữ pháp", "Đọc & nghe", "Kiểm tra"];
const STAGES_SHORT = ["Từ", "Ngữ pháp", "Đọc", "Test"];
const OPTION_LETTERS = ["A", "B", "C", "D"];

interface AnswerRecord {
  index: number;
  picked: number;
  isCorrect: boolean;
}

function kindMeta(kind?: string) {
  if (kind === "grammar") return { label: "Ngữ pháp", badge: "badge-info" };
  if (kind === "dialogue") return { label: "Hội thoại", badge: "badge-warn" };
  return { label: "Đọc hiểu", badge: "badge-danger" };
}

function extractJapaneseQuote(text: string): string {
  const m = text.match(/[“「]([^”」]+)[”」]/);
  return m ? m[1] : "";
}

export function LessonsPage({
  showFurigana,
  onKanjiClick,
  expandedActions,
}: {
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}) {
  const { enterKanji, leaveKanji } = useKanjiHover();
  const [course, setCourse] = useState<N3CourseOverview | null>(null);
  const [lesson, setLesson] = useState<N3LessonDetail | null>(null);
  const [stage, setStage] = useState(0);
  const [showTranslation, setShowTranslation] = useState(false);

  // Quiz state
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);

  const loadCourse = () => { api.n3Course().then(setCourse).catch(() => {}); };
  useEffect(() => { loadCourse(); }, []);

  function resetQuiz() {
    setQIdx(0);
    setPicked(null);
    setRevealed(false);
    setRecords([]);
    setDone(false);
    setSaving(false);
    setShowReference(false);
  }

  async function openLesson(id: string) {
    const d = await api.n3Lesson(id);
    setLesson(d);
    setStage(0);
    setShowTranslation(false);
    resetQuiz();
  }

  const currentQ: N3Question | undefined = lesson?.questions[qIdx];
  const correctCount = useMemo(() => records.filter((r) => r.isCorrect).length, [records]);

  const nextLessonSummary = useMemo(() => {
    if (!course || !lesson) return null;
    return course.lessons.find((l) => l.order === lesson.order + 1) ?? null;
  }, [course, lesson]);

  function checkCurrentAnswer() {
    if (!currentQ || picked === null || revealed) return;
    const isRight = picked === currentQ.correctIndex;
    setRevealed(true);
    setRecords((prev) => {
      if (prev.some((r) => r.index === qIdx)) return prev;
      return [...prev, { index: qIdx, picked, isCorrect: isRight }];
    });
  }

  async function nextQuestion() {
    if (!lesson || !currentQ || saving || !revealed) return;
    if (qIdx + 1 < lesson.questions.length) {
      setQIdx(qIdx + 1);
      setPicked(null);
      setRevealed(false);
      setShowReference(false);
      return;
    }

    const finalCorrect = records.filter((r) => r.isCorrect).length;
    const finalTotal = lesson.questions.length;
    const finalMistakes = finalTotal - finalCorrect;
    const isPassed = finalTotal > 0 && finalCorrect * 100 >= finalTotal * 80;
    const pct = finalTotal > 0 ? Math.round((finalCorrect * 100) / finalTotal) : 0;

    setSaving(true);
    try {
      await api.completeN3Lesson(lesson.id, finalCorrect, finalTotal);
      setLesson((prev) =>
        prev
          ? {
              ...prev,
              bestCorrect: prev.bestCorrect === null ? finalCorrect : Math.max(prev.bestCorrect, finalCorrect),
              bestTotal: finalTotal,
            }
          : prev
      );
      loadCourse();
    } catch {
      // keep result visible even if saving fails transiently
    } finally {
      setSaving(false);
      setDone(true);
      if (isPassed) {
        const res = recordDojoOutcome({
          won: true,
          kind: "n3",
          tier: Math.min(5, Math.max(1, Math.ceil(lesson.order / 5))),
          correct: finalCorrect,
          total: finalTotal,
          maxStreak: finalMistakes === 0 ? finalCorrect : Math.max(1, finalCorrect - 1),
          mistakes: finalMistakes,
        });
        setCelebration({
          style: res.celebrationStyle,
          seal: finalMistakes === 0 ? "満点" : "合格",
          eyebrow: `KHÓA HỌC N3 · CHƯƠNG ${lesson.order}`,
          title: finalMistakes === 0 ? `Xuất sắc tuyệt đối ${finalCorrect}/${finalTotal}!` : `Hoàn thành Chương ${lesson.order} (${pct}%)!`,
          subtitle: `${lesson.title} — Đã lưu thành tích và cộng điểm kinh nghiệm Võ đường.`,
          xpEarned: res.xpEarned,
          newlyUnlockedTier: res.newlyUnlockedTier,
          milestones: res.newlyUnlockedMilestones,
          primaryLabel: nextLessonSummary ? `Sang Chương ${nextLessonSummary.order} →` : "Về lộ trình N3 →",
          onPrimary: () => {
            if (nextLessonSummary) openLesson(nextLessonSummary.id);
            else setLesson(null);
          },
          secondaryLabel: "Xem tổng kết câu hỏi",
        });
      }
    }
  }

  // Keyboard shortcuts during Stage 3 quiz: 1-4 to pick, Enter to check/next
  useEffect(() => {
    if (!lesson || stage !== 3 || done || !currentQ) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!revealed && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < currentQ.options.length) setPicked(idx);
      } else if (e.key === "Enter") {
        if (!revealed && picked !== null) {
          e.preventDefault();
          checkCurrentAnswer();
        } else if (revealed && !saving) {
          e.preventDefault();
          nextQuestion();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lesson, stage, done, currentQ, revealed, picked, saving, records]);

  if (!lesson) {
    return (
      <div>
        <div className="lessons-overview-head" style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
          <h1 className="page-title mobile-hide-title" style={{ fontSize: 22 }}>{course?.title || "Bài học N3"}</h1>
          <span className="badge badge-info">
            {course ? `${course.completedCount}/${course.totalCount} chương đạt` : "…"}
          </span>
          <span className="desktop-only" style={{ fontSize: 12.5, color: "var(--muted)" }}>Từ & chữ → Ngữ pháp → Đọc & nghe → Kiểm tra</span>
          {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
        </div>
        <div className="grid-3">
          {course?.lessons.map((l) => (
            <button
              key={l.id}
              onClick={() => openLesson(l.id)}
              className="card"
              style={{ textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="badge badge-info">Chương {l.order}</span>
                {l.isCompleted ? (
                  <span className="badge badge-success">✓ Đã đạt ({l.bestCorrect}/{l.bestTotal})</span>
                ) : l.bestCorrect !== null ? (
                  <span className="badge badge-warn">{l.bestCorrect}/{l.bestTotal}</span>
                ) : null}
              </div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{l.title}</div>
              <div style={{ fontSize: 13, color: "var(--secondary)", flex: 1 }}>{l.goal}</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                {l.vocabCount} từ · {l.kanjiCount} Kanji · {l.grammarCount} ngữ pháp · {l.questionCount} câu hỏi
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const totalQuestions = lesson.questions.length;
  const passPct = totalQuestions > 0 ? Math.round((correctCount * 100) / totalQuestions) : 0;
  const passed = totalQuestions > 0 && correctCount * 100 >= totalQuestions * 80;
  const activeKind = kindMeta(currentQ?.kind);
  const promptQuote = currentQ ? extractJapaneseQuote(currentQ.prompt) : "";
  const isCurrentRight = revealed && currentQ && picked === currentQ.correctIndex;
  const isCurrentWrong = revealed && currentQ && picked !== null && picked !== currentQ.correctIndex;

  return (
    <div>
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER FOR N3 CHAPTER & STAGES */}
      <MobileContextPicker
        icon="lessons"
        label={`Ch.${lesson.order} · ${STAGES_SHORT[stage]}`}
        sheetTitle={`Chương ${lesson.order}: ${lesson.title}`}
      >
        {(close) => (
          <div className="mobile-picker-body">
            <div className="mobile-picker-section">
              <div className="mobile-picker-label">Chọn phần trong chương</div>
              <div className="mobile-picker-list">
                {STAGES.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    className={`mobile-picker-option ${stage === idx ? "active" : ""}`}
                    onClick={() => { setStage(idx); close(); }}
                  >
                    <div>
                      <strong>{idx + 1}. {label}</strong>
                      <small>{idx === 3 ? `${totalQuestions} câu hỏi kiểm tra` : `Bước ${idx + 1} / 4`}</small>
                    </div>
                    {stage === idx && <span>✓</span>}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              style={{ width: "100%" }}
              onClick={() => { setLesson(null); close(); }}
            >
              ← Về danh sách tất cả chương N3
            </button>
          </div>
        )}
      </MobileContextPicker>

      <div className="lesson-detail-bar" style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
        <button className="icon-btn icon-btn--sm" title="Về lộ trình N3" aria-label="Về lộ trình N3" onClick={() => setLesson(null)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
        </button>
        <h1 className="page-title lesson-detail-title" style={{ fontSize: 21 }}>Chương {lesson.order}: {lesson.title}</h1>
        {stage < 3 && (
          <button className="btn btn-primary btn-compact" style={{ marginLeft: "auto" }} onClick={() => setStage((s) => Math.min(3, s + 1))}>
            Tiếp →
          </button>
        )}
        {expandedActions && <div style={{ marginLeft: stage < 3 ? 0 : "auto" }}>{expandedActions}</div>}
      </div>

      <div className="stepper lesson-stepper desktop-only">
        {STAGES.map((label, idx) => (
          <button key={label} className={`step-pill ${stage === idx ? "active" : ""}`} onClick={() => setStage(idx)}>
            <span className="step-num">{idx + 1}</span>
            <span className="desktop-only">{label}</span>
            <span className="mobile-only">{STAGES_SHORT[idx]}</span>
            {idx === 3 && totalQuestions > 0 && (
              <span className="desktop-only" style={{ fontSize: 11, opacity: 0.78 }}>({totalQuestions})</span>
            )}
          </button>
        ))}
      </div>

      {stage === 0 && (
        <div className="grid-2" style={{ alignItems: "start" }}>
          <div className="card">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Kanji trong chương ({lesson.kanji.length})</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 8 }}>
              {lesson.kanji.map((k) => (
                <button
                  key={k.character}
                  className="kanji-tile"
                  style={{ padding: 10 }}
                  onMouseEnter={(e) => enterKanji(k.character, e.currentTarget.getBoundingClientRect())}
                  onMouseLeave={leaveKanji}
                  onClick={() => { leaveKanji(); onKanjiClick(k.character); }}
                >
                  <span className="jp" style={{ fontSize: 28, fontWeight: 700 }}>{k.character}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-text)" }}>{k.hanViet.split(",")[0]}</span>
                  <span style={{ fontSize: 11, color: "var(--muted)", textAlign: "center" }}>{k.meaningVi}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Từ vựng trọng tâm ({lesson.vocabulary.length})</div>
            <div style={{ display: "grid", gap: 8 }}>
              {lesson.vocabulary.map((v) => (
                <div key={v.id} className="compound-tile" style={{ minHeight: 62 }}>
                  <div className="compound-left" style={{ minWidth: 80 }}>
                    <div className="compound-word-ruby" style={{ fontSize: 21 }}>
                      <FuriganaWord word={v.word} reading={v.reading} showFurigana={showFurigana} onKanjiClick={onKanjiClick} />
                    </div>
                  </div>
                  <div className="compound-divider" aria-hidden="true" />
                  <div className="compound-right">
                    <div className="compound-meaning" style={{ fontSize: 13.5 }}>{v.meaningVi || v.meaningsEn[0]}</div>
                  </div>
                  <AudioButton text={v.reading || v.word} ariaLabel={`Nghe ${v.word}`} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {stage === 1 && (
        <div style={{ display: "grid", gap: 12 }}>
          {lesson.grammar.map((g) => (
            <div key={g.id} className="card">
              <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.5 }}>
                <FuriganaWord
                  word={g.pattern}
                  reading={g.reading}
                  showFurigana={showFurigana}
                  onKanjiClick={onKanjiClick}
                  uniformHeight={false}
                />
              </div>
              <div className="tone-block tone-accent" style={{ marginTop: 10 }}>
                <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Ý nghĩa</div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{g.meaningVi || g.meaningEn}</div>
              </div>
              {g.formation && (
                <div className="tone-block tone-info">
                  <div className="eyebrow" style={{ color: "var(--info)" }}>Cấu trúc</div>
                  <div className="jp" style={{ fontWeight: 600 }}>{g.formation}</div>
                </div>
              )}
              {g.notes && condenseGrammarNote(g.notes, g.meaningVi).short && (
                <div className="mnemonic-strip" style={{ marginTop: 10 }}>
                  <span>{condenseGrammarNote(g.notes, g.meaningVi).short}</span>
                </div>
              )}
              {g.examples.slice(0, 2).map((ex, i) => (
                <div key={i} className="tone-block tone-particle">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.85 }}>
                      <RubySentence
                        text={ex.japanese}
                        ruby={ex.ruby}
                        showFurigana={showFurigana}
                        highlightWord={findPatternSpanInSentence(ex.japanese, g.pattern)?.matched}
                        onKanjiClick={onKanjiClick}
                      />
                    </div>
                    <AudioButton text={ex.japanese} ariaLabel="Nghe câu ví dụ" />
                  </div>
                  {ex.vietnamese && <div style={{ color: "var(--success)", fontWeight: 600, marginTop: 4 }}>{ex.vietnamese}</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {stage === 2 && (
        <div className="grid-2" style={{ alignItems: "start" }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span className="eyebrow">{lesson.readingTitle ? `Bài đọc · ${lesson.readingTitle}` : "Bài đọc hiểu"}</span>
              <div style={{ display: "flex", gap: 8 }}>
                <AudioButton text={lesson.readingJapanese} size="md" ariaLabel="Nghe toàn bộ bài đọc" />
                <button className="btn btn-secondary btn-compact" onClick={() => setShowTranslation((v) => !v)}>
                  {showTranslation ? "Ẩn bản dịch" : "Hiện bản dịch"}
                </button>
              </div>
            </div>
            <div style={{ fontSize: 20, lineHeight: 1.9 }}>
              <JpText text={lesson.readingJapanese} onKanjiClick={onKanjiClick} />
            </div>
            {showTranslation && (
              <div className="tone-block tone-success" style={{ marginTop: 14 }}>
                <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 4 }}>Bản dịch tiếng Việt</div>
                <div>{lesson.readingVietnamese}</div>
              </div>
            )}
          </div>

          <div className="card">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Hội thoại ({lesson.dialogue.length} lượt)</div>
            <div style={{ display: "grid", gap: 10 }}>
              {lesson.dialogue.map((line, idx) => (
                <div key={idx} style={{ padding: 12, borderRadius: 12, background: "var(--page)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="badge badge-info">{line.speaker}</span>
                    <AudioButton text={line.japanese} ariaLabel={`Nghe lời thoại ${line.speaker}`} />
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 600, marginTop: 6 }}>
                    <JpText text={line.japanese} onKanjiClick={onKanjiClick} />
                  </div>
                  {showTranslation && <div style={{ fontSize: 13, color: "var(--success)", marginTop: 4 }}>{line.vietnamese}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {stage === 3 && (
        <div
          className={`card ${!done && isCurrentRight ? "sheet-flash-correct" : !done && isCurrentWrong ? "sheet-flash-wrong" : ""}`}
          style={{ padding: "20px 22px" }}
        >
          {done ? (
            <div>
              <div style={{ textAlign: "center", padding: "12px 16px 20px", borderBottom: "1px solid var(--line)" }}>
                <span className={`badge ${passed ? "badge-success" : "badge-warn"}`}>
                  {passed ? "✓ Đạt chương (≥ 80%)" : "Chưa đạt ngưỡng 80%"}
                </span>
                <h2 style={{ fontSize: 28, margin: "10px 0 4px" }}>
                  Đúng {correctCount}/{totalQuestions} câu ({passPct}%)
                </h2>
                <p className="page-sub">
                  {passed
                    ? "Đã lưu kết quả hoàn thành chương này vào tiến độ học tập."
                    : "Hãy xem lại giải thích các câu chưa đúng bên dưới rồi thử làm lại nhé."}
                </p>
                <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
                  <button className="btn btn-secondary btn-compact" onClick={resetQuiz}>Làm lại bài kiểm tra</button>
                  {nextLessonSummary && (
                    <button className="btn btn-primary btn-compact" onClick={() => openLesson(nextLessonSummary.id)}>
                      Chương {nextLessonSummary.order}: {nextLessonSummary.title} →
                    </button>
                  )}
                  <button className="btn btn-secondary btn-compact" onClick={() => setLesson(null)}>Về lộ trình</button>
                </div>
              </div>

              {/* Per-question review breakdown */}
              <div style={{ marginTop: 16 }}>
                <div className="eyebrow" style={{ marginBottom: 10 }}>Tổng kết & giải thích từng câu</div>
                <div style={{ display: "grid", gap: 8 }}>
                  {lesson.questions.map((q, idx) => {
                    const rec = records.find((r) => r.index === idx);
                    const ok = rec?.isCorrect ?? false;
                    const km = kindMeta(q.kind);
                    return (
                      <div
                        key={idx}
                        className={`tone-block ${ok ? "tone-success" : "tone-accent"}`}
                        style={{ marginTop: 0 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span className={`badge ${km.badge}`} style={{ fontSize: 10.5 }}>
                              Câu {idx + 1} · {km.label}
                            </span>
                            <strong style={{ fontSize: 13, color: ok ? "var(--success)" : "var(--accent-text)" }}>
                              {ok ? "✓ Đúng" : "× Chưa đúng"}
                            </strong>
                          </div>
                        </div>
                        <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 5 }}>
                          <JpText text={q.prompt} onKanjiClick={onKanjiClick} />
                        </div>
                        {!ok && rec && (
                          <div style={{ fontSize: 12.5, color: "var(--accent-text)", marginTop: 3 }}>
                            Bạn chọn: {q.options[rec.picked]}
                          </div>
                        )}
                        <div style={{ fontSize: 13, color: "var(--success)", fontWeight: 600, marginTop: 3 }}>
                          Đáp án đúng: {q.options[q.correctIndex]}
                        </div>
                        {q.explanation && (
                          <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 3 }}>{q.explanation}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : currentQ ? (
            <div>
              {/* Top progress bar & status dots */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className={`badge ${activeKind.badge}`}>{activeKind.label}</span>
                  <span className="eyebrow">Câu {qIdx + 1} / {totalQuestions}</span>
                  <span className="badge badge-success">Đúng {correctCount}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {(currentQ.kind === "reading" || currentQ.kind === "dialogue") && (
                    <button
                      type="button"
                      className={`chip ${showReference ? "active" : ""}`}
                      style={{ minHeight: 30, fontSize: 12 }}
                      onClick={() => setShowReference((v) => !v)}
                    >
                      {showReference
                        ? "Ẩn tài liệu"
                        : currentQ.kind === "reading"
                          ? "Xem lại bài đọc"
                          : "Xem lại hội thoại"}
                    </button>
                  )}
                  <div className="sentence-step-dots" aria-label="Tiến độ câu hỏi">
                    {lesson.questions.map((_, i) => {
                      const rec = records.find((r) => r.index === i);
                      const statusClass = i === qIdx
                        ? "active"
                        : rec
                          ? rec.isCorrect
                            ? "done"
                            : "wrong"
                          : "";
                      return (
                        <span key={i} className={`n3-q-dot ${statusClass}`}>
                          {i + 1}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Optional collapsible passage / dialogue reference for reading/dialogue questions */}
              {showReference && currentQ.kind === "reading" && (
                <div className="sentence-stage-box" style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <span className="eyebrow">Bài đọc chương {lesson.order}</span>
                    <AudioButton text={lesson.readingJapanese} ariaLabel="Nghe bài đọc" />
                  </div>
                  <div style={{ fontSize: 16.5, lineHeight: 1.8 }}>
                    <JpText text={lesson.readingJapanese} onKanjiClick={onKanjiClick} />
                  </div>
                </div>
              )}

              {showReference && currentQ.kind === "dialogue" && (
                <div className="sentence-stage-box" style={{ marginBottom: 14 }}>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>Hội thoại chương {lesson.order}</div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {lesson.dialogue.map((line, i) => (
                      <div key={i} style={{ display: "flex", alignItems: "baseline", gap: 8, fontSize: 15.5, lineHeight: 1.6 }}>
                        <span className="badge badge-info" style={{ fontSize: 11 }}>{line.speaker}</span>
                        <span style={{ flex: 1 }}><JpText text={line.japanese} onKanjiClick={onKanjiClick} /></span>
                        <AudioButton text={line.japanese} ariaLabel={`Nghe lời thoại ${line.speaker}`} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Question Prompt */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
                <div style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.55, flex: 1 }}>
                  <JpText text={currentQ.prompt} onKanjiClick={onKanjiClick} />
                </div>
                {promptQuote && <AudioButton text={promptQuote} size="md" ariaLabel="Nghe câu tiếng Nhật trong đề" />}
              </div>

              {/* 4 Options with A/B/C/D badges */}
              <div className="grid-2" style={{ gap: 10, marginBottom: 14 }}>
                {currentQ.options.map((opt, idx) => {
                  const isCorrect = revealed && idx === currentQ.correctIndex;
                  const isWrong = revealed && picked === idx && !isCorrect;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={revealed}
                      onClick={() => setPicked(idx)}
                      className={`quiz-opt-btn ${isCorrect ? "is-correct" : isWrong ? "is-wrong" : ""}`}
                      style={!revealed && picked === idx ? { borderColor: "var(--info)", background: "var(--info-soft)" } : undefined}
                    >
                      <span
                        className="quiz-opt-index"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: "50%",
                          background: isCorrect || isWrong ? "rgba(255,255,255,0.24)" : "var(--page)",
                          display: "inline-grid",
                          placeItems: "center",
                          fontSize: 12,
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {OPTION_LETTERS[idx] ?? idx + 1}
                      </span>
                      <span className="jp" style={{ flex: 1, fontSize: 15.5, fontWeight: 600, lineHeight: 1.45 }}>{opt}</span>
                      {isCorrect && <strong>✓</strong>}
                      {isWrong && <strong>×</strong>}
                    </button>
                  );
                })}
              </div>

              {revealed && (
                <div className={`tone-block ${isCurrentRight ? "tone-success" : "tone-accent"}`} style={{ marginBottom: 14 }}>
                  <div className="eyebrow" style={{ color: isCurrentRight ? "var(--success)" : "var(--accent-text)", marginBottom: 4 }}>
                    {isCurrentRight ? "✓ Chính xác!" : `× Chưa đúng — Đáp án đúng: ${currentQ.options[currentQ.correctIndex]}`}
                  </div>
                  {currentQ.explanation && <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{currentQ.explanation}</div>}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span className="desktop-only" style={{ fontSize: 12, color: "var(--muted)" }}>Phím tắt: 1–4 chọn đáp án · Enter xác nhận / tiếp</span>
                <div style={{ display: "flex", gap: 10, marginLeft: "auto" }}>
                  {!revealed ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={picked === null}
                      onClick={checkCurrentAnswer}
                    >
                      Kiểm tra đáp án
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={nextQuestion}
                    >
                      {saving
                        ? "Đang lưu kết quả…"
                        : qIdx + 1 < totalQuestions
                          ? "Câu tiếp theo →"
                          : "Xem kết quả chương →"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="page-sub">Chương này chưa có câu hỏi kiểm tra.</p>
          )}
        </div>
      )}

      <CelebrationOverlay payload={celebration} onClose={() => setCelebration(null)} />
    </div>
  );
}
