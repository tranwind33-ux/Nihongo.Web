import { useEffect, useState } from "react";

type QuizletMode = "flashcards" | "match" | "learn" | "test";

interface Props {
  title: string;
  setId: string;
  onClose: () => void;
}

const MODES: { id: QuizletMode; label: string }[] = [
  { id: "flashcards", label: "Flashcards" },
  { id: "match", label: "Ghép thẻ" },
  { id: "learn", label: "Học" },
  { id: "test", label: "Kiểm tra" },
];

/** Wide, full-height studio Quizlet modal with segmented mode tabs, fullscreen toggle, and loading state. */
export function QuizletEmbedModal({ title, setId, onClose }: Props) {
  const [mode, setMode] = useState<QuizletMode>("flashcards");
  const [fullscreen, setFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (fullscreen) setFullscreen(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, fullscreen]);

  const embedUrl = `https://quizlet.com/${setId}/${mode}/embed?i=6rceqo&x=1jj1`;
  const directUrl = `https://quizlet.com/vn/${setId}/`;

  return (
    <div
      className="modal-backdrop"
      style={{ padding: fullscreen ? 0 : "16px 22px" }}
      onClick={onClose}
    >
      <div
        className="modal-sheet"
        style={{
          width: fullscreen ? "100vw" : "95vw",
          maxWidth: fullscreen ? "100vw" : 1320,
          height: fullscreen ? "100vh" : "90vh",
          maxHeight: fullscreen ? "100vh" : "92vh",
          borderRadius: fullscreen ? 0 : 20,
          padding: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sleek Studio Header Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "12px 18px",
            borderBottom: "1px solid var(--line)",
            background: "var(--surface-tint)",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: "linear-gradient(135deg, #4255FF 0%, #264A7A 100%)",
                color: "#FFFFFF",
                fontWeight: 800,
                fontSize: 17,
                display: "grid",
                placeItems: "center",
                boxShadow: "0 4px 10px rgba(66, 85, 255, 0.25)",
              }}
            >
              Q
            </div>
            <div>
              <div className="eyebrow" style={{ fontSize: 10 }}>Quizlet Studio</div>
              <div style={{ fontSize: 15.5, fontWeight: 800, lineHeight: 1.2 }}>{title}</div>
            </div>
          </div>

          {/* Segmented Mode Switcher */}
          <div
            style={{
              display: "inline-flex",
              gap: 4,
              padding: 4,
              borderRadius: 999,
              background: "var(--page)",
              border: "1px solid var(--line)",
            }}
          >
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip ${mode === m.id ? "active" : ""}`}
                style={{
                  border: "none",
                  minHeight: 30,
                  padding: "0 14px",
                  background: mode === m.id ? "var(--surface)" : "transparent",
                  boxShadow: mode === m.id ? "var(--shadow-sm)" : "none",
                }}
                onClick={() => {
                  if (mode !== m.id) {
                    setLoading(true);
                    setMode(m.id);
                  }
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Right Icon Controls: External Link, Fullscreen Toggle, Close */}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <a
              href={directUrl}
              target="_blank"
              rel="noreferrer"
              className="icon-btn"
              title="Mở bộ thẻ trực tiếp trên Quizlet"
              aria-label="Mở trên Quizlet"
              style={{ textDecoration: "none" }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </a>

            <button
              type="button"
              className={`icon-btn ${fullscreen ? "active" : ""}`}
              title={fullscreen ? "Thu nhỏ cửa sổ" : "Phóng to toàn màn hình"}
              aria-label={fullscreen ? "Thu nhỏ" : "Toàn màn hình"}
              onClick={() => setFullscreen((f) => !f)}
            >
              {fullscreen ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" />
                  <line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              )}
            </button>

            <button type="button" className="modal-close-btn" title="Thoát (Esc)" aria-label="Thoát" onClick={onClose}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Full-Height Iframe Stage */}
        <div style={{ position: "relative", flex: 1, minHeight: 0, background: "var(--page)" }}>
          {loading && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                color: "var(--muted)",
                fontSize: 14,
                fontWeight: 600,
                pointerEvents: "none",
              }}
            >
              Đang tải Quizlet…
            </div>
          )}
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={`Quizlet ${title} - ${mode}`}
            width="100%"
            height="100%"
            style={{ border: 0, display: "block", width: "100%", height: "100%" }}
            allow="fullscreen"
            onLoad={() => setLoading(false)}
          />
        </div>
      </div>
    </div>
  );
}
