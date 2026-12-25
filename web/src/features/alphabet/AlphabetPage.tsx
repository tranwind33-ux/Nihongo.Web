import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AudioButton } from "../../components/AudioButton";
import { QuickDrillModal, type QuickDrillItem } from "../../components/QuickDrillModal";
import { StudyGameModal } from "../../components/StudyGameModal";
import { api } from "../../services";
import { buildKanaSession } from "../../services/studyGameBuilder";
import type { KanaGridResponse } from "../../types";

export function AlphabetPage({ expandedActions }: { expandedActions?: ReactNode }) {
  const [data, setData] = useState<KanaGridResponse | null>(null);
  const [script, setScript] = useState<"hiragana" | "katakana">("hiragana");
  const [hideRomaji, setHideRomaji] = useState(false);
  const [drillMode, setDrillMode] = useState<"flashcard" | "game" | null>(null);

  useEffect(() => {
    api.kana().then(setData).catch(() => {});
  }, []);

  async function toggle(ch: string) {
    const res = await api.toggleKana(ch);
    setData((prev) => {
      if (!prev) return prev;
      const update = (list: typeof prev.hiragana) =>
        list.map((k) => (k.character === ch ? { ...k, remembered: res.remembered } : k));
      const h = update(prev.hiragana);
      const k = update(prev.katakana);
      return {
        hiragana: h,
        katakana: k,
        rememberedCount: h.filter((x) => x.remembered).length + k.filter((x) => x.remembered).length,
        totalCount: prev.totalCount,
      };
    });
  }

  const list = data ? (script === "hiragana" ? data.hiragana : data.katakana) : [];

  const drillItems = useMemo<QuickDrillItem[]>(
    () =>
      list.map((k) => ({
        id: `${k.script}:${k.character}`,
        prompt: k.character,
        sub: k.script,
        answer: k.reading,
        speakText: k.character,
        topic: "kana",
      })),
    [list]
  );

  const gameSession = useMemo(() => buildKanaSession(script, list), [script, list]);

  return (
    <div>
      {/* Single-row Kanji-style top toolbar */}
      <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        <h1 className="page-title" style={{ fontSize: 22, marginRight: 2 }}>Bảng chữ cái</h1>
        <span className="badge badge-info">
          {data ? `${data.rememberedCount}/${data.totalCount} đã nhớ` : "…"}
        </span>

        <div className="chip-row">
          <button className={`chip ${script === "hiragana" ? "active" : ""}`} onClick={() => setScript("hiragana")}>
            Hiragana (46)
          </button>
          <button className={`chip ${script === "katakana" ? "active" : ""}`} onClick={() => setScript("katakana")}>
            Katakana (46)
          </button>
        </div>

        <button
          type="button"
          className={`icon-btn ${hideRomaji ? "active" : ""}`}
          title={hideRomaji ? "Đang ẩn Romaji (bấm để hiện)" : "Ẩn Romaji để tự nhớ"}
          aria-label="Ẩn hiện Romaji"
          aria-pressed={hideRomaji}
          onClick={() => setHideRomaji((v) => !v)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
            {hideRomaji && <line x1="2" y1="22" x2="22" y2="2" />}
          </svg>
        </button>

        <button
          type="button"
          className="icon-btn"
          title={`Flashcard ${script === "hiragana" ? "Hiragana" : "Katakana"}`}
          aria-label="Flashcard bảng chữ cái"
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
          title={`Mở trò chơi Dojo ${script === "hiragana" ? "Hiragana" : "Katakana"}`}
          aria-label="Chơi trò chơi bảng chữ cái"
          onClick={() => setDrillMode("game")}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="7" width="20" height="12" rx="4" />
            <line x1="6" y1="13" x2="10" y2="13" /><line x1="8" y1="11" x2="8" y2="15" />
            <circle cx="15.5" cy="12" r="1" fill="currentColor" /><circle cx="18" cy="14" r="1" fill="currentColor" />
          </svg>
        </button>

        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      <div className="card" style={{ padding: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(86px, 1fr))", gap: 9 }}>
          {list.map((item) => (
            <div
              key={item.character}
              role="button"
              tabIndex={0}
              onClick={() => toggle(item.character)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(item.character); } }}
              className="kanji-tile"
              style={{
                padding: "12px 6px 10px",
                background: item.remembered ? "var(--success-soft)" : "var(--surface-tint)",
                borderColor: item.remembered ? "var(--success)" : "var(--line)",
              }}
            >
              {item.remembered && <span className="dot" />}
              <div style={{ position: "absolute", top: 5, left: 5 }}>
                <AudioButton text={item.character} ariaLabel={`Nghe âm ${item.character}`} />
              </div>
              <span className="jp" style={{ fontSize: 30, fontWeight: 700, marginTop: 10 }}>{item.character}</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", minHeight: 18 }}>
                {hideRomaji ? "·" : item.reading}
              </span>
            </div>
          ))}
        </div>
      </div>

      {drillMode === "flashcard" && (
        <QuickDrillModal
          title={script === "hiragana" ? "Hiragana cơ bản" : "Katakana cơ bản"}
          badge={script === "hiragana" ? "あ" : "ア"}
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
