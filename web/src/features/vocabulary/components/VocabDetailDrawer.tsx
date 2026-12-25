import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { AudioButton } from "../../../components/AudioButton";
import { FuriganaWord } from "../../../components/FuriganaWord";
import { isKanjiChar } from "../../../components/JpText";
import { useKanjiHover } from "../../../components/KanjiHoverCard";
import { RubySentence } from "../../../components/RubySentence";
import type { RubySegment, VocabularyItem } from "../../../types";

export function HighlightVocabWord({
  sentence,
  word,
  ruby,
  showFurigana,
  onKanjiClick,
}: {
  sentence: string;
  word: string;
  ruby?: RubySegment[];
  showFurigana: boolean;
  onKanjiClick: (ch: string) => void;
}) {
  return (
    <RubySentence
      text={sentence}
      ruby={ruby}
      showFurigana={showFurigana}
      highlightWord={word}
      onKanjiClick={onKanjiClick}
    />
  );
}

interface VocabDetailDrawerProps {
  item: VocabularyItem;
  index: number;
  total: number;
  showFurigana: boolean;
  remembered: boolean;
  hasQuizlet: boolean;
  canFlashcard: boolean;
  canGame: boolean;
  onToggleRemember: (id: string) => void;
  onNavigate: (delta: -1 | 1) => void;
  onKanjiClick: (ch: string) => void;
  onOpenQuizlet: () => void;
  onOpenFlashcard: () => void;
  onOpenGame: () => void;
  onClose: () => void;
}

export function VocabDetailDrawer({
  item,
  index,
  total,
  showFurigana,
  remembered,
  hasQuizlet,
  canFlashcard,
  canGame,
  onToggleRemember,
  onNavigate,
  onKanjiClick,
  onOpenQuizlet,
  onOpenFlashcard,
  onOpenGame,
  onClose,
}: VocabDetailDrawerProps) {
  const { enterKanji, leaveKanji } = useKanjiHover();

  const kanjiChars = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of [...item.word]) {
      if (isKanjiChar(ch) && !seen.has(ch)) {
        seen.add(ch);
        list.push(ch);
      }
    }
    return list;
  }, [item.word]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && index > 0) onNavigate(-1);
      else if (e.key === "ArrowRight" && index < total - 1) onNavigate(1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, total, onNavigate, onClose]);

  const handleKanjiJump = (ch: string) => {
    leaveKanji();
    onClose();
    onKanjiClick(ch);
  };

  return createPortal(
    <div
      className="vocab-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết từ vựng ${item.word}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="vocab-drawer-panel">
        {/* Top bar: prev/next + counter + close */}
        <div className="vocab-drawer-head">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={index <= 0}
              aria-label="Từ trước"
              title="Từ trước (←)"
              onClick={() => onNavigate(-1)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={index >= total - 1}
              aria-label="Từ tiếp theo"
              title="Từ tiếp theo (→)"
              onClick={() => onNavigate(1)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
            <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, marginLeft: 4 }}>
              {index + 1} / {total}
            </span>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            aria-label="Đóng ngăn chi tiết"
            title="Đóng (Esc)"
            onClick={onClose}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Hero Word & Primary Actions */}
        <div className="vocab-drawer-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="badge badge-info">{item.level}</span>
            {item.hanViet && (
              <span className="badge badge-danger" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {item.hanViet}
              </span>
            )}
            <span className="jp" style={{ fontSize: 13, color: "var(--muted)" }}>
              {item.reading}
              {item.romaji ? ` · ${item.romaji}` : ""}
            </span>
          </div>

          <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.3, marginTop: 8 }}>
            <FuriganaWord
              word={item.word}
              reading={item.reading}
              showFurigana={showFurigana}
              onKanjiClick={handleKanjiJump}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <AudioButton
              text={item.reading || item.word}
              size="md"
              label="Nghe phát âm"
              ariaLabel={`Nghe phát âm ${item.word}`}
            />
            <button
              type="button"
              className={`btn btn-compact ${remembered ? "vocab-remember-pill is-remembered" : "btn-secondary"}`}
              aria-pressed={remembered}
              onClick={() => onToggleRemember(item.id)}
            >
              {remembered ? "✓ Đã nhớ từ này" : "☆ Đánh dấu nhớ"}
            </button>
          </div>
        </div>

        {/* Meaning block */}
        <div className="tone-block tone-success" style={{ marginTop: 14 }}>
          <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 4 }}>
            Nghĩa tiếng Việt
          </div>
          <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.4 }}>
            {item.meaningVi || item.meaningsEn.slice(0, 2).join("; ") || "Chưa có nghĩa tiếng Việt"}
          </div>
          {item.meaningsEn.length > 0 && (
            <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 4 }}>
              Anh: {item.meaningsEn.join("; ")}
            </div>
          )}
        </div>

        {/* Constituent Kanji breakdown (if any) */}
        {kanjiChars.length > 0 && (
          <div className="tone-block tone-info" style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span className="eyebrow" style={{ color: "var(--info)" }}>
                Chữ Hán trong từ ({kanjiChars.length})
              </span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>Rê chuột xem nhanh · Bấm để mở</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
              {kanjiChars.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="vocab-kanji-chip jp"
                  onMouseEnter={(e) => enterKanji(ch, e.currentTarget.getBoundingClientRect(), item.word, item.word.indexOf(ch))}
                  onMouseLeave={leaveKanji}
                  onClick={() => handleKanjiJump(ch)}
                >
                  <span style={{ fontSize: 20, fontWeight: 800, lineHeight: 1 }}>{ch}</span>
                  <span style={{ fontSize: 11.5, color: "var(--info)", fontWeight: 700 }}>Tra Kanji ↗</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Real example sentences */}
        <div style={{ marginTop: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span className="eyebrow">Ví dụ thực tế ({item.examples.length})</span>
            {item.examples.length > 0 && (
              <span style={{ fontSize: 11, color: "var(--muted)" }}>Rê 1.25s lên Kanji để tra nhanh</span>
            )}
          </div>

          {item.examples.length > 0 ? (
            <div style={{ display: "grid", gap: 8 }}>
              {item.examples.slice(0, 4).map((ex, idx) => (
                <div key={idx} className="example-split-card">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 600, lineHeight: 1.75 }}>
                      <HighlightVocabWord
                        sentence={ex.japanese}
                        word={item.word}
                        ruby={ex.ruby}
                        showFurigana={showFurigana}
                        onKanjiClick={handleKanjiJump}
                      />
                    </div>
                    {ex.vietnamese && (
                      <div style={{ fontSize: 13, color: "var(--success)", fontWeight: 600, marginTop: 3 }}>
                        {ex.vietnamese}
                      </div>
                    )}
                    {ex.english && (
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{ex.english}</div>
                    )}
                  </div>
                  <AudioButton text={ex.japanese} ariaLabel="Nghe câu ví dụ" />
                </div>
              ))}
            </div>
          ) : (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                border: "1px dashed var(--line)",
                background: "var(--page)",
                fontSize: 12.5,
                color: "var(--muted)",
                lineHeight: 1.5,
              }}
            >
              Chưa có câu ví dụ sẵn trong kho cho từ này. Bạn có thể bấm nghe phát âm hoặc luyện ngay bằng Flashcard / Trò chơi bên dưới.
            </div>
          )}
        </div>

        {/* Footer quick practice toolbar */}
        <div className="vocab-drawer-footer">
          {hasQuizlet && (
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => {
                onClose();
                onOpenQuizlet();
              }}
            >
              <strong style={{ color: "var(--accent-text)" }}>Q</strong> Quizlet bài này
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            disabled={!canFlashcard}
            onClick={() => {
              onClose();
              onOpenFlashcard();
            }}
          >
            Flashcard 3D
          </button>
          <button
            type="button"
            className="btn btn-primary btn-compact"
            disabled={!canGame}
            onClick={() => {
              onClose();
              onOpenGame();
            }}
          >
            Chơi Dojo bài này
          </button>
        </div>
      </aside>
    </div>,
    document.body
  );
}
