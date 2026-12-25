import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AudioButton } from "../../components/AudioButton";
import { FuriganaWord } from "../../components/FuriganaWord";
import { isKanjiChar } from "../../components/JpText";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { QuickDrillModal, type QuickDrillItem } from "../../components/QuickDrillModal";
import { SearchInput } from "../../components/SearchInput";
import { StudyGameModal } from "../../components/StudyGameModal";
import { useApp } from "../../contexts/AppContext";
import { api } from "../../services";
import { matchesQuery } from "../../services/searchUtils";
import { buildVocabularySession } from "../../services/studyGameBuilder";
import type { MinnaVocabLessonSummary, N3LessonSummary, VocabularyItem, VocabularyPageResponse } from "../../types";
import { HighlightVocabWord, VocabDetailDrawer } from "./components/VocabDetailDrawer";

const LEVELS = ["", "N5", "N4", "N3", "N2", "N1"];
const PAGE_SIZE = 12;
const LESSON_SIZE = 25;

export function VocabularyPage({
  showFurigana,
  onKanjiClick,
  expandedActions,
}: {
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}) {
  const { vocabRemembered, toggleVocabRemembered } = useApp();

  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("N5");
  const [page, setPage] = useState(1);
  const [sourceId, setSourceId] = useState("minna:minna-01");
  const [onlyUnremembered, setOnlyUnremembered] = useState(false);

  const [minnaLessons, setMinnaLessons] = useState<MinnaVocabLessonSummary[]>([]);
  const [n3Lessons, setN3Lessons] = useState<N3LessonSummary[]>([]);
  const [lessonItems, setLessonItems] = useState<VocabularyItem[]>([]);
  const [data, setData] = useState<VocabularyPageResponse | null>(null);
  const [selected, setSelected] = useState<VocabularyItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drillMode, setDrillMode] = useState<"flashcard" | "game" | null>(null);

  useEffect(() => {
    api.minnaVocabLessons().then(setMinnaLessons).catch(() => {});
    api.n3Course().then((c) => setN3Lessons(c.lessons)).catch(() => {});
  }, []);

  // Load OpenJLPT paginated list (either full level or a specific 25-word JLPT lesson unit)
  useEffect(() => {
    if (sourceId.startsWith("n3:") || sourceId.startsWith("minna:")) return;
    const isSearching = query.trim().length > 0;
    const isJlptUnit = sourceId.startsWith("unit:") && !isSearching;
    const unitNum = isJlptUnit ? Number(sourceId.slice(5)) : 0;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api
        .vocabulary(query, level, isJlptUnit ? unitNum : page, isJlptUnit ? LESSON_SIZE : PAGE_SIZE, ctrl.signal)
        .then((res) => {
          setData(res);
          setSelected((cur) => (cur && res.items.some((i) => i.id === cur.id) ? cur : res.items[0] ?? null));
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [sourceId, query, level, page]);

  // Load Minna 1-50 or N3 thematic chapter vocabulary
  useEffect(() => {
    if (!sourceId.startsWith("n3:") && !sourceId.startsWith("minna:")) return;
    setPage(1);
    setDrawerOpen(false);
    if (sourceId.startsWith("minna:")) {
      const id = sourceId.slice(6);
      api
        .minnaVocabLesson(id)
        .then((d) => {
          setLessonItems(d.items);
          setSelected(d.items[0] ?? null);
        })
        .catch(() => setLessonItems([]));
    } else {
      const id = sourceId.slice(3);
      api
        .n3Lesson(id)
        .then((d) => {
          setLessonItems(d.vocabulary);
          setSelected(d.vocabulary[0] ?? null);
        })
        .catch(() => setLessonItems([]));
    }
  }, [sourceId]);

  const jlptUnitCount = useMemo(() => {
    const lvTotal = level
      ? (data?.levelCounts?.[level] ?? 0)
      : Object.values(data?.levelCounts ?? {}).reduce((a, b) => a + b, 0);
    return Math.min(40, Math.ceil(lvTotal / LESSON_SIZE));
  }, [data, level]);

  const isCustomLesson = sourceId.startsWith("n3:") || sourceId.startsWith("minna:");
  const isUnit = sourceId.startsWith("unit:") && query.trim().length === 0;

  const filteredCustomItems = useMemo(() => {
    if (!isCustomLesson) return [];
    return lessonItems.filter((v) => {
      if (onlyUnremembered && vocabRemembered.has(v.id)) return false;
      return matchesQuery(query, v.word, v.reading, v.romaji, v.hanViet ?? "", v.meaningVi, ...v.meaningsEn);
    });
  }, [isCustomLesson, lessonItems, onlyUnremembered, vocabRemembered, query]);

  const rawPageItems = useMemo(() => {
    if (isCustomLesson) return filteredCustomItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const items = data?.items ?? [];
    return onlyUnremembered ? items.filter((v) => !vocabRemembered.has(v.id)) : items;
  }, [isCustomLesson, filteredCustomItems, page, data, onlyUnremembered, vocabRemembered]);

  const displayedItems = rawPageItems;
  const totalMatches = isCustomLesson
    ? filteredCustomItems.length
    : isUnit
      ? displayedItems.length
      : data?.totalMatches ?? 0;
  const pageCount = isUnit ? 1 : Math.max(1, Math.ceil(totalMatches / PAGE_SIZE));

  // Keep selected card synchronized with visible items
  useEffect(() => {
    if (displayedItems.length === 0) {
      setSelected(null);
      setDrawerOpen(false);
      return;
    }
    if (!selected || !displayedItems.some((x) => x.id === selected.id)) {
      setSelected(displayedItems[0]);
    }
  }, [displayedItems, selected]);

  // Remembered progress within the active lesson or visible page
  const scopePool = isCustomLesson ? lessonItems : (data?.items ?? []);
  const rememberedInScope = useMemo(
    () => scopePool.reduce((acc, item) => acc + (vocabRemembered.has(item.id) ? 1 : 0), 0),
    [scopePool, vocabRemembered]
  );

  const drillItems = useMemo<QuickDrillItem[]>(
    () =>
      (isCustomLesson ? filteredCustomItems : displayedItems).map((v) => ({
        id: v.id,
        prompt: v.word,
        sub: `${v.reading}${v.hanViet ? ` · ${v.hanViet.toUpperCase()}` : v.romaji ? ` · ${v.romaji}` : ""}`,
        answer: v.meaningVi || v.meaningsEn.slice(0, 2).join("; "),
        speakText: v.reading || v.word,
        level: v.level,
        topic: "vocabulary",
      })),
    [isCustomLesson, filteredCustomItems, displayedItems]
  );

  const activeSourceLabel = useMemo(() => {
    if (sourceId === "all") return `Từ vựng ${level || "tất cả"} · Trang ${page}`;
    if (sourceId.startsWith("unit:"))
      return `Từ vựng ${level || "JLPT"} · Bài ${sourceId.slice(5)} (${displayedItems.length} từ)`;
    if (sourceId.startsWith("minna:")) {
      const m = minnaLessons.find((x) => x.id === sourceId.slice(6));
      return m ? `${m.title} (${m.level} · ${m.count} từ)` : "Minna no Nihongo";
    }
    const l = n3Lessons.find((x) => x.id === sourceId.slice(3));
    return l ? `Khóa N3 · Chương ${l.order}: ${l.title}` : "Khóa N3";
  }, [sourceId, level, page, displayedItems.length, minnaLessons, n3Lessons]);

  const minnaN5 = useMemo(() => minnaLessons.filter((m) => m.level === "N5"), [minnaLessons]);
  const minnaN4 = useMemo(() => minnaLessons.filter((m) => m.level === "N4"), [minnaLessons]);

  const mobilePillLabel = useMemo(() => {
    if (sourceId.startsWith("minna:")) {
      const m = minnaLessons.find((x) => x.id === sourceId.slice(6));
      return m ? m.title : "Minna";
    }
    if (sourceId.startsWith("n3:")) {
      const l = n3Lessons.find((x) => x.id === sourceId.slice(3));
      return l ? `N3 · Ch.${l.order}` : "Khóa N3";
    }
    if (sourceId.startsWith("unit:")) {
      return `${level || "JLPT"} · Bài ${sourceId.slice(5)}`;
    }
    return `OpenJLPT · ${level || "Tất cả"}`;
  }, [sourceId, level, minnaLessons, n3Lessons]);

  const gameSession = useMemo(() => {
    const badge = sourceId.startsWith("minna:") ? "Minna" : sourceId.startsWith("n3:") ? "N3" : level || "JLPT";
    const sessLevel = sourceId.startsWith("minna:")
      ? (minnaLessons.find((m) => m.id === sourceId.slice(6))?.level ?? "N5")
      : sourceId.startsWith("n3:")
        ? "N3"
        : level || "N5";
    return buildVocabularySession(
      activeSourceLabel,
      badge,
      sessLevel,
      isCustomLesson ? filteredCustomItems : displayedItems
    );
  }, [activeSourceLabel, sourceId, level, minnaLessons, isCustomLesson, filteredCustomItems, displayedItems]);

  const selectedIndex = selected ? displayedItems.findIndex((x) => x.id === selected.id) : -1;
  const selectedExample = selected?.examples[0] ?? null;
  const selectedKanji = useMemo(() => {
    if (!selected) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of [...selected.word]) {
      if (isKanjiChar(ch) && !seen.has(ch)) {
        seen.add(ch);
        list.push(ch);
      }
    }
    return list;
  }, [selected]);

  const navigateSelected = (delta: -1 | 1) => {
    if (selectedIndex < 0) return;
    const next = displayedItems[selectedIndex + delta];
    if (next) setSelected(next);
  };

  return (
    <div>
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER (<= 860px) */}
      <MobileContextPicker
        icon="vocabulary"
        label={mobilePillLabel}
        sheetTitle="Chọn bài & lọc Từ vựng"
      >
        {(close) => (
          <div className="mobile-picker-body">
            <SearchInput
              placeholder="Tìm từ Nhật, Hán Việt, nghĩa…"
              value={query}
              onChange={(v) => { setQuery(v); setPage(1); }}
            />

            <div className="mobile-picker-section">
              <div className="mobile-picker-label">Nguồn &amp; Bài học</div>
              <select
                className="search-input"
                style={{ width: "100%", minHeight: 40 }}
                value={sourceId}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setPage(1);
                  setOnlyUnremembered(false);
                  close();
                }}
                aria-label="Chọn bài từ vựng"
              >
                {minnaN5.length > 0 && (
                  <optgroup label="Minna N5 (Bài 1–25)">
                    {minnaN5.map((m) => (
                      <option key={m.id} value={`minna:${m.id}`}>{m.title} ({m.count} từ)</option>
                    ))}
                  </optgroup>
                )}
                {minnaN4.length > 0 && (
                  <optgroup label="Minna N4 (Bài 26–50)">
                    {minnaN4.map((m) => (
                      <option key={m.id} value={`minna:${m.id}`}>{m.title} ({m.count} từ)</option>
                    ))}
                  </optgroup>
                )}
                {n3Lessons.length > 0 && (
                  <optgroup label="Khóa N3 (24 chương)">
                    {n3Lessons.map((l) => (
                      <option key={l.id} value={`n3:${l.id}`}>N3 · Ch.{l.order}: {l.title}</option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={`OpenJLPT (${level || "Tất cả"})`}>
                  <option value="all">OpenJLPT · Tất cả ({level || "JLPT"})</option>
                  {Array.from({ length: jlptUnitCount }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={`unit:${num}`}>OpenJLPT {level || "JLPT"} · Bài {num}</option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="mobile-picker-section">
              <div className="mobile-picker-label">Chuyển nhanh cấp OpenJLPT</div>
              <div className="mobile-picker-chips">
                {LEVELS.map((lv) => {
                  const active = !isCustomLesson && level === lv;
                  return (
                    <button
                      key={lv || "all"}
                      type="button"
                      className={`mobile-picker-chip ${active ? "active" : ""}`}
                      onClick={() => {
                        setLevel(lv);
                        setSourceId("all");
                        setPage(1);
                        setOnlyUnremembered(false);
                        close();
                      }}
                    >
                      {lv || "Tất cả"}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mobile-picker-section">
              <button
                type="button"
                className={`mobile-picker-option ${onlyUnremembered ? "active" : ""}`}
                onClick={() => {
                  setOnlyUnremembered((v) => !v);
                  setPage(1);
                  close();
                }}
              >
                <div>
                  <strong>{onlyUnremembered ? "Hiện lại tất cả từ" : "Chỉ hiện từ chưa nhớ"}</strong>
                  <small>Đã nhớ {rememberedInScope}/{scopePool.length} từ trong mục này</small>
                </div>
                {onlyUnremembered && <span>✓</span>}
              </button>
            </div>
          </div>
        )}
      </MobileContextPicker>

      {/* MOBILE ULTRA-CLEAN 1-ROW QUICK ACTION STRIP (Progress + Icon-only Flashcard & Game, no Quizlet) */}
      <div className="mobile-only mobile-vocab-strip">
        <button
          type="button"
          className={`vocab-progress-pill ${onlyUnremembered ? "is-filtering" : ""}`}
          aria-pressed={onlyUnremembered}
          onClick={() => { setOnlyUnremembered((v) => !v); setPage(1); }}
        >
          {onlyUnremembered
            ? `Chưa nhớ (${Math.max(0, scopePool.length - rememberedInScope)})`
            : `Đã nhớ ${rememberedInScope}/${scopePool.length}`}
        </button>

        <div className="mobile-vocab-strip-actions" role="toolbar" aria-label="Luyện từ vựng">
          <button
            type="button"
            className="icon-btn icon-btn--sm icon-btn--primary"
            disabled={drillItems.length === 0}
            title="Luyện Flashcard 3D"
            aria-label="Luyện Flashcard từ vựng"
            onClick={() => setDrillMode("flashcard")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="7" y="6" width="14" height="15" rx="2" />
              <path d="M17 6V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
            </svg>
          </button>

          <button
            type="button"
            className="icon-btn icon-btn--sm"
            disabled={gameSession.pairs.length < 2}
            title="Chơi trò chơi Dojo"
            aria-label="Chơi trò chơi từ vựng"
            onClick={() => setDrillMode("game")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="12" rx="4" />
              <line x1="6" y1="13" x2="10" y2="13" /><line x1="8" y1="11" x2="8" y2="15" />
              <circle cx="15.5" cy="12" r="1" fill="currentColor" /><circle cx="18" cy="14" r="1" fill="currentColor" />
            </svg>
          </button>
        </div>
      </div>

      {/* DESKTOP Mẫu 1 Single-Row Unified Toolbar */}
      <div className="vocab-toolbar desktop-only">
        <h1 className="page-title" style={{ fontSize: 22, marginRight: 2 }}>
          Từ vựng
        </h1>

        <select
          className="search-input vocab-lesson-select"
          style={{ width: "auto", maxWidth: 235, minHeight: 36 }}
          value={sourceId}
          onChange={(e) => {
            setSourceId(e.target.value);
            setPage(1);
            setOnlyUnremembered(false);
          }}
          aria-label="Chọn bài từ vựng"
        >
          {minnaN5.length > 0 && (
            <optgroup label="Minna no Nihongo N5 (Bài 1–25)">
              {minnaN5.map((m) => (
                <option key={m.id} value={`minna:${m.id}`}>
                  {m.title} ({m.count} từ)
                </option>
              ))}
            </optgroup>
          )}
          {minnaN4.length > 0 && (
            <optgroup label="Minna no Nihongo N4 (Bài 26–50)">
              {minnaN4.map((m) => (
                <option key={m.id} value={`minna:${m.id}`}>
                  {m.title} ({m.count} từ)
                </option>
              ))}
            </optgroup>
          )}
          {n3Lessons.length > 0 && (
            <optgroup label="Khóa học N3 (24 chương)">
              {n3Lessons.map((l) => (
                <option key={l.id} value={`n3:${l.id}`}>
                  N3 · Chương {l.order}: {l.title} ({l.vocabCount})
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={`Kho OpenJLPT (${level || "Tất cả"})`}>
            <option value="all">OpenJLPT · Tất cả ({level || "JLPT"})</option>
            {Array.from({ length: jlptUnitCount }, (_, i) => i + 1).map((num) => (
              <option key={num} value={`unit:${num}`}>
                OpenJLPT {level || "JLPT"} · Bài {num} ({LESSON_SIZE} từ)
              </option>
            ))}
          </optgroup>
        </select>

        <button
          type="button"
          className={`vocab-progress-pill ${onlyUnremembered ? "is-filtering" : ""}`}
          aria-pressed={onlyUnremembered}
          title={onlyUnremembered ? "Đang lọc từ chưa nhớ — bấm để hiện tất cả" : "Bấm để chỉ hiện các từ chưa nhớ"}
          onClick={() => {
            setOnlyUnremembered((v) => !v);
            setPage(1);
          }}
        >
          {onlyUnremembered ? (
            <>Chưa nhớ ({Math.max(0, scopePool.length - rememberedInScope)})</>
          ) : (
            <>
              Đã nhớ {rememberedInScope}/{scopePool.length}
            </>
          )}
        </button>

        <SearchInput
          style={{ maxWidth: 230 }}
          placeholder="Tìm từ Nhật, Hán Việt, nghĩa…"
          value={query}
          onChange={(v) => {
            setQuery(v);
            setPage(1);
          }}
        />

        {!isCustomLesson && (
          <>
            <select
              className="mobile-only mobile-mini-select mobile-mini-select--xs"
              value={level}
              aria-label="Chọn cấp JLPT"
              onChange={(e) => {
                setLevel(e.target.value);
                setSourceId("all");
                setPage(1);
              }}
            >
              {LEVELS.map((lv) => (
                <option key={lv || "all"} value={lv}>{lv || "Tất cả"}</option>
              ))}
            </select>
            <div className="chip-row desktop-only" style={{ gap: 5 }}>
              {LEVELS.map((lv) => (
                <button
                  key={lv || "all"}
                  type="button"
                  className={`chip ${level === lv ? "active" : ""}`}
                  onClick={() => {
                    setLevel(lv);
                    setSourceId("all");
                    setPage(1);
                  }}
                >
                  {lv || "Tất cả"}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="vocab-toolbar-actions" role="toolbar" aria-label="Công cụ luyện từ vựng">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            disabled={drillItems.length === 0}
            title="Luyện Flashcard 3D bài đang mở"
            aria-label="Luyện Flashcard từ vựng"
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
            disabled={gameSession.pairs.length < 2}
            title="Chơi trò chơi Dojo với từ vựng bài đang mở"
            aria-label="Chơi trò chơi từ vựng đang học"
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
          {expandedActions}
        </div>
      </div>

      {/* Main Card Surface: Full-Width 3-Column Word Card Grid + Pagination + Bottom Context Strip */}
      <div className="card vocab-stage-card">
        {displayedItems.length > 0 ? (
          <div className="vocab-card-grid">
            {displayedItems.map((item) => {
              const isSelected = selected?.id === item.id;
              const isRemembered = vocabRemembered.has(item.id);
              const meaning = item.meaningVi || item.meaningsEn.slice(0, 2).join("; ");
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  className={`vocab-card ${isSelected ? "is-selected" : ""} ${isRemembered ? "is-remembered" : ""}`}
                  onClick={() => {
                    setSelected(item);
                    if (window.innerWidth <= 640) setDrawerOpen(true);
                  }}
                  onDoubleClick={() => {
                    setSelected(item);
                    setDrawerOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(item);
                      if (e.key === "Enter") setDrawerOpen(true);
                    }
                  }}
                >
                  <div className="vocab-card-top">
                    <div className="vocab-card-word">
                      <FuriganaWord
                        word={item.word}
                        reading={item.reading}
                        showFurigana={showFurigana}
                        onKanjiClick={onKanjiClick}
                      />
                    </div>
                    <div
                      className="vocab-card-actions"
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <AudioButton
                        text={item.reading || item.word}
                        size="sm"
                        ariaLabel={`Nghe phát âm ${item.word}`}
                      />
                      <button
                        type="button"
                        className={`vocab-remember-btn ${isRemembered ? "is-remembered" : ""}`}
                        aria-pressed={isRemembered}
                        aria-label={isRemembered ? `Bỏ đánh dấu đã nhớ ${item.word}` : `Đánh dấu đã nhớ ${item.word}`}
                        title={isRemembered ? "Đã nhớ (bấm để bỏ)" : "Đánh dấu đã nhớ"}
                        onClick={() => toggleVocabRemembered(item.id)}
                      >
                        {isRemembered ? "✓" : "☆"}
                      </button>
                    </div>
                  </div>

                  <div className="vocab-card-bottom">
                    <span className={`vocab-card-meaning ${isRemembered ? "is-remembered" : ""}`}>{meaning}</span>
                    {item.level && <span className="vocab-card-level">{item.level}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ padding: "28px 14px", textAlign: "center" }}>
            <div style={{ fontSize: 14, color: "var(--secondary)", fontWeight: 600, marginBottom: 8 }}>
              {onlyUnremembered
                ? "Bạn đã đánh dấu nhớ hết các từ trong mục này!"
                : query.trim()
                  ? `Không tìm thấy “${query}” trong bài hiện tại.`
                  : "Chưa có từ vựng nào trong mục này."}
            </div>
            <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
              {onlyUnremembered && (
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setOnlyUnremembered(false)}>
                  Hiện lại tất cả từ
                </button>
              )}
              {query.trim() && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => {
                    setSourceId("all");
                    setLevel("");
                    setOnlyUnremembered(false);
                    setPage(1);
                  }}
                >
                  Tìm trong toàn bộ kho từ vựng →
                </button>
              )}
            </div>
          </div>
        )}

        {/* Compact Pagination Strip */}
        {pageCount > 1 && (
          <div className="vocab-pagination">
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Trang trước
            </button>
            <span style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600 }}>
              Trang {page} / {pageCount} · {totalMatches.toLocaleString("vi-VN")} từ
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            >
              Trang sau →
            </button>
          </div>
        )}

        {/* Contextual Bottom Detail Strip (Desktop — on mobile tapping any card opens the bottom sheet directly!) */}
        {selected && (
          <div className="vocab-context-strip desktop-only">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="vocab-context-head">
                <span className="eyebrow">
                  {selectedExample ? "Ví dụ cho từ đang chọn" : "Xem nhanh từ đang chọn"}
                </span>
                <span className="jp" style={{ fontSize: 13, fontWeight: 800, color: "var(--text)" }}>
                  {selected.word}
                </span>
                {selected.reading && selected.reading !== selected.word && (
                  <span className="jp" style={{ fontSize: 12, color: "var(--muted)" }}>
                    ({selected.reading})
                  </span>
                )}
                {selected.hanViet && (
                  <span style={{ fontSize: 11, fontWeight: 800, color: "var(--accent-text)", textTransform: "uppercase" }}>
                    · {selected.hanViet}
                  </span>
                )}
              </div>

              {selectedExample ? (
                <>
                  <div className="jp" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.75, marginTop: 4 }}>
                    <HighlightVocabWord
                      sentence={selectedExample.japanese}
                      word={selected.word}
                      ruby={selectedExample.ruby}
                      showFurigana={showFurigana}
                      onKanjiClick={onKanjiClick}
                    />
                  </div>
                  {(selectedExample.vietnamese || selectedExample.english) && (
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: selectedExample.vietnamese ? "var(--success)" : "var(--secondary)",
                        marginTop: 2,
                      }}
                    >
                      {selectedExample.vietnamese || selectedExample.english}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 5 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: "var(--success)" }}>
                    {selected.meaningVi || selected.meaningsEn.slice(0, 2).join("; ")}
                  </span>
                  {selected.romaji && (
                    <span style={{ fontSize: 12.5, color: "var(--muted)" }}>· {selected.romaji}</span>
                  )}
                  {selectedKanji.length > 0 && (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <span style={{ fontSize: 11.5, color: "var(--muted)" }}>· Kanji:</span>
                      {selectedKanji.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          className="vocab-mini-kanji jp"
                          title={`Mở chi tiết chữ ${ch}`}
                          onClick={() => onKanjiClick(ch)}
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <AudioButton
                text={selectedExample ? selectedExample.japanese : selected.reading || selected.word}
                size="sm"
                ariaLabel={selectedExample ? "Nghe câu ví dụ" : `Nghe phát âm ${selected.word}`}
              />
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                style={{ color: "var(--info)", fontWeight: 700 }}
                onClick={() => setDrawerOpen(true)}
              >
                Mở chi tiết ↗
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over Detail Drawer (keeps card grid visible behind it) */}
      {drawerOpen && selected && selectedIndex >= 0 && (
        <VocabDetailDrawer
          item={selected}
          index={selectedIndex}
          total={displayedItems.length}
          showFurigana={showFurigana}
          remembered={vocabRemembered.has(selected.id)}
          canFlashcard={drillItems.length > 0}
          canGame={gameSession.pairs.length >= 2}
          onToggleRemember={toggleVocabRemembered}
          onNavigate={navigateSelected}
          onKanjiClick={onKanjiClick}
          onOpenFlashcard={() => setDrillMode("flashcard")}
          onOpenGame={() => setDrillMode("game")}
          onClose={() => setDrawerOpen(false)}
        />
      )}

      {drillMode === "flashcard" && (
        <QuickDrillModal
          title={activeSourceLabel}
          badge={sourceId.startsWith("minna:") ? "Minna" : sourceId.startsWith("n3:") ? "N3" : level || "JLPT"}
          items={drillItems}
          mode="flashcard"
          onClose={() => setDrillMode(null)}
        />
      )}

      {drillMode === "game" && gameSession.pairs.length >= 2 && (
        <StudyGameModal session={gameSession} onClose={() => setDrillMode(null)} />
      )}
    </div>
  );
}
