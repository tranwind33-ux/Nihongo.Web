import { useEffect, useMemo, useState, type ReactNode } from "react";
import { QuickDrillModal, type QuickDrillItem } from "../../components/QuickDrillModal";
import { SearchInput } from "../../components/SearchInput";
import { StudyGameModal } from "../../components/StudyGameModal";
import { api } from "../../services";
import {
  buildConjugationGameSession,
  type ConjugatedForm,
  type ConjugationSample,
} from "../../services/conjugationEngine";
import type { GrammarPeerItem } from "../../services/grammarNoteUtils";
import { buildGrammarSession } from "../../services/studyGameBuilder";
import type {
  GrammarItem,
  GrammarPageResponse,
  NotebookGrammarEntry,
  NotebookGrammarPage,
} from "../../types";
import type { CustomGameSession } from "../game/gameHelpers";
import { ConjugationStudio, type ConjugationFocus } from "./components/ConjugationStudio";
import { GrammarDetailView } from "./components/GrammarDetailView";

const LEVELS = ["", "N5", "N4", "N3", "N2", "N1"];

export function GrammarPage({
  showFurigana,
  onKanjiClick,
  expandedActions,
}: {
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}) {
  const [source, setSource] = useState<"openjlpt" | "notebook" | "conjugation">("openjlpt");
  const [conjFocus, setConjFocus] = useState<ConjugationFocus | null>(null);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("N5");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<GrammarPageResponse | null>(null);
  const [selected, setSelected] = useState<GrammarItem | null>(null);

  const [nbLesson, setNbLesson] = useState("");
  const [nbData, setNbData] = useState<NotebookGrammarPage | null>(null);
  const [nbSelected, setNbSelected] = useState<NotebookGrammarEntry | null>(null);
  const [listCollapsed, setListCollapsed] = useState(false);

  const [drillMode, setDrillMode] = useState<"flashcard" | "game" | null>(null);
  const [conjDrillItems, setConjDrillItems] = useState<QuickDrillItem[] | null>(null);
  const [conjGameSession, setConjGameSession] = useState<CustomGameSession | null>(null);

  useEffect(() => {
    if (source !== "openjlpt") return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.grammar(query, level, page, 10, ctrl.signal).then((res) => {
        setData(res);
        setSelected((cur) => (cur && res.items.some((i) => i.id === cur.id) ? cur : res.items[0] ?? null));
      }).catch(() => {});
    }, 150);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [source, query, level, page]);

  useEffect(() => {
    if (source !== "notebook") return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.notebookGrammar(nbLesson, query, ctrl.signal).then((res) => {
        setNbData(res);
        setNbSelected((cur) => (cur && res.entries.some((i) => i.id === cur.id) ? cur : res.entries[0] ?? null));
      }).catch(() => {});
    }, 150);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [source, nbLesson, query]);

  const pageCount = data ? Math.max(1, Math.ceil(data.totalMatches / data.pageSize)) : 1;

  const drillItems = useMemo<QuickDrillItem[]>(() => {
    if (source === "openjlpt") {
      return (data?.items ?? []).map((g) => ({
        id: g.id,
        prompt: g.pattern,
        sub: g.formation || g.romaji,
        answer: g.meaningVi || g.meaningEn,
        speakText: g.examples[0]?.japanese || g.pattern,
        level: g.level,
        topic: "vocabulary",
      }));
    }
    return (nbData?.entries ?? []).slice(0, 16).map((e) => ({
      id: e.id,
      prompt: e.pattern,
      sub: e.lessonTitle,
      answer: e.meaning,
      speakText: e.examples[0]?.japanese || e.pattern,
      level: "N5",
      topic: "vocabulary",
    }));
  }, [source, data, nbData]);

  const gameSession = useMemo(() => {
    if (source === "openjlpt") {
      return buildGrammarSession(
        `Ngữ pháp ${level || "JLPT"} · Trang ${page}`,
        "文法",
        level || "N5",
        (data?.items ?? []).map((g) => ({
          id: g.id,
          pattern: g.pattern,
          reading: g.reading,
          romaji: g.romaji,
          formation: g.formation,
          meaning: g.meaningVi || g.meaningEn,
        }))
      );
    }
    const lessonObj = nbData?.lessons.find((l) => l.id === nbLesson);
    return buildGrammarSession(
      lessonObj ? `Ngữ pháp Minna · ${lessonObj.title}` : "Ngữ pháp Minna no Nihongo",
      "文法",
      "N5",
      (nbData?.entries ?? []).map((e) => ({
        id: e.id,
        pattern: e.pattern,
        formation: e.formation || e.lessonTitle,
        meaning: e.meaning,
      }))
    );
  }, [source, level, page, data, nbData, nbLesson]);

  const activeId = source === "openjlpt" ? selected?.id ?? "" : nbSelected?.id ?? "";
  const activePattern = source === "openjlpt" ? selected?.pattern : nbSelected?.pattern;
  const activeReading = source === "openjlpt" ? selected?.reading ?? "" : "";
  const activeRomaji = source === "openjlpt" ? selected?.romaji ?? "" : "";
  const activeBadge = source === "openjlpt" ? selected?.level ?? "" : nbSelected?.lessonTitle ?? "";
  const activeComplexity = source === "openjlpt" ? selected?.complexityTier : nbSelected?.complexityTier;
  const activeMeaning = source === "openjlpt" ? (selected?.meaningVi || selected?.meaningEn || "") : (nbSelected?.meaning || "");
  const activeMeaningEn = source === "openjlpt" && selected?.meaningVi ? selected.meaningEn : "";
  const activeFormation = source === "openjlpt" ? selected?.formation : nbSelected?.formation;
  const activeNotes = source === "openjlpt" ? selected?.notes : nbSelected?.notes;
  const activeExamples = source === "openjlpt" ? selected?.examples ?? [] : nbSelected?.examples ?? [];

  const peerItems = useMemo<GrammarPeerItem[]>(() => {
    if (source === "openjlpt") {
      return (data?.items ?? [])
        .filter((g) => g.id !== selected?.id)
        .map((g) => ({ id: g.id, pattern: g.pattern, meaning: g.meaningVi || g.meaningEn }));
    }
    return (nbData?.entries ?? [])
      .filter((e) => e.id !== nbSelected?.id)
      .map((e) => ({ id: e.id, pattern: e.pattern, meaning: e.meaning }));
  }, [source, data, nbData, selected?.id, nbSelected?.id]);

  function openConjFlashcard(sample: ConjugationSample, forms: ConjugatedForm[]) {
    setConjDrillItems(
      forms
        .filter((f) => f.key !== "dict" && f.key !== "present")
        .map((f) => ({
          id: `conj:${sample.id}:${f.key}`,
          prompt: `${sample.word} → ${f.name}`,
          sub: `${f.jpName} · ${f.ruleShort}`,
          answer: `${f.full} (${f.reading}) — ${f.meaningVi}`,
          speakText: f.reading,
          level: f.level,
          topic: "vocabulary",
        }))
    );
  }

  function openConjGame(sample: ConjugationSample, forms: ConjugatedForm[]) {
    setConjGameSession(buildConjugationGameSession(sample, forms));
  }

  function jumpToConjugation(hint: { tab: ConjugationFocus["tab"]; formKey?: string }) {
    setQuery("");
    setConjFocus({ tab: hint.tab, formKey: hint.formKey });
    setSource("conjugation");
  }

  return (
    <div>
      {/* Single-row top toolbar */}
      <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        {source !== "conjugation" && (
          <button
            type="button"
            className={`icon-btn ${listCollapsed ? "" : "active"}`}
            title={listCollapsed ? "Hiện danh sách mẫu ngữ pháp" : "Ẩn danh sách mẫu ngữ pháp"}
            aria-label={listCollapsed ? "Hiện danh sách" : "Ẩn danh sách"}
            onClick={() => setListCollapsed((v) => !v)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
              {listCollapsed ? <polyline points="13 9 16 12 13 15" /> : <polyline points="15 9 12 12 15 15" />}
            </svg>
          </button>
        )}

        <h1 className="page-title" style={{ fontSize: 22, marginRight: 2 }}>Ngữ pháp</h1>

        <div className="chip-row">
          <button className={`chip ${source === "openjlpt" ? "active" : ""}`} onClick={() => setSource("openjlpt")}>OpenJLPT</button>
          <button className={`chip ${source === "notebook" ? "active" : ""}`} onClick={() => setSource("notebook")}>Minna</button>
          <button
            className={`chip ${source === "conjugation" ? "active" : ""}`}
            onClick={() => { setConjFocus(null); setSource("conjugation"); }}
          >
            Chia thể (Sơ đồ)
          </button>
        </div>

        <SearchInput
          style={{ maxWidth: 220 }}
          placeholder={source === "conjugation" ? "Tìm tên thể, quy tắc…" : "Tìm mẫu, cấu trúc, nghĩa Việt…"}
          value={query}
          onChange={(v) => { setQuery(v); setPage(1); }}
        />

        {source === "openjlpt" ? (
          <div className="chip-row">
            {LEVELS.map((lv) => (
              <button key={lv || "all"} className={`chip ${level === lv ? "active" : ""}`} onClick={() => { setLevel(lv); setPage(1); }}>
                {lv || "Tất cả"}
              </button>
            ))}
          </div>
        ) : source === "notebook" ? (
          <select
            className="search-input"
            style={{ width: "auto", maxWidth: 220, minHeight: 36 }}
            value={nbLesson}
            onChange={(e) => setNbLesson(e.target.value)}
            aria-label="Chọn bài Minna"
          >
            <option value="">Tất cả bài ({nbData?.lessons.length ?? 0})</option>
            {nbData?.lessons.map((l) => (
              <option key={l.id} value={l.id}>{l.title} ({l.count})</option>
            ))}
          </select>
        ) : null}

        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      {source === "conjugation" ? (
        <ConjugationStudio
          query={query}
          showFurigana={showFurigana}
          focus={conjFocus}
          onKanjiClick={onKanjiClick}
          onStartFlashcard={openConjFlashcard}
          onStartGame={openConjGame}
        />
      ) : (
        <div className={`split-workspace ${listCollapsed ? "list-collapsed" : ""}`}>
          {!listCollapsed && (
            <div className="card kanji-list-pane" style={{ padding: 10 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                Danh sách ({source === "openjlpt" ? data?.totalMatches ?? 0 : nbData?.entries.length ?? 0})
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {source === "openjlpt"
                  ? data?.items.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setSelected(item)}
                        className={`list-item-btn ${selected?.id === item.id ? "active" : ""}`}
                        style={{ flexDirection: "column", alignItems: "stretch", gap: 2 }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span className="jp" style={{ fontSize: 15.5, fontWeight: 700 }}>{item.pattern}</span>
                          <span className="badge badge-info" style={{ fontSize: 10, padding: "1px 7px" }}>{item.level}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--secondary)" }}>{item.meaningVi || item.meaningEn}</div>
                      </button>
                    ))
                  : nbData?.entries.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setNbSelected(item)}
                        className={`list-item-btn ${nbSelected?.id === item.id ? "active" : ""}`}
                        style={{ flexDirection: "column", alignItems: "stretch", gap: 2 }}
                      >
                        <span style={{ fontSize: 10.5, color: "var(--muted)" }}>{item.lessonTitle}</span>
                        <span className="jp" style={{ fontSize: 15.5, fontWeight: 700 }}>{item.pattern}</span>
                        <span style={{ fontSize: 12.5, color: "var(--secondary)" }}>{item.meaning}</span>
                      </button>
                    ))}

                {query.trim() && ((source === "openjlpt" && (data?.items.length ?? 0) === 0) || (source === "notebook" && (nbData?.entries.length ?? 0) === 0)) && (
                  <div style={{ padding: "12px 6px", textAlign: "center" }}>
                    <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>
                      Không tìm thấy mẫu khớp “{query}”{source === "openjlpt" && level ? ` ở ${level}` : ""}.
                    </div>
                    {source === "openjlpt" && level && (
                      <button type="button" className="btn-link" onClick={() => { setLevel(""); setPage(1); }}>
                        Tìm tất cả cấp độ →
                      </button>
                    )}
                    {source === "notebook" && nbLesson && (
                      <button type="button" className="btn-link" onClick={() => setNbLesson("")}>
                        Tìm trong tất cả bài Minna →
                      </button>
                    )}
                  </div>
                )}
              </div>

              {source === "openjlpt" && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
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

          {/* MẪU 3: STUDIO 3 TẦNG (SƠ ĐỒ 2 VẾ CÂU + VÍ DỤ 2 CỘT RỘNG + KIỂM TRA NHANH 1 CÂU) */}
          {activePattern ? (
            <GrammarDetailView
              itemKey={`${source}:${activeId}`}
              pattern={activePattern}
              reading={activeReading}
              romaji={activeRomaji}
              badge={activeBadge}
              complexityTier={activeComplexity}
              meaning={activeMeaning}
              meaningEn={activeMeaningEn}
              formation={activeFormation}
              notes={activeNotes}
              examples={activeExamples}
              peers={peerItems}
              showFurigana={showFurigana}
              canFlashcard={drillItems.length > 0}
              canGame={gameSession.pairs.length >= 2}
              onKanjiClick={onKanjiClick}
              onOpenFlashcard={() => setDrillMode("flashcard")}
              onOpenGame={() => setDrillMode("game")}
              onJumpToConjugation={jumpToConjugation}
            />
          ) : (
            <div className="card" style={{ padding: "18px 20px" }}>
              <p className="page-sub">Chọn một mẫu ngữ pháp để xem chi tiết.</p>
            </div>
          )}
        </div>
      )}

      {drillMode === "flashcard" && (
        <QuickDrillModal
          title={source === "openjlpt" ? `Ngữ pháp ${level || "tất cả"}` : "Ngữ pháp Minna"}
          badge="文法"
          items={drillItems}
          onClose={() => setDrillMode(null)}
        />
      )}

      {drillMode === "game" && gameSession.pairs.length >= 2 && (
        <StudyGameModal session={gameSession} onClose={() => setDrillMode(null)} />
      )}

      {conjDrillItems && (
        <QuickDrillModal
          title="Flashcard chia thể tiếng Nhật"
          badge="活用"
          items={conjDrillItems}
          onClose={() => setConjDrillItems(null)}
        />
      )}

      {conjGameSession && (
        <StudyGameModal session={conjGameSession} onClose={() => setConjGameSession(null)} />
      )}
    </div>
  );
}
