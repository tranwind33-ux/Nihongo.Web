import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../services";
import type { KanjiCompound, KanjiDetail } from "../types";

interface HoverCtx {
  enterKanji: (ch: string, rect: DOMRect, contextText?: string, charIndex?: number) => void;
  leaveKanji: () => void;
}

const KanjiHoverContext = createContext<HoverCtx>({
  enterKanji: () => {},
  leaveKanji: () => {},
});

const HOVER_DELAY_MS = 1250;

export function useKanjiHover() {
  return useContext(KanjiHoverContext);
}

/** Finds any compound in `detail.compounds` that matches a span covering `charIndex` inside `contextText`. */
function matchLocalAttachedCompounds(
  compounds: KanjiCompound[],
  ch: string,
  contextText?: string,
  charIndex?: number
): KanjiCompound[] {
  if (!contextText || contextText.length < 2) return [];
  const idx =
    charIndex !== undefined && charIndex >= 0 && contextText[charIndex] === ch
      ? charIndex
      : contextText.indexOf(ch);
  if (idx < 0) return [];

  const matched: KanjiCompound[] = [];
  for (const c of compounds) {
    if (!c.word || c.word.length < 2) continue;
    let searchFrom = 0;
    while (searchFrom < contextText.length) {
      const pos = contextText.indexOf(c.word, searchFrom);
      if (pos < 0) break;
      if (pos <= idx && idx < pos + c.word.length) {
        matched.push(c);
        break;
      }
      searchFrom = pos + 1;
    }
  }
  matched.sort((a, b) => b.word.length - a.word.length);
  return matched;
}

export function KanjiHoverProvider({ children }: { children: ReactNode }) {
  const timerRef = useRef<number | null>(null);
  const activeTokenRef = useRef<string | null>(null);
  const [popover, setPopover] = useState<{
    detail: KanjiDetail;
    attached: KanjiCompound[];
    others: KanjiCompound[];
    x: number;
    y: number;
    above: boolean;
  } | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const leaveKanji = useCallback(() => {
    clearTimer();
    activeTokenRef.current = null;
    setPopover(null);
  }, []);

  const enterKanji = useCallback((ch: string, rect: DOMRect, contextText?: string, charIndex?: number) => {
    if (typeof window !== "undefined" && window.matchMedia?.("(hover: none), (pointer: coarse)").matches) {
      return;
    }
    clearTimer();
    const token = `${ch}|${contextText ?? ""}|${charIndex ?? -1}`;
    activeTokenRef.current = token;

    timerRef.current = window.setTimeout(async () => {
      if (activeTokenRef.current !== token) return;

      const hasContext = Boolean(contextText && contextText.length >= 2);
      const [detailRes, ctxRes] = await Promise.allSettled([
        api.kanjiDetail(ch),
        hasContext ? api.kanjiContextCompounds(ch, contextText!, charIndex ?? -1) : Promise.resolve([]),
      ]);

      if (activeTokenRef.current !== token) return;
      if (detailRes.status !== "fulfilled") return;

      const detail = detailRes.value;
      const serverAttached = ctxRes.status === "fulfilled" ? ctxRes.value : [];
      const localAttached = matchLocalAttachedCompounds(detail.compounds, ch, contextText, charIndex);

      // Merge attached compounds (longest/server-matched first) without duplicates
      const seenWords = new Set<string>();
      const attached: KanjiCompound[] = [];
      for (const c of [...serverAttached, ...localAttached]) {
        if (seenWords.add(c.word)) attached.push(c);
        if (attached.length >= 2) break;
      }

      const maxOthers = attached.length > 0 ? 2 : 3;
      const others: KanjiCompound[] = [];
      for (const c of detail.compounds) {
        if (seenWords.add(c.word)) others.push(c);
        if (others.length >= maxOthers) break;
      }

      const cardW = 304;
      const x = Math.max(12, Math.min(window.innerWidth - cardW - 12, rect.left + rect.width / 2 - cardW / 2));
      const above = rect.top > 240;
      const y = above ? rect.top - 10 : rect.bottom + 10;
      setPopover({ detail, attached, others, x, y, above });
    }, HOVER_DELAY_MS);
  }, []);

  useEffect(() => () => clearTimer(), []);

  return (
    <KanjiHoverContext.Provider value={{ enterKanji, leaveKanji }}>
      {children}
      {popover && (
        <div
          className={`kanji-hover-card ${popover.above ? "above" : "below"}`}
          style={{ left: popover.x, top: popover.y, width: 304 }}
          role="tooltip"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="jp" style={{ fontSize: 32, fontWeight: 700, lineHeight: 1 }}>
              {popover.detail.character}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: "var(--accent-text)", lineHeight: 1.2 }}>
                {popover.detail.hanViet}
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                {popover.detail.level} · {popover.detail.strokes} nét
                {popover.detail.radical ? ` · Bộ ${popover.detail.radical}` : ""}
              </div>
            </div>
          </div>

          <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6, color: "var(--text)" }}>
            {popover.detail.meaningVi || popover.detail.meaningsEn.slice(0, 2).join("; ")}
          </div>

          {popover.attached.length > 0 && (
            <div className="kanji-hover-attached">
              <div className="kanji-hover-section-label" style={{ color: "var(--accent-text)" }}>
                Từ ghép đang gắn
              </div>
              {popover.attached.map((c) => (
                <div key={c.id + c.word} className="kanji-hover-compound-row">
                  <span className="jp" style={{ fontWeight: 800, color: "var(--accent-text)", whiteSpace: "nowrap" }}>
                    {c.word}
                  </span>
                  <span className="jp" style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                    ({c.reading})
                  </span>
                  <span style={{ color: "var(--text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.meaningVi}
                  </span>
                </div>
              ))}
            </div>
          )}

          {popover.others.length > 0 && (
            <div style={{ marginTop: 8, paddingTop: 7, borderTop: "1px dashed var(--line)", display: "grid", gap: 4 }}>
              <div className="kanji-hover-section-label">
                {popover.attached.length > 0 ? "Từ ghép liên quan khác" : "Từ ghép thông dụng"}
              </div>
              {popover.others.map((c) => (
                <div key={c.id + c.word} className="kanji-hover-compound-row">
                  <span className="jp" style={{ fontWeight: 700, color: "var(--text)", whiteSpace: "nowrap" }}>
                    {c.word}
                  </span>
                  <span className="jp" style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                    ({c.reading})
                  </span>
                  <span style={{ color: "var(--secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.meaningVi}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 6 }}>
            Nhấn vào chữ Kanji để mở chi tiết &amp; luyện viết
          </div>
        </div>
      )}
    </KanjiHoverContext.Provider>
  );
}
