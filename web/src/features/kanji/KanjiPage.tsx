import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AudioButton } from "../../components/AudioButton";
import { FuriganaWord } from "../../components/FuriganaWord";
import { KanjiDocModal } from "../../components/KanjiDocModal";
import { useKanjiHover } from "../../components/KanjiHoverCard";
import { KanjiDrawCanvas } from "../../components/KanjiDrawCanvas";
import { KanjiQuickDrillModal } from "../../components/KanjiQuickDrillModal";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { RubySentence } from "../../components/RubySentence";
import { SearchInput } from "../../components/SearchInput";
import { StudyGameModal } from "../../components/StudyGameModal";
import { MobileTopBarRight } from "../../contexts/MobileTopBarContext";
import { api } from "../../services";
import { matchesQuery } from "../../services/searchUtils";
import { buildKanjiSession } from "../../services/studyGameBuilder";
import type {
  ClassroomSource,
  KanjiDetail,
  KanjiDocuments,
  KanjiPageResponse,
  KanjiSummary,
} from "../../types";

const LEVELS = ["", "N5", "N4", "N3", "N2", "N1"];

/** Builds a concise, memorable Vietnamese mnemonic connecting the Kanji's radicals to its meaning. */
function buildKanjiMnemonic(detail: KanjiDetail): string {
  const meaning = (detail.meaningVi || detail.meaningsEn[0] || "").trim();
  const hv = detail.hanViet.split(",")[0]?.trim() || "";
  const parts = detail.components
    .filter((c) => c.element && c.element !== detail.character)
    .slice(0, 4)
    .map((c) => {
      const shortMeaning =
        c.meaning && !c.meaning.toLowerCase().includes("thành phần cấu tạo")
          ? c.meaning.split(/[;,]/)[0].trim()
          : "";
      return shortMeaning ? `${c.name} (${c.element}: ${shortMeaning})` : `${c.name} (${c.element})`;
    });

  if (parts.length >= 2) {
    return `Ghép ${parts.join(" + ")} → gợi nhớ chữ ${detail.character} (${hv}${meaning ? `: ${meaning}` : ""}).`;
  }
  if (parts.length === 1) {
    return `Chữ ${detail.character} (${hv}) lấy cốt từ ${parts[0]} → liên tưởng ngay nghĩa "${meaning || hv}".`;
  }
  return `Chữ tượng hình gốc ${detail.character} (${hv}) gồm ${detail.strokes} nét → ghi nhớ trực tiếp nghĩa "${meaning || hv}".`;
}

export function KanjiPage({
  showFurigana,
  onKanjiClick,
  initialChar,
  expandedActions,
}: {
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
  initialChar?: string;
  expandedActions?: ReactNode;
}) {
  const { enterKanji, leaveKanji } = useKanjiHover();
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("N5");
  const [page, setPage] = useState(1);
  const [sourceId, setSourceId] = useState("openjlpt");
  const [sources, setSources] = useState<ClassroomSource[]>([]);
  const [classroomKanji, setClassroomKanji] = useState<KanjiSummary[]>([]);
  const [list, setList] = useState<KanjiPageResponse | null>(null);
  const [selectedChar, setSelectedChar] = useState<string>(initialChar || "");
  const [detail, setDetail] = useState<KanjiDetail | null>(null);
  const [hoverComp, setHoverComp] = useState<string | null>(null);
  const [pinnedComp, setPinnedComp] = useState<string | null>(null);
  const [visibleStrokes, setVisibleStrokes] = useState<number | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [drillMode, setDrillMode] = useState<"flashcard" | "game" | null>(null);
  const [docs, setDocs] = useState<KanjiDocuments | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const pendingPagePickRef = useRef<"first" | "last" | null>(null);

  useEffect(() => {
    if (initialChar) setSelectedChar(initialChar);
  }, [initialChar]);

  useEffect(() => {
    api.classroomSources().then(setSources).catch(() => {});
  }, []);

  useEffect(() => {
    if (sourceId === "openjlpt") {
      const ctrl = new AbortController();
      const timer = setTimeout(() => {
        api.kanji(query, level, page, 24, ctrl.signal).then((res) => {
          setList(res);
          const pickMode = pendingPagePickRef.current;
          pendingPagePickRef.current = null;
          setSelectedChar((cur) => {
            if (pickMode === "last" && res.items.length > 0) return res.items[res.items.length - 1].character;
            if (pickMode === "first" && res.items.length > 0) return res.items[0].character;
            if (cur && (cur === initialChar || res.items.some((i) => i.character === cur))) return cur;
            return res.items[0]?.character ?? "";
          });
        }).catch(() => {});
      }, 150);
      return () => { clearTimeout(timer); ctrl.abort(); };
    }
  }, [sourceId, query, level, page]);

  useEffect(() => {
    if (sourceId === "openjlpt") return;
    api.classroomItems(sourceId).then((res) => {
      setClassroomKanji(res.kanji);
      setPage(1);
      if (res.kanji.length > 0) setSelectedChar(res.kanji[0].character);
    }).catch(() => setClassroomKanji([]));
  }, [sourceId]);

  const filteredClassroom = useMemo(() => {
    if (sourceId === "openjlpt") return [];
    return classroomKanji.filter((k) => matchesQuery(query, k.character, k.hanViet, k.meaningVi));
  }, [sourceId, classroomKanji, query]);

  const displayedItems = sourceId === "openjlpt"
    ? list?.items ?? []
    : filteredClassroom.slice((page - 1) * 24, page * 24);
  const totalMatches = sourceId === "openjlpt" ? list?.totalMatches ?? 0 : filteredClassroom.length;
  const rememberedCount = sourceId === "openjlpt"
    ? list?.rememberedCount ?? 0
    : filteredClassroom.filter((k) => k.remembered).length;
  const pageCount = Math.max(1, Math.ceil(totalMatches / 24));

  useEffect(() => {
    if (!selectedChar) return;
    setVisibleStrokes(null);
    setHoverComp(null);
    setPinnedComp(null);
    setDocOpen(false);
    api.kanjiDetail(selectedChar).then(setDetail).catch(() => {});
    api.kanjiDocuments(selectedChar).then(setDocs).catch(() => setDocs(null));
  }, [selectedChar]);

  useEffect(() => {
    if (visibleStrokes === null || !detail) return;
    if (visibleStrokes >= detail.strokePaths.length) {
      const done = setTimeout(() => setVisibleStrokes(null), 900);
      return () => clearTimeout(done);
    }
    const next = setTimeout(() => setVisibleStrokes((n) => (n ?? 0) + 1), 420);
    return () => clearTimeout(next);
  }, [visibleStrokes, detail]);

  const activeCompId = hoverComp ?? pinnedComp;
  const activeStrokeSet = useMemo(() => {
    if (!activeCompId || !detail) return null;
    const comp = detail.components.find((c) => c.id === activeCompId);
    if (!comp || !comp.strokeNumbers || comp.strokeNumbers.length === 0) return null;
    return new Set(comp.strokeNumbers);
  }, [activeCompId, detail]);

  const mnemonic = useMemo(() => (detail ? buildKanjiMnemonic(detail) : ""), [detail]);
  const gameSession = useMemo(
    () => (detail ? buildKanjiSession(detail, displayedItems) : null),
    [detail, displayedItems]
  );

  const selectedIndex = useMemo(
    () => displayedItems.findIndex((i) => i.character === selectedChar),
    [displayedItems, selectedChar]
  );

  const canGoPrevKanji = selectedIndex > 0 || page > 1;
  const canGoNextKanji = (selectedIndex >= 0 && selectedIndex < displayedItems.length - 1) || page < pageCount;

  function stepKanji(delta: -1 | 1) {
    if (displayedItems.length === 0) return;
    const nextIdx = selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < displayedItems.length) {
      setSelectedChar(displayedItems[nextIdx].character);
      return;
    }
    if (delta === -1 && page > 1) {
      if (sourceId === "openjlpt") {
        pendingPagePickRef.current = "last";
        setPage((p) => p - 1);
      } else {
        const prevPage = page - 1;
        setPage(prevPage);
        const prevSlice = filteredClassroom.slice((prevPage - 1) * 24, prevPage * 24);
        if (prevSlice.length > 0) setSelectedChar(prevSlice[prevSlice.length - 1].character);
      }
    } else if (delta === 1 && page < pageCount) {
      if (sourceId === "openjlpt") {
        pendingPagePickRef.current = "first";
        setPage((p) => p + 1);
      } else {
        const nextPage = page + 1;
        setPage(nextPage);
        const nextSlice = filteredClassroom.slice((nextPage - 1) * 24, nextPage * 24);
        if (nextSlice.length > 0) setSelectedChar(nextSlice[0].character);
      }
    }
  }

  useEffect(() => {
    if (!mobileListOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileListOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileListOpen]);

  const activeSourceTitle = useMemo(() => {
    if (sourceId === "openjlpt") return `Kanji · ${level || "Tất cả"}`;
    const found = sources.find((s) => s.id === sourceId);
    return found ? found.title : "Kanji lớp học";
  }, [sourceId, level, sources]);

  async function toggleRemember() {
    if (!detail) return;
    const res = await api.toggleKanji(detail.character);
    setDetail({ ...detail, remembered: res.remembered });
    setList((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((i) => (i.character === detail.character ? { ...i, remembered: res.remembered } : i)),
            rememberedCount: prev.rememberedCount + (res.remembered ? 1 : -1),
          }
        : prev
    );
    setClassroomKanji((prev) =>
      prev.map((i) => (i.character === detail.character ? { ...i, remembered: res.remembered } : i))
    );
  }

  return (
    <div className="kanji-page-root">
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER (Left slot) */}
      <MobileContextPicker
        icon="kanji"
        label={activeSourceTitle}
        sheetTitle="Chọn nguồn & cấp độ Kanji"
        open={mobilePickerOpen}
        onOpenChange={(v) => {
          setMobilePickerOpen(v);
          if (v) setMobileListOpen(false);
        }}
      >
        {(close) => (
          <div className="mobile-picker-body">
            <SearchInput
              placeholder="Tìm Kanji, Hán Việt, âm, nghĩa…"
              value={query}
              onChange={(v) => { setQuery(v); setPage(1); }}
            />

            {sourceId === "openjlpt" && (
              <div className="mobile-picker-section">
                <div className="mobile-picker-label">Cấp độ JLPT ({rememberedCount}/{totalMatches} đã nhớ)</div>
                <div className="mobile-picker-chips">
                  {LEVELS.map((lv) => (
                    <button
                      key={lv || "all"}
                      type="button"
                      className={`mobile-picker-chip ${level === lv ? "active" : ""}`}
                      onClick={() => {
                        setLevel(lv);
                        setPage(1);
                        close();
                      }}
                    >
                      {lv || "Tất cả"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {sources.length > 0 && (
              <div className="mobile-picker-section">
                <div className="mobile-picker-label">Nguồn học Kanji</div>
                <div className="mobile-picker-list">
                  <button
                    type="button"
                    className={`mobile-picker-option ${sourceId === "openjlpt" ? "active" : ""}`}
                    onClick={() => { setSourceId("openjlpt"); setPage(1); close(); }}
                  >
                    <div>
                      <strong>OpenJLPT (N5 – N1)</strong>
                      <small>Kho chuẩn 2.136 chữ Kanji có nét viết</small>
                    </div>
                    {sourceId === "openjlpt" && <span>✓</span>}
                  </button>
                  {sources.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`mobile-picker-option ${sourceId === s.id ? "active" : ""}`}
                      onClick={() => { setSourceId(s.id); setPage(1); close(); }}
                    >
                      <div>
                        <strong>{s.title}</strong>
                        <small>{s.kanjiCount} chữ Kanji</small>
                      </div>
                      {sourceId === s.id && <span>✓</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </MobileContextPicker>

      {/* MOBILE TOPBAR RIGHT: Kanji List Grid icon right next to Furigana icon */}
      <MobileTopBarRight>
        <button
          type="button"
          className={`mobile-ghost-btn ${mobileListOpen ? "active" : ""}`}
          aria-label="Mở danh sách các chữ Kanji"
          aria-expanded={mobileListOpen}
          title="Danh sách Kanji"
          onClick={() => {
            setMobilePickerOpen(false);
            setMobileListOpen((v) => !v);
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </button>
      </MobileTopBarRight>

      {/* MOBILE AUTO-HIDING KANJI GRID SHEET (opens from TopBar icon next to Furigana) */}
      {mobileListOpen &&
        createPortal(
          <div
            className="mobile-picker-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Danh sách chữ Kanji"
            onClick={() => setMobileListOpen(false)}
          >
            <div className="mobile-picker-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="mobile-picker-head">
                <span className="mobile-picker-title">
                  Danh sách Kanji · {rememberedCount}/{totalMatches}
                </span>
                <span className="mobile-picker-hint">Chọn chữ tự ẩn ✓</span>
              </div>

              <div className="mobile-kanji-sheet-grid">
                {displayedItems.map((item) => (
                  <button
                    key={item.character}
                    type="button"
                    className={`kanji-tile ${selectedChar === item.character ? "active" : ""}`}
                    onClick={() => {
                      setSelectedChar(item.character);
                      setMobileListOpen(false);
                    }}
                  >
                    {item.remembered && <span className="dot" />}
                    <span className="jp" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.1 }}>{item.character}</span>
                    <span style={{ fontSize: 9.5, color: "var(--accent-text)", fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.hanViet.split(",")[0]}
                    </span>
                  </button>
                ))}
              </div>

              {displayedItems.length === 0 && (
                <div style={{ padding: "14px 6px", textAlign: "center", fontSize: 13, color: "var(--muted)" }}>
                  Không tìm thấy chữ Kanji phù hợp.
                </div>
              )}

              {pageCount > 1 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                  <button type="button" className="btn btn-secondary btn-compact" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    ← Trang trước
                  </button>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>
                    Trang {page} / {pageCount}
                  </span>
                  <button type="button" className="btn btn-secondary btn-compact" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                    Trang sau →
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* DESKTOP Top toolbar: Collapse list icon + Search + Source + JLPT Levels + Expanded inline actions */}
      <div className="desktop-only" style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          className={`icon-btn ${listCollapsed ? "" : "active"}`}
          title={listCollapsed ? "Hiện danh sách Kanji" : "Ẩn danh sách Kanji"}
          aria-label={listCollapsed ? "Hiện danh sách Kanji" : "Ẩn danh sách Kanji"}
          onClick={() => setListCollapsed((v) => !v)}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
            {listCollapsed ? <polyline points="13 9 16 12 13 15" /> : <polyline points="15 9 12 12 15 15" />}
          </svg>
        </button>

        <h1 className="page-title" style={{ fontSize: 22, marginRight: 2 }}>Kanji</h1>
        <span className="badge badge-info">{rememberedCount}/{totalMatches}</span>

        <SearchInput
          style={{ maxWidth: 220 }}
          placeholder="Tìm chữ, Hán Việt, âm, nghĩa…"
          value={query}
          onChange={(v) => { setQuery(v); setPage(1); }}
        />

        {sources.length > 0 && (
          <select
            className="search-input"
            style={{ width: "auto", maxWidth: 195, minHeight: 36 }}
            value={sourceId}
            onChange={(e) => { setSourceId(e.target.value); setPage(1); }}
            aria-label="Nguồn Kanji"
          >
            <option value="openjlpt">OpenJLPT</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.kanjiCount})
              </option>
            ))}
          </select>
        )}

        {sourceId === "openjlpt" && (
          <div className="chip-row">
            {LEVELS.map((lv) => (
              <button key={lv || "all"} className={`chip ${level === lv ? "active" : ""}`} onClick={() => { setLevel(lv); setPage(1); }}>
                {lv || "Tất cả"}
              </button>
            ))}
          </div>
        )}

        {/* When expanded, Furigana / Ambient / Settings / Restore sit right here on the same line */}
        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      <div className={`kanji-workspace ${listCollapsed ? "list-collapsed" : ""}`}>
        {/* Collapsible Left List Pane (Desktop only — mobile opens list from TopBar icon next to Furigana!) */}
        {!listCollapsed && (
          <div className="card kanji-list-pane kanji-rail-pane desktop-only" style={{ padding: 10 }}>
            <div className="eyebrow desktop-only" style={{ marginBottom: 8 }}>Danh sách</div>
            <div className="kanji-grid">
              {displayedItems.map((item) => (
                <button
                  key={item.character}
                  className={`kanji-tile ${selectedChar === item.character ? "active" : ""}`}
                  onMouseEnter={(e) => enterKanji(item.character, e.currentTarget.getBoundingClientRect())}
                  onMouseLeave={leaveKanji}
                  onClick={() => { leaveKanji(); setSelectedChar(item.character); }}
                >
                  {item.remembered && <span className="dot" />}
                  <span className="jp" style={{ fontSize: 22, fontWeight: 700 }}>{item.character}</span>
                  <span style={{ fontSize: 10, color: "var(--accent-text)", fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.hanViet.split(",")[0]}
                  </span>
                </button>
              ))}
            </div>
            {displayedItems.length === 0 && query.trim() && (
              <div style={{ padding: "12px 6px", textAlign: "center" }}>
                <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>
                  Không thấy chữ khớp “{query}”{level && sourceId === "openjlpt" ? ` ở ${level}` : ""}.
                </div>
                {sourceId === "openjlpt" && level && (
                  <button type="button" className="btn-link" onClick={() => { setLevel(""); setPage(1); }}>
                    Tìm trong tất cả cấp độ →
                  </button>
                )}
              </div>
            )}
            {pageCount > 1 && (
              <div className="kanji-rail-pager" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                <button className="icon-btn icon-btn--sm" disabled={page <= 1} aria-label="Trang trước" onClick={() => setPage((p) => p - 1)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                </button>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>{page}/{pageCount}</span>
                <button className="icon-btn icon-btn--sm" disabled={page >= pageCount} aria-label="Trang sau" onClick={() => setPage((p) => p + 1)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Unified Workspace */}
        <div className="card" style={{ padding: "16px 18px" }}>
          {detail ? (
            <>
              <div className="kanji-hero-strip">
                {/* Merged Stroke Viewer / Interactive Drawing Pad */}
                <div className="kanji-stroke-box">
                  {drawMode ? (
                    <KanjiDrawCanvas character={detail.character} strokes={detail.strokePaths} size={172} />
                  ) : (
                    <div className="kanji-svg-frame">
                      {detail.strokePaths.length > 0 ? (
                        <svg viewBox="0 0 109 109" style={{ width: 126, height: 126 }}>
                          {detail.strokePaths.map((s, idx) => {
                            const shown = visibleStrokes === null || idx < visibleStrokes;
                            const isHighlighted = activeStrokeSet?.has(s.order) ?? false;
                            const isDimmed = activeStrokeSet !== null && !isHighlighted;
                            return (
                              <path
                                key={s.order}
                                d={s.path}
                                fill="none"
                                className={isHighlighted ? "kanji-stroke-lit" : undefined}
                                stroke={isHighlighted ? "var(--accent)" : shown ? "var(--text)" : "var(--line)"}
                                strokeOpacity={isDimmed ? 0.22 : 1}
                                strokeWidth={isHighlighted ? 6.0 : 4.2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            );
                          })}
                        </svg>
                      ) : (
                        <div className="jp" style={{ fontSize: 72, fontWeight: 700 }}>{detail.character}</div>
                      )}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 8 }}>
                    {!drawMode && (
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        disabled={detail.strokePaths.length === 0}
                        title={visibleStrokes !== null ? `Đang phát nét ${visibleStrokes}/${detail.strokePaths.length}` : "Phát thứ tự nét"}
                        aria-label="Phát thứ tự nét"
                        onClick={() => setVisibleStrokes(1)}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="6 4 20 12 6 20 6 4" />
                        </svg>
                      </button>
                    )}
                    <button
                      type="button"
                      className={`icon-btn icon-btn--sm ${drawMode ? "active" : ""}`}
                      title={drawMode ? "Quay lại xem thứ tự nét" : "Tập viết chữ Kanji"}
                      aria-label={drawMode ? "Xem thứ tự nét" : "Tập viết Kanji"}
                      onClick={() => setDrawMode((d) => !d)}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Area: Head (Title + Meaning + Pictographic Action Buttons) */}
                <div className="kanji-hero-head">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                        <span className="jp desktop-only" style={{ fontSize: 42, fontWeight: 700, lineHeight: 1 }}>{detail.character}</span>
                        <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent-text)" }}>{detail.hanViet}</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {detail.level} · {detail.strokes} nét
                          <span className="desktop-only">{detail.radical ? ` · Bộ ${detail.radical}` : ""}</span>
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginTop: 3 }}>
                        <span style={{ fontSize: 16.5, fontWeight: 700 }}>{detail.meaningVi || detail.meaningsEn.join("; ")}</span>
                        {detail.meaningVi && (
                          <span className="desktop-only" style={{ fontSize: 12, color: "var(--muted)" }}>{detail.meaningsEn.join("; ")}</span>
                        )}
                      </div>
                    </div>

                    {/* Pictographic Action Cluster: Reading Doc + Flashcard + Game + Remember */}
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }} role="toolbar" aria-label="Luyện tập chữ này">
                      {docs && docs.sources.length > 0 && (
                        <button
                          type="button"
                          className="icon-btn active"
                          title={`Mở tài liệu đọc có chữ ${detail.character} (${docs.sources.length} nguồn)`}
                          aria-label={`Mở tài liệu đọc chữ ${detail.character}`}
                          onClick={() => setDocOpen(true)}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                          </svg>
                        </button>
                      )}

                      <button
                        type="button"
                        className="icon-btn icon-btn--primary"
                        title={`Luyện Flashcard riêng chữ ${detail.character}`}
                        aria-label={`Luyện Flashcard chữ ${detail.character}`}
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
                        title={`Mở trò chơi Dojo luyện chữ ${detail.character} & từ ghép`}
                        aria-label={`Chơi trò chơi chữ ${detail.character}`}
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
                        className={`icon-btn ${detail.remembered ? "is-remembered" : ""}`}
                        title={detail.remembered ? "Đã nhớ chữ này (bấm để bỏ đánh dấu)" : "Đánh dấu đã nhớ chữ này"}
                        aria-label={detail.remembered ? "Bỏ đánh dấu đã nhớ" : "Đánh dấu đã nhớ"}
                        aria-pressed={detail.remembered}
                        onClick={toggleRemember}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill={detail.remembered ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Area: Meta (On / Kun + Clickable Mini Radicals) */}
                <div className="kanji-hero-meta">
                  <div className="kanji-meta-strip">
                    <span>
                      <span className="eyebrow" style={{ marginRight: 6 }}>ON</span>
                      <span className="jp" style={{ fontSize: 13, fontWeight: 600 }}>{detail.onyomi.join(" · ") || "—"}</span>
                    </span>
                    <span>
                      <span className="eyebrow" style={{ marginRight: 6 }}>KUN</span>
                      <span className="jp" style={{ fontSize: 13, fontWeight: 600 }}>{detail.kunyomi.join(" · ") || "—"}</span>
                    </span>
                  </div>

                  {detail.components.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                      {detail.components.map((c) => {
                        const isPinned = pinnedComp === c.id;
                        const isActive = activeCompId === c.id;
                        return (
                          <button
                            key={c.id + c.element}
                            type="button"
                            className={`comp-pill ${isActive ? "active" : ""} ${isPinned ? "pinned" : ""}`}
                            onMouseEnter={() => setHoverComp(c.id)}
                            onMouseLeave={() => setHoverComp(null)}
                            onClick={() => setPinnedComp((prev) => (prev === c.id ? null : c.id))}
                            title={`${c.name} — ${c.meaning} (Rê để soi nét, bấm để khóa sáng)`}
                            aria-pressed={isPinned}
                          >
                            <strong className="jp" style={{ fontSize: 15 }}>{c.element}</strong>
                            <span>{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Area: Mnemonic Sentence from Components */}
                <div className="mnemonic-strip kanji-hero-mnemonic">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 2 }}>
                    <path d="M9 18h6" />
                    <path d="M10 22h4" />
                    <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
                  </svg>
                  <span>{mnemonic}</span>
                </div>
              </div>

              {/* Zero-Scroll Multi-Column Compounds Grid */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 8 }}>
                <span className="eyebrow">Từ ghép ({detail.compounds.length})</span>
                <span className="desktop-only" style={{ fontSize: 11, color: "var(--muted)" }}>Rê chuột 1.25s xem nhanh · Bấm để mở thẻ</span>
              </div>

              <div className={`kanji-compounds-grid ${listCollapsed ? "wide" : ""}`}>
                {detail.compounds.map((c) => (
                  <div key={c.id} className="compound-tile">
                    <div className="compound-left">
                      <div className="compound-word-ruby">
                        <FuriganaWord
                          word={c.word}
                          reading={c.reading}
                          showFurigana={showFurigana}
                          onKanjiClick={onKanjiClick}
                        />
                      </div>
                      <span className="compound-hv">{c.hanViet || "—"}</span>
                    </div>
                    <div className="compound-divider" aria-hidden="true" />
                    <div className="compound-right">
                      <div className="compound-meaning">{c.meaningVi}</div>
                      {c.exampleJa && (
                        <RubySentence
                          text={c.exampleJa}
                          ruby={c.exampleRuby}
                          showFurigana={showFurigana}
                          highlightWord={c.word}
                          onKanjiClick={onKanjiClick}
                          className="compound-example"
                        />
                      )}
                    </div>
                    <AudioButton text={c.reading || c.word} ariaLabel={`Nghe từ ghép ${c.word}`} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="page-sub">Chọn một chữ Kanji để xem nét vẽ và từ ghép.</p>
          )}
        </div>
      </div>

      {detail && drillMode === "flashcard" && (
        <KanjiQuickDrillModal
          detail={detail}
          showFurigana={showFurigana}
          mode="flashcard"
          onClose={() => setDrillMode(null)}
        />
      )}

      {gameSession && drillMode === "game" && (
        <StudyGameModal session={gameSession} onClose={() => setDrillMode(null)} />
      )}

      {docOpen && docs && docs.sources.length > 0 && (
        <KanjiDocModal docs={docs} onClose={() => setDocOpen(false)} />
      )}

      {/* MOBILE THUMB-FRIENDLY PREV / NEXT KANJI ARROWS ABOVE FLOATING DOCK */}
      {displayedItems.length > 1 && (
        <div className="kanji-mobile-arrows" aria-label="Chuyển chữ Kanji nhanh">
          <button
            type="button"
            className="kanji-mobile-arrow-btn"
            disabled={!canGoPrevKanji}
            aria-label="Chữ Kanji trước"
            title="Chữ Kanji trước"
            onClick={() => stepKanji(-1)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <button
            type="button"
            className="kanji-mobile-arrow-btn"
            disabled={!canGoNextKanji}
            aria-label="Chữ Kanji tiếp theo"
            title="Chữ Kanji tiếp theo"
            onClick={() => stepKanji(1)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
