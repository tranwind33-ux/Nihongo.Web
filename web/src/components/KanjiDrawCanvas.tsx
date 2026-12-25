import { useEffect, useMemo, useRef, useState } from "react";
import type { StrokePath } from "../types";

interface Props {
  character: string;
  strokes: StrokePath[];
  size?: number;
}

/** Parses the starting (x, y) point from an SVG path `M x,y ...` command in 0..109 KanjiVG coordinates. */
function getStartPoint(pathData: string): { x: number; y: number } | null {
  const m = pathData.match(/^[Mm]\s*([0-9.+-]+)[\s,]+([0-9.+-]+)/);
  if (!m) return null;
  const x = Number(m[1]);
  const y = Number(m[2]);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

export function KanjiDrawCanvas({ character, strokes, size = 240 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<{ x: number; y: number }[]>([]);
  const [showGuide, setShowGuide] = useState(true);
  const [userStrokes, setUserStrokes] = useState<{ x: number; y: number }[][]>([]);

  useEffect(() => {
    drawingRef.current = false;
    activeStrokeRef.current = [];
    setUserStrokes([]);
  }, [character]);

  const drawAll = (strokeList: { x: number; y: number }[][]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const target = Math.round(size * dpr);
    if (canvas.width !== target || canvas.height !== target) {
      canvas.width = target;
      canvas.height = target;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const ink = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#1f2933";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(5.5, size * 0.032);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const stroke of strokeList) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      if (stroke.length === 1) {
        ctx.lineTo(stroke[0].x + 0.1, stroke[0].y + 0.1);
      } else {
        for (let i = 1; i < stroke.length - 1; i++) {
          const midX = (stroke[i].x + stroke[i + 1].x) / 2;
          const midY = (stroke[i].y + stroke[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, midX, midY);
        }
        const last = stroke[stroke.length - 1];
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  useEffect(() => {
    drawAll(userStrokes);
  }, [userStrokes, size]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * size,
      y: ((e.clientY - rect.top) / rect.height) * size,
    };
  }

  function finishStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (activeStrokeRef.current.length > 0) {
      const committed = activeStrokeRef.current;
      activeStrokeRef.current = [];
      setUserStrokes((prev) => [...prev, committed]);
    }
  }

  const nextTargetIdx = userStrokes.length < strokes.length ? userStrokes.length : -1;
  const nextStart = useMemo(
    () => (nextTargetIdx >= 0 ? getStartPoint(strokes[nextTargetIdx].path) : null),
    [nextTargetIdx, strokes]
  );
  const completed = strokes.length > 0 && userStrokes.length >= strokes.length;

  return (
    <div style={{ textAlign: "center" }}>
      <div
        className="draw-canvas-wrap"
        style={{
          width: size,
          height: size,
          borderColor: completed ? "var(--success)" : "var(--info)",
        }}
      >
        <svg viewBox="0 0 109 109" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
          <line x1="54.5" y1="0" x2="54.5" y2="109" stroke="var(--line)" strokeDasharray="3 3" strokeWidth="0.8" />
          <line x1="0" y1="54.5" x2="109" y2="54.5" stroke="var(--line)" strokeDasharray="3 3" strokeWidth="0.8" />
          {showGuide &&
            strokes.map((s, idx) => {
              const isNext = idx === nextTargetIdx;
              const isDone = idx < userStrokes.length;
              return (
                <path
                  key={s.order}
                  d={s.path}
                  fill="none"
                  stroke={isNext ? "var(--accent)" : isDone ? "var(--success)" : "var(--line-strong)"}
                  strokeOpacity={isNext ? 0.45 : isDone ? 0.25 : 0.4}
                  strokeWidth={isNext ? 5.2 : 4.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          {showGuide && nextStart && (
            <g>
              <circle cx={nextStart.x} cy={nextStart.y} r="5.2" fill="var(--accent)" opacity="0.22" />
              <circle cx={nextStart.x} cy={nextStart.y} r="2.8" fill="var(--accent)" />
            </g>
          )}
        </svg>

        <canvas
          ref={canvasRef}
          style={{ position: "relative", width: "100%", height: "100%", cursor: "crosshair", display: "block" }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            drawingRef.current = true;
            const p = getPoint(e);
            activeStrokeRef.current = [p];
            drawAll([...userStrokes, activeStrokeRef.current]);
          }}
          onPointerMove={(e) => {
            if (!drawingRef.current) return;
            const p = getPoint(e);
            const cur = activeStrokeRef.current;
            const prev = cur[cur.length - 1];
            if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 1.5) {
              cur.push(p);
              drawAll([...userStrokes, cur]);
            }
          }}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onLostPointerCapture={finishStroke}
        />
      </div>

      {/* Compact Pictographic Controls */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 8 }}>
        <span
          className={`badge ${completed ? "badge-success" : "badge-info"}`}
          style={{ fontSize: 11, padding: "2px 8px" }}
        >
          {completed ? `✓ ${userStrokes.length}/${strokes.length}` : `${userStrokes.length}/${strokes.length || "?"}`}
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          disabled={userStrokes.length === 0}
          title="Hoàn tác nét vừa vẽ"
          aria-label="Hoàn tác"
          onClick={() => setUserStrokes((s) => s.slice(0, -1))}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 14 4 9 9 4" />
            <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
          </svg>
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          disabled={userStrokes.length === 0}
          title="Xóa toàn bộ bảng vẽ"
          aria-label="Xóa bảng vẽ"
          onClick={() => setUserStrokes([])}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
          </svg>
        </button>
        <button
          type="button"
          className={`icon-btn icon-btn--sm ${showGuide ? "active" : ""}`}
          title={showGuide ? "Ẩn nét mẫu gợi ý" : "Hiện nét mẫu gợi ý"}
          aria-label={showGuide ? "Ẩn nét mẫu" : "Hiện nét mẫu"}
          onClick={() => setShowGuide((g) => !g)}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
            {!showGuide && <line x1="2" y1="22" x2="22" y2="2" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
