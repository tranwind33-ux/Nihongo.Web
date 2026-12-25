import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { speakJa } from "../services";
import type { KanjiDetail, RubySegment } from "../types";
import { Flashcard3D } from "./Flashcard3D";
import { RubySentence } from "./RubySentence";

interface Props {
  detail: KanjiDetail;
  showFurigana?: boolean;
  mode?: "flashcard";
  onClose: () => void;
}

interface FlashItem {
  id: string;
  front: string;
  reading: string;
  hanViet: string;
  meaning: string;
  example?: string;
  exampleRuby?: RubySegment[];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Focused 3D Flashcard modal tailored specifically to one Kanji and its compounds. */
export function KanjiQuickDrillModal({ detail, showFurigana = true, onClose }: Props) {
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const flashCards = useMemo<FlashItem[]>(() => {
    const base: FlashItem = {
      id: `k-${detail.character}`,
      front: detail.character,
      reading: [...detail.onyomi.slice(0, 2), ...detail.kunyomi.slice(0, 2)].join(" · ") || "—",
      hanViet: detail.hanViet,
      meaning: detail.meaningVi || detail.meaningsEn.slice(0, 2).join("; "),
    };
    const compCards: FlashItem[] = detail.compounds.slice(0, 12).map((c) => ({
      id: c.id,
      front: c.word,
      reading: c.reading,
      hanViet: c.hanViet,
      meaning: c.meaningVi,
      example: c.exampleJa,
      exampleRuby: c.exampleRuby,
    }));
    const list = [base, ...compCards];
    return shuffleSeed === 0 ? list : shuffle(list);
  }, [detail, shuffleSeed]);

  const activeFlash = flashCards[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (!activeFlash) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => (i + 1 < flashCards.length ? i + 1 : 0));
        setFlipped(false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => (i > 0 ? i - 1 : i));
        setFlipped(false);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        speakJa(activeFlash.reading !== "—" ? activeFlash.reading : activeFlash.front);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, activeFlash, flashCards.length]);

  const cardPct = flashCards.length > 0 ? Math.round(((index + 1) * 100) / flashCards.length) : 0;

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="hanko-chip">{detail.character}</span>
            <div>
              <div className="eyebrow">Flashcard 3D riêng chữ này</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent-text)" }}>
                {detail.hanViet} · {detail.meaningVi}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {flashCards.length > 1 && (
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                title="Xáo trộn thẻ"
                aria-label="Xáo trộn thẻ"
                onClick={() => { setShuffleSeed((s) => s + 1); setIndex(0); setFlipped(false); }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 3 21 3 21 8" />
                  <line x1="4" y1="20" x2="21" y2="3" />
                  <polyline points="21 16 21 21 16 21" />
                  <line x1="15" y1="15" x2="21" y2="21" />
                  <line x1="4" y1="4" x2="9" y2="9" />
                </svg>
              </button>
            )}
            <button type="button" className="modal-close-btn" title="Thoát (Esc)" aria-label="Thoát" onClick={onClose}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {activeFlash && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span className="eyebrow">Thẻ {index + 1} / {flashCards.length}</span>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--accent-text)" }}>{cardPct}%</span>
            </div>
            <div className="fc3d-progress-track" style={{ marginBottom: 16 }}>
              <div className="fc3d-progress-fill" style={{ width: `${cardPct}%` }} />
            </div>

            <Flashcard3D
              cardKey={`${shuffleSeed}-${activeFlash.id}-${index}`}
              flipped={flipped}
              onToggleFlip={() => setFlipped((f) => !f)}
              badge={activeFlash.front === detail.character ? `Kanji · ${detail.level}` : `Từ ghép · ${detail.level}`}
              frontMain={activeFlash.front}
              speakText={activeFlash.reading !== "—" ? activeFlash.reading : activeFlash.front}
              backEyebrow={activeFlash.hanViet}
              backReading={activeFlash.reading !== "—" ? activeFlash.reading : ""}
              backMeaning={activeFlash.meaning}
              backExtra={
                activeFlash.example ? (
                  <RubySentence
                    text={activeFlash.example}
                    ruby={activeFlash.exampleRuby}
                    showFurigana={showFurigana}
                    highlightWord={activeFlash.front}
                    className="compound-example"
                  />
                ) : activeFlash.front === detail.character && detail.components.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
                    {detail.components.slice(0, 5).map((c) => (
                      <span
                        key={c.id + c.element}
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "var(--page)",
                          border: "1px solid var(--line)",
                          color: "var(--secondary)",
                        }}
                      >
                        <strong className="jp" style={{ color: "var(--accent-text)", marginRight: 3 }}>{c.element}</strong>
                        {c.name}
                      </span>
                    ))}
                  </div>
                ) : undefined
              }
              watermark={detail.character}
              minHeight={275}
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18, gap: 10 }}>
              <button
                className="btn btn-secondary btn-compact"
                disabled={index <= 0}
                onClick={() => { setIndex((i) => i - 1); setFlipped(false); }}
              >
                ← Thẻ trước
              </button>
              <span className="fc3d-kbd-legend">Space lật · ← → đổi thẻ · R nghe</span>
              <button
                className="btn btn-primary btn-compact"
                onClick={() => {
                  if (index + 1 < flashCards.length) { setIndex((i) => i + 1); setFlipped(false); }
                  else { setIndex(0); setFlipped(false); }
                }}
              >
                {index + 1 < flashCards.length ? "Thẻ tiếp theo →" : "Ôn lại từ đầu ↻"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
