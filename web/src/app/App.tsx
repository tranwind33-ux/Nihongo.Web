import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { AtmosphereLayer } from "../components/AtmosphereLayer";
import { FuriganaIcon } from "../components/FuriganaIcon";
import { KanjiHoverProvider } from "../components/KanjiHoverCard";
import { KanjiModal } from "../components/KanjiModal";
import { SettingsModal } from "../components/SettingsModal";
import { AppProvider, useApp } from "../contexts/AppContext";
import { MobileBottomNav, MobileDrawer, MobileTopBar } from "../layout/MobileNav";
import { Sidebar } from "../layout/Sidebar";
import { api } from "../services";
import type { ProgressResponse } from "../types";
import { type PageKey } from "./navigation";
import { buildHashUrl, parseHashRoute } from "./router";

// Route-level code-splitting so initial bundle stays lean and snappy
const OverviewPage = lazy(() => import("../features/overview/OverviewPage").then((m) => ({ default: m.OverviewPage })));
const AlphabetPage = lazy(() => import("../features/alphabet/AlphabetPage").then((m) => ({ default: m.AlphabetPage })));
const VocabularyPage = lazy(() => import("../features/vocabulary/VocabularyPage").then((m) => ({ default: m.VocabularyPage })));
const KanjiPage = lazy(() => import("../features/kanji/KanjiPage").then((m) => ({ default: m.KanjiPage })));
const GrammarPage = lazy(() => import("../features/grammar/GrammarPage").then((m) => ({ default: m.GrammarPage })));
const LessonsPage = lazy(() => import("../features/lessons/LessonsPage").then((m) => ({ default: m.LessonsPage })));
const SentencesPage = lazy(() => import("../features/sentences/SentencesPage").then((m) => ({ default: m.SentencesPage })));
const ReviewPage = lazy(() => import("../features/review/ReviewPage").then((m) => ({ default: m.ReviewPage })));
const GamePage = lazy(() => import("../features/game/GamePage").then((m) => ({ default: m.GamePage })));
const ProgressPage = lazy(() => import("../features/progress/ProgressPage").then((m) => ({ default: m.ProgressPage })));

function getInitialRoute() {
  const saved = (localStorage.getItem("nihongo.page") as PageKey) || "overview";
  return parseHashRoute(window.location.hash, saved);
}

function AppShell() {
  const { settings, patchSettings, rehydrateFromServer } = useApp();
  const [route, setRoute] = useState(getInitialRoute);
  const [expanded, setExpanded] = useState(() => localStorage.getItem("nihongo.expanded") === "1");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [modalKanji, setModalKanji] = useState<string | null>(null);
  const [gameSeed, setGameSeed] = useState<{
    key: number;
    topic: "vocabulary" | "kanji" | "kana";
    level: string;
    weakOnly: boolean;
  }>({ key: 0, topic: "vocabulary", level: "N5", weakOnly: false });

  const page = route.page;

  const navigate = useCallback((nextPage: PageKey, param?: string) => {
    const targetHash = buildHashUrl(nextPage, param);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute({ page: nextPage, param });
    setMobileMenuOpen(false);
    if (window.innerWidth <= 860) {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, []);

  // Ensure initial URL has a clean hash & react to browser Back/Forward
  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, "", buildHashUrl(route.page, route.param));
    }
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash, "overview");
      setRoute(parsed);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => { localStorage.setItem("nihongo.page", page); }, [page]);
  useEffect(() => { localStorage.setItem("nihongo.expanded", expanded ? "1" : "0"); }, [expanded]);

  const refreshProgress = useCallback(() => {
    api.progress().then(setProgress).catch(() => {});
  }, []);

  useEffect(() => {
    if (page === "overview" || page === "progress" || progress === null) {
      refreshProgress();
    }
  }, [page, progress, refreshProgress]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".modal-backdrop, .celebration-backdrop")) return;
      if (settingsOpen) { setSettingsOpen(false); return; }
      if (!modalKanji && expanded) setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, modalKanji, settingsOpen]);

  function startWeakDrill(topic: string | null, level: string | null) {
    const t = topic === "kanji" || topic === "kana" ? topic : "vocabulary";
    setGameSeed((s) => ({ key: s.key + 1, topic: t, level: level || "N5", weakOnly: true }));
    navigate("game");
  }

  // Inline top-right pictographic toolbar when workspace is expanded (aligned straight with N5..N1)
  const expandedActions: ReactNode = expanded ? (
    <div className="expanded-inline-dock" role="toolbar" aria-label="Công cụ nhanh">
      <button
        type="button"
        className={`icon-btn ${settings.showFurigana ? "active" : ""}`}
        title={settings.showFurigana ? "Ẩn phiên âm Kanji" : "Hiện phiên âm Kanji"}
        aria-label="Ẩn hiện phiên âm Kanji"
        aria-pressed={settings.showFurigana}
        onClick={() => patchSettings({ showFurigana: !settings.showFurigana })}
      >
        <FuriganaIcon active={settings.showFurigana} />
      </button>
      <button
        type="button"
        className={`icon-btn ${settings.ambient !== "off" ? "active" : ""}`}
        title="Âm thanh nền"
        aria-label="Cài đặt âm thanh nền"
        onClick={() => setSettingsOpen(true)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Cài đặt giao diện & âm thanh"
        aria-label="Cài đặt"
        onClick={() => setSettingsOpen(true)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      <button
        type="button"
        className="icon-btn active"
        title="Khôi phục thanh điều hướng (Esc)"
        aria-label="Khôi phục thanh điều hướng"
        onClick={() => setExpanded(false)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="4 14 10 14 10 20" />
          <polyline points="20 10 14 10 14 4" />
          <line x1="14" y1="10" x2="21" y2="3" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      </button>
    </div>
  ) : null;

  return (
    <KanjiHoverProvider>
      <div className={`app-shell ${expanded ? "expanded" : ""}`}>
        <AtmosphereLayer effect={settings.effect} />

        {!expanded && (
          <Sidebar
            page={page}
            onSelectPage={(p) => navigate(p)}
            showFurigana={settings.showFurigana}
            onToggleFurigana={() => patchSettings({ showFurigana: !settings.showFurigana })}
            ambientActive={settings.ambient !== "off"}
            onOpenSettings={() => setSettingsOpen(true)}
            onExpand={() => setExpanded(true)}
          />
        )}

        <div className="main-area">
          <MobileTopBar
            page={page}
            menuOpen={mobileMenuOpen}
            showFurigana={settings.showFurigana}
            ambientActive={settings.ambient !== "off"}
            onToggleMenu={() => setMobileMenuOpen((v) => !v)}
            onToggleFurigana={() => patchSettings({ showFurigana: !settings.showFurigana })}
            onOpenSettings={() => setSettingsOpen(true)}
          />

          <main className="main-content">
            <Suspense fallback={<div className="card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>Đang tải không gian học…</div>}>
              {page === "overview" && (
                <OverviewPage
                  progress={progress}
                  showFurigana={settings.showFurigana}
                  onNavigate={(p) => navigate(p as PageKey)}
                  onStartWeakDrill={() => startWeakDrill(progress?.weakestTopic ?? null, progress?.weakestLevel ?? null)}
                  onKanjiClick={setModalKanji}
                  expandedActions={expandedActions}
                />
              )}
              {page === "alphabet" && <AlphabetPage expandedActions={expandedActions} />}
              {page === "vocabulary" && (
                <VocabularyPage
                  showFurigana={settings.showFurigana}
                  onKanjiClick={setModalKanji}
                  expandedActions={expandedActions}
                />
              )}
              {page === "kanji" && (
                <KanjiPage
                  showFurigana={settings.showFurigana}
                  onKanjiClick={setModalKanji}
                  initialChar={route.param}
                  expandedActions={expandedActions}
                />
              )}
              {page === "grammar" && (
                <GrammarPage
                  showFurigana={settings.showFurigana}
                  onKanjiClick={setModalKanji}
                  expandedActions={expandedActions}
                />
              )}
              {page === "lessons" && (
                <LessonsPage
                  showFurigana={settings.showFurigana}
                  onKanjiClick={setModalKanji}
                  expandedActions={expandedActions}
                />
              )}
              {page === "sentences" && (
                <SentencesPage
                  showFurigana={settings.showFurigana}
                  onKanjiClick={setModalKanji}
                  expandedActions={expandedActions}
                />
              )}
              {page === "review" && <ReviewPage onKanjiClick={setModalKanji} expandedActions={expandedActions} />}
              {page === "game" && (
                <GamePage
                  key={gameSeed.key}
                  initialTopic={gameSeed.topic}
                  initialLevel={gameSeed.level}
                  initialWeakOnly={gameSeed.weakOnly}
                  expandedActions={expandedActions}
                />
              )}
              {page === "progress" && <ProgressPage onStartWeakDrill={startWeakDrill} expandedActions={expandedActions} />}
            </Suspense>
          </main>

          <MobileBottomNav page={page} onSelectPage={(p) => navigate(p)} />
        </div>

        <MobileDrawer
          open={mobileMenuOpen}
          page={page}
          showFurigana={settings.showFurigana}
          onSelectPage={(p) => navigate(p)}
          onToggleFurigana={() => patchSettings({ showFurigana: !settings.showFurigana })}
          onOpenSettings={() => setSettingsOpen(true)}
          onClose={() => setMobileMenuOpen(false)}
        />

        <KanjiModal
          character={modalKanji}
          showFurigana={settings.showFurigana}
          onClose={() => setModalKanji(null)}
          onSelectKanji={setModalKanji}
        />

        <SettingsModal
          open={settingsOpen}
          settings={settings}
          onChange={patchSettings}
          onBackupRestored={async () => {
            await rehydrateFromServer();
            refreshProgress();
          }}
          onClose={() => setSettingsOpen(false)}
        />
      </div>
    </KanjiHoverProvider>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
