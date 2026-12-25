import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AudioButton } from "../../components/AudioButton";
import { FuriganaWord } from "../../components/FuriganaWord";
import { JpText } from "../../components/JpText";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { QuickDrillModal, type QuickDrillItem } from "../../components/QuickDrillModal";
import { SearchInput } from "../../components/SearchInput";
import { StudyGameModal } from "../../components/StudyGameModal";
import { useApp } from "../../contexts/AppContext";
import { api, speakJa } from "../../services";
import { matchesQuery } from "../../services/searchUtils";
import { buildSentenceSession } from "../../services/studyGameBuilder";
import type { SentenceLesson } from "../../types";

const LEVELS = ["", "N5", "N4", "N3"];

type StudyMode = "sentence" | "passage" | "quiz";

export function SentencesPage({
  showFurigana,
  onKanjiClick,
  expandedActions,
}: {
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}) {
  const [level, setLevel] = useState("N3");
  const [topic, setTopic] = useState("");
  const [query, setQuery] = useState("");
  const [allLessons, setAllLessons] = useState<SentenceLesson[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [listCollapsed, setListCollapsed] = useState(false);

  const [mode, setMode] = useState<StudyMode>("sentence");
  const [sentIdx, setSentIdx] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [showHint, setShowHint] = useState(false);
  const [activePartIdx, setActivePartIdx] = useState<number | null>(null);

  // Reading comprehension quiz state
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [quizChecked, setQuizChecked] = useState(false);

  // Completed tracking (synced with SQL Server via AppContext) & quick drill modal
  const { sentencesDone: doneIds, toggleSentenceDone: toggleDone, markSentenceDone: markDoneIfNeeded } = useApp();
  const [drillMode, setDrillMode] = useState<"flashcard" | "game" | null>(null);

  useEffect(() => {
    api.sentences("").then(setAllLessons).catch(() => {});
  }, []);

  const levelLessons = useMemo(() => {
    if (!level) return allLessons;
    return allLessons.filter((l) => l.level === level);
  }, [allLessons, level]);

  const topics = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of levelLessons) {
      const t = (l.topic || "Câu căn bản").trim();
      map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()];
  }, [levelLessons]);

  const filteredLessons = useMemo(() => {
    return levelLessons.filter((l) => {
      if (topic && (l.topic || "Câu căn bản") !== topic) return false;
      return matchesQuery(
        query,
        l.title,
        l.japanese,
        l.translation,
        l.sourceRef,
        l.topic,
        l.context,
        ...(l.sentences ?? []).flatMap((s) => [s.japanese, s.reading, s.translation]),
        ...l.parts.flatMap((p) => [p.text, p.reading, p.meaning])
      );
    });
  }, [levelLessons, topic, query]);

  const selected = useMemo(
    () => filteredLessons.find((l) => l.id === selectedId) ?? filteredLessons[0] ?? null,
    [filteredLessons, selectedId]
  );

  // Reset per-lesson interaction state when selected lesson changes
  useEffect(() => {
    if (!selected) return;
    setSentIdx(0);
    setShowHint(false);
    setActivePartIdx(null);
    setQuizPicked(null);
    setQuizChecked(false);
    const hasSubSentences = (selected.sentences?.length ?? 0) > 0;
    setMode(hasSubSentences ? "sentence" : "passage");
  }, [selected?.id]);

  // Reset topic filter if switching levels invalidates it
  useEffect(() => {
    if (topic && !topics.some(([t]) => t === topic)) {
      setTopic("");
    }
  }, [topics, topic]);

  const subSentences = selected?.sentences ?? [];
  const hasMultiSentence = subSentences.length > 0;
  const activeSentence = hasMultiSentence ? subSentences[Math.min(sentIdx, subSentences.length - 1)] : null;

  const currentWorkKey = selected
    ? mode === "sentence" && activeSentence
      ? `${selected.id}:s:${sentIdx}`
      : `${selected.id}:full`
    : "";

  const currentDraft = drafts[currentWorkKey] ?? "";
  const isRevealed = Boolean(revealedKeys[currentWorkKey]);

  const activeJapanese =
    mode === "sentence" && activeSentence ? activeSentence.japanese : selected?.japanese ?? "";
  const activeReading =
    mode === "sentence" && activeSentence ? activeSentence.reading : "";
  const activeTranslation =
    mode === "sentence" && activeSentence ? activeSentence.translation : selected?.translation ?? "";
  const activeGrammarHint =
    mode === "sentence" && activeSentence ? activeSentence.grammar : selected?.predicate ?? "";

  const totalSentencesCount = useMemo(
    () => filteredLessons.reduce((acc, l) => acc + Math.max(1, l.sentences?.length ?? 0), 0),
    [filteredLessons]
  );

  const doneCountInView = useMemo(
    () => filteredLessons.filter((l) => doneIds.has(l.id)).length,
    [filteredLessons, doneIds]
  );

  const drillItems = useMemo<QuickDrillItem[]>(() => {
    if (!selected) return [];
    const fromParts: QuickDrillItem[] = selected.parts
      .filter((p) => p.text && p.meaning)
      .map((p, i) => ({
        id: `${selected.id}-p-${i}`,
        prompt: p.text,
        sub: p.reading ? `${p.reading}${p.role ? ` · ${p.role}` : ""}` : p.role,
        answer: p.meaning,
        speakText: p.reading || p.text,
        level: selected.level,
        topic: "vocabulary",
      }));
    if (fromParts.length >= 2) return fromParts;
    return subSentences.map((s, i) => ({
      id: `${selected.id}-s-${i}`,
      prompt: s.japanese,
      sub: s.reading,
      answer: s.translation,
      speakText: s.japanese,
      level: selected.level,
      topic: "vocabulary",
    }));
  }, [selected, subSentences]);

  const gameSession = useMemo(
    () => (selected ? buildSentenceSession(selected, filteredLessons) : null),
    [selected, filteredLessons]
  );

  function toggleReveal() {
    if (!currentWorkKey) return;
    setRevealedKeys((prev) => ({ ...prev, [currentWorkKey]: !prev[currentWorkKey] }));
  }

  function goNextSentence() {
    if (!selected) return;
    if (mode === "sentence" && sentIdx + 1 < subSentences.length) {
      setSentIdx((i) => i + 1);
      setShowHint(false);
    } else if (selected.quiz && mode !== "quiz") {
      setMode("quiz");
    } else {
      const curIdx = filteredLessons.findIndex((l) => l.id === selected.id);
      if (curIdx >= 0 && curIdx + 1 < filteredLessons.length) {
        setSelectedId(filteredLessons[curIdx + 1].id);
      }
    }
  }

  return (
    <div>
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER */}
      <MobileContextPicker
        icon="sentences"
        label={selected ? `${level || "All"} · ${selected.title}` : `Tập dịch · ${level || "Tất cả"}`}
        sheetTitle="Chọn bài & cấp độ Tập dịch"
      >
        {(close) => (
          <div className="mobile-picker-body">
            <SearchInput
              placeholder="Tìm bài, từ Nhật, nghĩa…"
              value={query}
              onChange={setQuery}
            />

            <div className="mobile-picker-section">
              <div className="mobile-picker-label">Cấp độ JLPT</div>
              <div className="mobile-picker-chips">
                {LEVELS.map((lv) => (
                  <button
                    key={lv || "all"}
                    type="button"
                    className={`mobile-picker-chip ${level === lv ? "active" : ""}`}
                    onClick={() => { setLevel(lv); close(); }}
                  >
                    {lv || "Tất cả"}
                  </button>
                ))}
              </div>
            </div>

            {topics.length > 1 && (
              <div className="mobile-picker-section">
                <div className="mobile-picker-label">Chuyên đề</div>
                <select
                  className="search-input"
                  style={{ width: "100%", minHeight: 40 }}
                  value={topic}
                  onChange={(e) => { setTopic(e.target.value); close(); }}
                  aria-label="Lọc theo chuyên đề"
                >
                  <option value="">Tất cả chuyên đề ({levelLessons.length})</option>
                  {topics.map(([name, count]) => (
                    <option key={name} value={name}>{name} ({count})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="mobile-picker-section">
              <div className="mobile-picker-label">Chọn bài ({filteredLessons.length})</div>
              <select
                className="search-input"
                style={{ width: "100%", minHeight: 40 }}
                value={selected?.id ?? ""}
                aria-label="Chọn bài dịch câu"
                onChange={(e) => { setSelectedId(e.target.value); close(); }}
              >
                {filteredLessons.length === 0 ? (
                  <option value="">Không có bài phù hợp</option>
                ) : (
                  filteredLessons.map((item, idx) => (
                    <option key={item.id} value={item.id}>
                      {doneIds.has(item.id) ? "✓ " : ""}{idx + 1}. {item.title}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}
      </MobileContextPicker>

      {/* DESKTOP Single-row Kanji-Studio Top Toolbar */}
      <div className="desktop-only" style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          className={`icon-btn ${listCollapsed ? "" : "active"}`}
          title={listCollapsed ? "Hiện danh sách bài dịch" : "Ẩn danh sách bài dịch"}
          aria-label={listCollapsed ? "Hiện danh sách bài dịch" : "Ẩn danh sách bài dịch"}
          onClick={() => setListCollapsed((v) => !v)}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
            {listCollapsed ? <polyline points="13 9 16 12 13 15" /> : <polyline points="15 9 12 12 15 15" />}
          </svg>
        </button>

        <h1 className="page-title" style={{ fontSize: 22, marginRight: 2 }}>Tập dịch câu</h1>
        <span className="badge badge-info">
          {filteredLessons.length} bài · {totalSentencesCount} câu
        </span>
        {doneCountInView > 0 && (
          <span className="badge badge-success">✓ {doneCountInView}/{filteredLessons.length}</span>
        )}

        <SearchInput
          style={{ maxWidth: 215 }}
          placeholder="Tìm bài, từ Nhật, nghĩa, chủ đề…"
          value={query}
          onChange={setQuery}
        />

        {topics.length > 1 && (
          <select
            className="search-input"
            style={{ width: "auto", maxWidth: 215, minHeight: 36 }}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Lọc theo chuyên đề"
          >
            <option value="">Tất cả chuyên đề ({levelLessons.length})</option>
            {topics.map(([name, count]) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        )}

        <div className="chip-row">
          {LEVELS.map((lv) => (
            <button
              key={lv || "all"}
              className={`chip ${level === lv ? "active" : ""}`}
              onClick={() => setLevel(lv)}
            >
              {lv || "Tất cả"}
            </button>
          ))}
        </div>

        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      <div className={`split-workspace ${listCollapsed ? "list-collapsed" : ""}`}>
        {/* Left Lesson List Pane (Desktop only — mobile uses compact dropdown above!) */}
        {!listCollapsed && (
          <div className="card kanji-list-pane desktop-only" style={{ padding: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="eyebrow">Danh sách ({filteredLessons.length})</span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                {doneCountInView} đã luyện
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
              {filteredLessons.map((item) => {
                const isDone = doneIds.has(item.id);
                const count = item.sentences?.length ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`list-item-btn ${selected?.id === item.id ? "active" : ""}`}
                    style={{ flexDirection: "column", alignItems: "stretch", gap: 3 }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent-text)" }}>
                        {item.sourceRef || item.level}
                        {count > 0 ? ` · ${count} câu` : ""}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                        {isDone && (
                          <span
                            style={{
                              width: 16,
                              height: 16,
                              borderRadius: "50%",
                              background: "var(--success)",
                              color: "#fff",
                              fontSize: 10,
                              fontWeight: 800,
                              display: "inline-grid",
                              placeItems: "center",
                            }}
                            title="Đã luyện bài này"
                          >
                            ✓
                          </span>
                        )}
                        <span className="badge badge-info" style={{ fontSize: 10, padding: "1px 6px" }}>
                          {item.level}
                        </span>
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{item.title}</div>
                    <div
                      className="jp"
                      style={{
                        fontSize: 12,
                        color: "var(--muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.japanese.replace(/\n+/g, " ")}
                    </div>
                  </button>
                );
              })}
              {filteredLessons.length === 0 && (
                <p className="page-sub" style={{ padding: 8 }}>Không tìm thấy câu phù hợp.</p>
              )}
            </div>
          </div>
        )}

        {/* Right Main Studio Workspace */}
        <div className="card" style={{ padding: "18px 20px" }}>
          {selected ? (
            <>
              {/* Header + Pictographic Action Toolbar */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  paddingBottom: 12,
                  borderBottom: "1px solid var(--line)",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: "min(220px, 100%)", flex: "1 1 220px" }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className="badge badge-info">{selected.level}</span>
                    {selected.sourceRef && <span className="badge badge-danger">{selected.sourceRef}</span>}
                    {selected.topic && <span className="badge badge-warn">{selected.topic}</span>}
                  </div>
                  <h2 style={{ fontSize: 20, fontWeight: 800, margin: "6px 0 2px", letterSpacing: "-0.01em" }}>
                    {selected.title}
                  </h2>
                  {selected.context && (
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{selected.context}</div>
                  )}
                </div>

                {/* Pictographic Action Cluster */}
                <div style={{ display: "flex", gap: 6, alignItems: "center" }} role="toolbar" aria-label="Công cụ bài dịch">
                  <AudioButton
                    text={mode === "quiz" && selected.quiz ? selected.quiz.prompt : activeJapanese}
                    size="md"
                    ariaLabel="Nghe tiếng Nhật"
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={drillItems.length === 0}
                    title="Luyện Flashcard cụm từ trong bài"
                    aria-label="Luyện Flashcard cụm từ"
                    onClick={() => setDrillMode("flashcard")}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="7" y="6" width="14" height="15" rx="2" />
                      <path d="M17 6V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={!gameSession || gameSession.pairs.length < 2}
                    title="Mở trò chơi Dojo với cụm từ bài đang học"
                    aria-label="Chơi trò chơi cụm từ trong bài"
                    onClick={() => setDrillMode("game")}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="7" width="20" height="12" rx="4" />
                      <line x1="6" y1="13" x2="10" y2="13" />
                      <line x1="8" y1="11" x2="8" y2="15" />
                      <circle cx="15.5" cy="12" r="1" fill="currentColor" />
                      <circle cx="18" cy="14" r="1" fill="currentColor" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${doneIds.has(selected.id) ? "is-remembered" : ""}`}
                    title={doneIds.has(selected.id) ? "Đã luyện xong bài này (bấm để bỏ)" : "Đánh dấu đã luyện xong bài này"}
                    aria-label="Đánh dấu đã luyện bài này"
                    aria-pressed={doneIds.has(selected.id)}
                    onClick={() => toggleDone(selected.id)}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill={doneIds.has(selected.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Study Mode Segmented Switcher (Sentence-by-Sentence / Full Passage / JLPT Comprehension) */}
              {(hasMultiSentence || selected.quiz) && (
                <div className="sentence-mode-bar">
                  <div className="sentence-mode-tabs" role="tablist" aria-label="Chế độ luyện dịch">
                    {hasMultiSentence && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === "sentence"}
                        className={`sentence-mode-tab ${mode === "sentence" ? "active" : ""}`}
                        onClick={() => setMode("sentence")}
                      >
                        Dịch từng câu ({sentIdx + 1}/{subSentences.length})
                      </button>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "passage"}
                      className={`sentence-mode-tab ${mode === "passage" ? "active" : ""}`}
                      onClick={() => setMode("passage")}
                    >
                      {hasMultiSentence ? "Cả đoạn văn" : "Luyện dịch câu"}
                    </button>
                    {selected.quiz && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === "quiz"}
                        className={`sentence-mode-tab ${mode === "quiz" ? "active" : ""}`}
                        onClick={() => setMode("quiz")}
                      >
                        Đọc hiểu JLPT {quizChecked && quizPicked === selected.quiz.correctIndex ? "✓" : ""}
                      </button>
                    )}
                  </div>

                  {/* Quick numbered sentence pills in Sentence-by-Sentence mode */}
                  {mode === "sentence" && hasMultiSentence && (
                    <div className="sentence-step-dots" aria-label="Chọn câu trong đoạn">
                      {subSentences.map((_, idx) => {
                        const key = `${selected.id}:s:${idx}`;
                        const done = Boolean(revealedKeys[key]);
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={`sentence-dot-btn ${idx === sentIdx ? "active" : ""} ${done ? "done" : ""}`}
                            onClick={() => { setSentIdx(idx); setShowHint(false); }}
                            title={`Câu ${idx + 1}/${subSentences.length}`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* MODE 3: JLPT N3 Reading Comprehension Question */}
              {mode === "quiz" && selected.quiz ? (
                <div style={{ marginTop: 14 }}>
                  <div className="sentence-stage-box" style={{ marginBottom: 14 }}>
                    <div className="eyebrow" style={{ marginBottom: 6 }}>Đoạn văn gốc · Rê chuột 1.25s vào chữ Kanji để xem nhanh</div>
                    <div style={{ fontSize: 18, lineHeight: 2.05, whiteSpace: "pre-line" }}>
                      {hasMultiSentence ? (
                        <div style={{ display: "grid", gap: 6 }}>
                          {subSentences.map((s, idx) => (
                            <div key={idx}>
                              <FuriganaWord
                                word={s.japanese}
                                reading={s.reading}
                                showFurigana={showFurigana}
                                onKanjiClick={onKanjiClick}
                                uniformHeight={false}
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <JpText text={selected.japanese} onKanjiClick={onKanjiClick} />
                      )}
                    </div>
                  </div>

                  <div
                    className={`card quiz-prompt-box ${
                      quizChecked ? (quizPicked === selected.quiz.correctIndex ? "is-correct" : "is-wrong") : ""
                    }`}
                    style={{ padding: "16px 18px" }}
                  >
                    <div className="eyebrow" style={{ color: "var(--accent-text)", marginBottom: 6 }}>
                      Câu hỏi đọc hiểu {selected.level}
                    </div>
                    <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.55, marginBottom: 14 }}>
                      <JpText text={selected.quiz.prompt} onKanjiClick={onKanjiClick} />
                    </div>

                    <div style={{ display: "grid", gap: 8 }}>
                      {selected.quiz.options.map((opt, idx) => {
                        const isCorrect = quizChecked && idx === selected.quiz!.correctIndex;
                        const isWrong = quizChecked && quizPicked === idx && !isCorrect;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={quizChecked}
                            onClick={() => setQuizPicked(idx)}
                            className={`quiz-opt-btn ${isCorrect ? "is-correct" : isWrong ? "is-wrong" : ""}`}
                            style={
                              !quizChecked && quizPicked === idx
                                ? { borderColor: "var(--info)", background: "var(--info-soft)" }
                                : undefined
                            }
                          >
                            <span
                              className="quiz-opt-index"
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: "50%",
                                background: isCorrect || isWrong ? "rgba(255,255,255,0.22)" : "var(--page)",
                                display: "inline-grid",
                                placeItems: "center",
                                fontSize: 12,
                                fontWeight: 800,
                                flexShrink: 0,
                              }}
                            >
                              {idx + 1}
                            </span>
                            <span className="jp" style={{ flex: 1, fontSize: 15.5, fontWeight: 600, lineHeight: 1.45 }}>
                              {opt}
                            </span>
                            {isCorrect && <strong>✓</strong>}
                            {isWrong && <strong>×</strong>}
                          </button>
                        );
                      })}
                    </div>

                    {quizChecked && selected.quiz.explanation && (
                      <div className="tone-block tone-success" style={{ marginTop: 14 }}>
                        <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 4 }}>Giải thích đáp án</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{selected.quiz.explanation}</div>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
                      {!quizChecked ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-compact"
                          disabled={quizPicked === null}
                          onClick={() => {
                            setQuizChecked(true);
                            if (quizPicked === selected.quiz?.correctIndex) {
                              markDoneIfNeeded(selected.id);
                            }
                          }}
                        >
                          Kiểm tra đáp án
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            onClick={() => { setQuizPicked(null); setQuizChecked(false); }}
                          >
                            Làm lại câu hỏi
                          </button>
                          <button type="button" className="btn btn-primary btn-compact" onClick={goNextSentence}>
                            Sang bài tiếp theo →
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* MODE 1 & 2: Japanese Focus Stage */}
                  <div className="sentence-stage-box" style={{ marginTop: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 6 }}>
                      <span className="eyebrow">
                        {mode === "sentence" && activeSentence
                          ? `Câu ${sentIdx + 1} / ${subSentences.length}`
                          : hasMultiSentence
                            ? `Toàn bộ đoạn văn (${subSentences.length} câu)`
                            : "Câu tiếng Nhật cần dịch"}
                      </span>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        {activeGrammarHint && (
                          <button
                            type="button"
                            className={`chip ${showHint ? "active" : ""}`}
                            style={{ minHeight: 28, padding: "0 10px", fontSize: 12 }}
                            onClick={() => setShowHint((h) => !h)}
                          >
                            {showHint ? "Ẩn gợi ý" : "Gợi ý ngữ pháp"}
                          </button>
                        )}
                        {mode === "sentence" && hasMultiSentence && (
                          <>
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm"
                              disabled={sentIdx <= 0}
                              aria-label="Câu trước"
                              title="Câu trước"
                              onClick={() => { setSentIdx((i) => Math.max(0, i - 1)); setShowHint(false); }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm"
                              disabled={sentIdx >= subSentences.length - 1}
                              aria-label="Câu sau"
                              title="Câu sau"
                              onClick={() => { setSentIdx((i) => Math.min(subSentences.length - 1, i + 1)); setShowHint(false); }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className="sentence-jp-hero"
                      style={{
                        fontSize: mode === "passage" && hasMultiSentence ? 19.5 : 24,
                        whiteSpace: "pre-line",
                      }}
                    >
                      {mode === "passage" && hasMultiSentence ? (
                        <div style={{ display: "grid", gap: 6 }}>
                          {subSentences.map((s, idx) => (
                            <div key={idx}>
                              <FuriganaWord
                                word={s.japanese}
                                reading={s.reading}
                                showFurigana={showFurigana}
                                onKanjiClick={onKanjiClick}
                                uniformHeight={false}
                              />
                            </div>
                          ))}
                        </div>
                      ) : activeReading ? (
                        <FuriganaWord
                          word={activeJapanese}
                          reading={activeReading}
                          showFurigana={showFurigana}
                          onKanjiClick={onKanjiClick}
                          uniformHeight={false}
                        />
                      ) : (
                        <JpText text={activeJapanese} onKanjiClick={onKanjiClick} />
                      )}
                    </div>

                    {/* Optional non-spoiler Grammar Hint */}
                    {showHint && activeGrammarHint && (
                      <div className="mnemonic-strip" style={{ marginTop: 10 }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 2 }}>
                          <path d="M9 18h6" />
                          <path d="M10 22h4" />
                          <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
                        </svg>
                        <span>{activeGrammarHint}</span>
                      </div>
                    )}
                  </div>

                  {/* Interactive Translation Workbench: Draft + Reference Side-by-Side */}
                  <div className="grid-2" style={{ gap: 12, marginTop: 12, alignItems: "stretch" }}>
                    <div className="sentence-draft-pane">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <span className="eyebrow">Bản dịch của bạn</span>
                        <span className="desktop-only" style={{ fontSize: 11, color: "var(--muted)" }}>Ctrl + Enter để đối chiếu</span>
                      </div>
                      <textarea
                        className="search-input"
                        rows={mode === "passage" && hasMultiSentence ? 5 : 3}
                        style={{ resize: "vertical", lineHeight: 1.55, flex: 1 }}
                        placeholder="Gõ bản dịch tiếng Việt của bạn vào đây…"
                        value={currentDraft}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [currentWorkKey]: e.target.value }))}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                            e.preventDefault();
                            if (!isRevealed) toggleReveal();
                          }
                        }}
                      />
                      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", justifyContent: "space-between" }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-compact"
                          onClick={toggleReveal}
                        >
                          {isRevealed ? "Ẩn bản dịch mẫu" : "Đối chiếu bản dịch →"}
                        </button>
                        <div style={{ display: "flex", gap: 6 }}>
                          {currentDraft && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-compact"
                              onClick={() => setDrafts((prev) => ({ ...prev, [currentWorkKey]: "" }))}
                            >
                              Xóa nháp
                            </button>
                          )}
                          {isRevealed && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-compact"
                              onClick={goNextSentence}
                            >
                              {mode === "sentence" && sentIdx + 1 < subSentences.length
                                ? "Câu tiếp →"
                                : selected.quiz
                                  ? "Làm đọc hiểu →"
                                  : "Bài tiếp →"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`tone-block ${isRevealed ? "tone-success" : "tone-info"}`}
                      style={{ marginTop: 0, display: "flex", flexDirection: "column", justifyContent: "space-between" }}
                    >
                      <div>
                        <div className="eyebrow" style={{ color: isRevealed ? "var(--success)" : "var(--info)", marginBottom: 6 }}>
                          Bản dịch tham khảo
                        </div>
                        {isRevealed ? (
                          <div style={{ fontSize: 15.5, fontWeight: 600, lineHeight: 1.6, whiteSpace: "pre-line" }}>
                            {activeTranslation}
                          </div>
                        ) : (
                          <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.55, marginTop: 6 }}>
                            Hãy tự dịch sang tiếng Việt ở ô bên trái trước, sau đó bấm <strong>Đối chiếu bản dịch →</strong> để so sánh sắc thái, kính ngữ và các điểm dễ nhầm.
                          </div>
                        )}
                      </div>

                      {isRevealed && selected.checkpoints.length > 0 && (
                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed rgba(46,125,91,0.28)" }}>
                          <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 4 }}>Điểm tự kiểm tra</div>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--secondary)", lineHeight: 1.5 }}>
                            {selected.checkpoints.map((c, i) => <li key={i}>{c}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Interactive Key Phrases & Parts Strip */}
                  {selected.parts.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <span className="eyebrow">Cụm từ & Cấu tạo quan trọng ({selected.parts.length})</span>
                        <span className="desktop-only" style={{ fontSize: 11, color: "var(--muted)" }}>Bấm vào cụm từ để nghe & xem giải thích</span>
                      </div>
                      <div className="sentence-parts-grid">
                        {selected.parts.map((p, idx) => {
                          const isActive = activePartIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              className={`sentence-part-chip ${isActive ? "active" : ""}`}
                              onClick={() => {
                                setActivePartIdx(isActive ? null : idx);
                                if (!isActive) speakJa(p.reading || p.text);
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                                <span style={{ fontSize: 16.5, fontWeight: 700, lineHeight: 1.55 }}>
                                  <FuriganaWord
                                    word={p.text}
                                    reading={p.reading}
                                    showFurigana={showFurigana}
                                    onKanjiClick={onKanjiClick}
                                  />
                                </span>
                                {p.role && <span className="sentence-part-role">{p.role}</span>}
                              </div>
                              <div style={{ fontSize: 12.5, color: "var(--success)", fontWeight: 600, marginTop: 2 }}>
                                {p.meaning}
                              </div>
                              {isActive && p.explanation && (
                                <div style={{ fontSize: 12, color: "var(--secondary)", marginTop: 4, paddingTop: 4, borderTop: "1px dashed var(--line)" }}>
                                  {p.explanation}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Semantic Color-Coded Structural Notes (Blue=Structure, Purple=Particles, Orange=Clauses) */}
                  <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                    {(selected.core || selected.predicate) && (
                      <div className="tone-block tone-info" style={{ marginTop: 0 }}>
                        <div className="eyebrow" style={{ color: "var(--info)", marginBottom: 4 }}>Khung câu & Vị ngữ</div>
                        {selected.core && <div style={{ fontSize: 13.5, lineHeight: 1.5 }}><strong>Ý lõi:</strong> {selected.core}</div>}
                        {selected.predicate && <div style={{ fontSize: 13, marginTop: 4, color: "var(--secondary)", lineHeight: 1.5 }}><strong>Vị ngữ:</strong> {selected.predicate}</div>}
                      </div>
                    )}

                    {selected.particles.length > 0 && (
                      <div className="tone-block tone-particle" style={{ marginTop: 0 }}>
                        <div className="eyebrow" style={{ color: "var(--particle)", marginBottom: 4 }}>Trợ từ & Từ nối cần chú ý</div>
                        {selected.particles.map((p, i) => (
                          <div key={i} style={{ fontSize: 13, marginBottom: 3, lineHeight: 1.45 }}>
                            {p.label && <strong className="jp">{p.label}: </strong>}{p.explanation}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {selected.clauses.length > 0 && (
                    <div className="tone-block tone-warn" style={{ marginTop: 10 }}>
                      <div className="eyebrow" style={{ color: "var(--warn)", marginBottom: 4 }}>Mệnh đề & Điểm bẫy cần lưu ý</div>
                      {selected.clauses.map((c, i) => (
                        <div key={i} style={{ fontSize: 13, marginBottom: 3, lineHeight: 1.45 }}>
                          {c.label && <strong>{c.label}: </strong>}{c.explanation}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <p className="page-sub">Chọn một bài ở danh sách bên trái để bắt đầu luyện dịch.</p>
          )}
        </div>
      </div>

      {selected && drillMode === "flashcard" && (
        <QuickDrillModal
          title={`${selected.sourceRef || selected.level} · ${selected.title}`}
          badge={selected.level}
          items={drillItems}
          mode="flashcard"
          onClose={() => setDrillMode(null)}
        />
      )}

      {gameSession && drillMode === "game" && gameSession.pairs.length >= 2 && (
        <StudyGameModal session={gameSession} onClose={() => setDrillMode(null)} />
      )}
    </div>
  );
}
