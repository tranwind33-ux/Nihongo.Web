import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { speakJa } from "../services";
import { Flashcard3D } from "./Flashcard3D";

export interface QuickDrillItem {
  id: string;
  prompt: string;
  sub: string;
  answer: string;
  speakText?: string;
  level?: string;
  topic: "vocabulary" | "kanji" | "kana";
}

interface Props {
  title: string;
  badge: string;
  items: QuickDrillItem[];
  mode?: "flashcard";
  onClose: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Focused 3D Flashcard modal usable by Vocabulary, Grammar, Sentences, and Alphabet. */
export function QuickDrillModal({ title, badge, items, onClose }: Props) {
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const cards = useMemo(() => {
    const base = items.slice(0, 24);
    return shuffleSeed === 0 ? base : shuffle(base);
  }, [items, shuffleSeed]);

  const activeCard = cards[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (!activeCard) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => (i + 1 < cards.length ? i + 1 : 0));
        setFlipped(false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => (i > 0 ? i - 1 : i));
        setFlipped(false);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        speakJa(activeCard.speakText || activeCard.prompt);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, activeCard, cards.length]);

  const cardPct = cards.length > 0 ? Math.round(((index + 1) * 100) / cards.length) : 0;

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="hanko-chip">{badge}</span>
            <div>
              <div className="eyebrow">Flashcard 3D</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-text)" }}>{title}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {cards.length > 1 && (
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                title="Xáo trộn thứ tự thẻ"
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
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {activeCard && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span className="eyebrow">Thẻ {index + 1} / {cards.length}</span>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--accent-text)" }}>{cardPct}%</span>
            </div>
            <div className="fc3d-progress-track" style={{ marginBottom: 16 }}>
              <div className="fc3d-progress-fill" style={{ width: `${cardPct}%` }} />
            </div>

            <Flashcard3D
              cardKey={`${shuffleSeed}-${activeCard.id}-${index}`}
              flipped={flipped}
              onToggleFlip={() => setFlipped((f) => !f)}
              badge={activeCard.level || badge}
              frontMain={activeCard.prompt}
              speakText={activeCard.speakText || activeCard.prompt}
              backEyebrow="Đáp án & cách đọc"
              backReading={activeCard.sub}
              backMeaning={activeCard.answer}
              watermark="語"
              minHeight={270}
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18, gap: 10 }}>
              <button className="btn btn-secondary btn-compact" disabled={index <= 0} onClick={() => { setIndex((i) => i - 1); setFlipped(false); }}>
                ← Thẻ trước
              </button>
              <span className="fc3d-kbd-legend">Space lật · ← → đổi thẻ · R nghe</span>
              <button
                className="btn btn-primary btn-compact"
                onClick={() => {
                  if (index + 1 < cards.length) { setIndex((i) => i + 1); setFlipped(false); }
                  else { setIndex(0); setFlipped(false); }
                }}
              >
                {index + 1 < cards.length ? "Thẻ tiếp theo →" : "Ôn lại từ đầu ↻"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
