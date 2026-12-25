import { useEffect, useState } from "react";
import { api } from "../services";
import type { KanjiDetail } from "../types";
import { AudioButton } from "./AudioButton";
import { FuriganaWord } from "./FuriganaWord";
import { KanjiDrawCanvas } from "./KanjiDrawCanvas";

interface Props {
  character: string | null;
  showFurigana: boolean;
  onClose: () => void;
  onSelectKanji: (ch: string) => void;
}

export function KanjiModal({ character, showFurigana, onClose, onSelectKanji }: Props) {
  const [detail, setDetail] = useState<KanjiDetail | null>(null);
  const [drawMode, setDrawMode] = useState(false);

  useEffect(() => {
    if (!character) return;
    setDrawMode(false);
    api.kanjiDetail(character).then(setDetail).catch(() => setDetail(null));
  }, [character]);

  useEffect(() => {
    if (!character) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [character, onClose]);

  if (!character) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <span className="eyebrow">Thẻ tra cứu nhanh Kanji</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-secondary btn-compact" onClick={() => setDrawMode((d) => !d)}>
              {drawMode ? "Xem chi tiết" : "Luyện viết"}
            </button>
            <button type="button" className="modal-close-btn" title="Thoát (Esc)" aria-label="Thoát" onClick={onClose}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {!detail ? (
          <p className="page-sub">Đang tải thông tin chữ {character}…</p>
        ) : drawMode ? (
          <div>
            <div style={{ textAlign: "center", marginBottom: 12 }}>
              <span className="jp" style={{ fontSize: 32, fontWeight: 700, marginRight: 10 }}>{detail.character}</span>
              <span style={{ fontSize: 20, fontWeight: 700, color: "var(--accent-text)" }}>{detail.hanViet}</span>
              <span style={{ color: "var(--secondary)", marginLeft: 10 }}>{detail.meaningVi}</span>
            </div>
            <KanjiDrawCanvas character={detail.character} strokes={detail.strokePaths} />
          </div>
        ) : (
          <div className="grid-2" style={{ gridTemplateColumns: "230px 1fr", alignItems: "start" }}>
            <div>
              <div style={{ background: "var(--info-soft)", borderRadius: 14, padding: 14, display: "grid", placeItems: "center" }}>
                {detail.strokePaths.length > 0 ? (
                  <svg viewBox="0 0 109 109" style={{ width: 170, height: 170 }}>
                    {detail.strokePaths.map((s) => (
                      <path key={s.order} d={s.path} fill="none" stroke="var(--text)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                    ))}
                  </svg>
                ) : (
                  <div className="jp" style={{ fontSize: 80, fontWeight: 700 }}>{detail.character}</div>
                )}
              </div>
              <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
                {detail.components.slice(0, 4).map((c) => (
                  <div key={c.id + c.element} style={{ display: "flex", gap: 8, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 8 }}>
                    <span className="jp" style={{ fontSize: 20, fontWeight: 700 }}>{c.element}</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>{c.meaning}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span className="jp" style={{ fontSize: 48, fontWeight: 700 }}>{detail.character}</span>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "var(--accent-text)" }}>{detail.hanViet}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{detail.level} · {detail.strokes} nét</div>
                </div>
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, marginTop: 8 }}>{detail.meaningVi || detail.meaningsEn.join("; ")}</div>
              <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 13, color: "var(--secondary)" }}>
                <span><strong>On:</strong> <span className="jp">{detail.onyomi.join(" · ") || "—"}</span></span>
                <span><strong>Kun:</strong> <span className="jp">{detail.kunyomi.join(" · ") || "—"}</span></span>
              </div>
              <div className="eyebrow" style={{ marginTop: 14, marginBottom: 6 }}>Từ ghép tiêu biểu</div>
              {detail.compounds.slice(0, 5).map((c) => (
                <div key={c.id} className="compound-card" style={{ padding: "8px 12px" }}>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>
                    <FuriganaWord
                      word={c.word}
                      reading={c.reading}
                      showFurigana={showFurigana}
                      onKanjiClick={onSelectKanji}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-text)" }}>{c.hanViet}</div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 13 }}>{c.meaningVi}</span>
                    <AudioButton text={c.reading || c.word} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
