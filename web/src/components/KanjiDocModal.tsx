import { useEffect, useState } from "react";
import type { KanjiDocuments } from "../types";

interface Props {
  docs: KanjiDocuments;
  onClose: () => void;
}

/** Modal viewer for Classroom / Textbook reading materials linked to a Kanji. */
export function KanjiDocModal({ docs, onClose }: Props) {
  const [sourceIdx, setSourceIdx] = useState(0);
  const [pageIdx, setPageIdx] = useState(0);

  const source = docs.sources[sourceIdx];
  const page = source?.pages[pageIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && pageIdx > 0) setPageIdx((p) => p - 1);
      else if (e.key === "ArrowRight" && source && pageIdx + 1 < source.pages.length) setPageIdx((p) => p + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pageIdx, source]);

  if (!source || !page) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="hanko-chip">{docs.character}</span>
            <div>
              <div className="eyebrow">Tài liệu đọc liên quan</div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{source.title}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {docs.sources.length > 1 && (
              <select
                className="search-input"
                style={{ width: "auto", minHeight: 34 }}
                value={sourceIdx}
                onChange={(e) => { setSourceIdx(Number(e.target.value)); setPageIdx(0); }}
              >
                {docs.sources.map((s, idx) => (
                  <option key={s.sourceId} value={idx}>{s.title}</option>
                ))}
              </select>
            )}
            <button type="button" className="modal-close-btn" title="Thoát (Esc)" aria-label="Thoát" onClick={onClose}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        <div style={{ background: "var(--page)", borderRadius: 14, padding: 10, textAlign: "center", border: "1px solid var(--line)" }}>
          <img
            src={page.url}
            alt={`${source.title} - ${page.caption}`}
            style={{ maxWidth: "100%", maxHeight: "62vh", objectFit: "contain", borderRadius: 8 }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            disabled={pageIdx <= 0}
            onClick={() => setPageIdx((p) => p - 1)}
          >
            ← Trang trước
          </button>
          <span style={{ fontSize: 13, color: "var(--secondary)", fontWeight: 600 }}>
            {page.caption}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            disabled={pageIdx + 1 >= source.pages.length}
            onClick={() => setPageIdx((p) => p + 1)}
          >
            Trang sau →
          </button>
        </div>
      </div>
    </div>
  );
}
