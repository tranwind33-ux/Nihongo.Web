import { useEffect, useRef, useState } from "react";
import type { CelebrationStyle, MilestoneDef } from "../services/gameProgression";
import { playCelebrationFanfare } from "../services/victorySound";

export interface CelebrationPayload {
  style: CelebrationStyle;
  seal?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  xpEarned?: number;
  newlyUnlockedTier?: number | null;
  milestones?: MilestoneDef[];
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

const STYLE_LABELS: { id: CelebrationStyle; label: string; kanji: string }[] = [
  { id: "hanabi", label: "Pháo hoa", kanji: "花火" },
  { id: "sakura_storm", label: "Bão anh đào", kanji: "桜吹雪" },
  { id: "confetti_burst", label: "Pháo giấy", kanji: "紙吹雪" },
  { id: "lantern_sky", label: "Đèn lồng", kanji: "灯籠" },
  { id: "golden_stars", label: "Sao băng", kanji: "流星" },
];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rot: number;
  vrot: number;
  shape: "dot" | "petal" | "rect" | "lantern" | "star" | "streak";
  swayPhase: number;
  swayAmp: number;
  char?: string;
}

const PALETTE_HANABI = ["#ff5f6d", "#ffc371", "#ffd166", "#ff8fab", "#64dfdf", "#80ed99", "#ffffff"];
const PALETTE_SAKURA = ["#ffb7c5", "#ff9ebb", "#ffd6e0", "#fff0f3", "#f7c948"];
const PALETTE_CONFETTI = ["#e63946", "#f4a261", "#e9c46a", "#2a9d8f", "#457b9d", "#c77dff", "#ff758f"];
const PALETTE_LANTERN = ["#ff9f43", "#feca57", "#ff6b6b", "#ffbe76"];
const LANTERN_SEALS = ["祝", "勝", "達", "福", "光", "栄"];

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawSakuraPetal(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.85, -size * 0.65, size * 0.8, size * 0.6, 0, size);
  ctx.bezierCurveTo(-size * 0.8, size * 0.6, -size * 0.85, -size * 0.65, 0, -size);
  ctx.fill();
}

function drawLantern(ctx: CanvasRenderingContext2D, size: number, color: string, char: string) {
  // Glow halo
  const grad = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 1.9);
  grad.addColorStop(0, "rgba(255, 210, 120, 0.55)");
  grad.addColorStop(1, "rgba(255, 160, 60, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Lantern body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-size * 0.72, -size, size * 1.44, size * 2, size * 0.55);
  ctx.fill();

  // Top & bottom rims
  ctx.fillStyle = "#5c2a1d";
  ctx.fillRect(-size * 0.44, -size * 1.12, size * 0.88, size * 0.2);
  ctx.fillRect(-size * 0.4, size * 0.92, size * 0.8, size * 0.18);

  // Kanji blessing
  ctx.fillStyle = "rgba(84, 24, 14, 0.78)";
  ctx.font = `700 ${Math.round(size * 0.82)}px "Noto Sans JP", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(char, 0, 1);
}

/**
 * Full-screen interactive Japanese celebration overlay supporting 5 distinct 60fps Canvas effects
 * (Hanabi Fireworks, Sakura Storm, Confetti Cannons, Blessing Lanterns, Golden Meteor Shower).
 */
export function CelebrationOverlay({
  payload,
  onClose,
}: {
  payload: CelebrationPayload | null;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeStyle, setActiveStyle] = useState<CelebrationStyle>(payload?.style ?? "hanabi");
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!payload) return;
    setActiveStyle(payload.style);
    if (!muted) playCelebrationFanfare(payload.style);
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [payload, onClose]);

  useEffect(() => {
    if (!payload) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles: Particle[] = [];

    const spawnHanabiBurst = (cx: number, cy: number) => {
      const mainColor = PALETTE_HANABI[Math.floor(Math.random() * PALETTE_HANABI.length)];
      const innerColor = PALETTE_HANABI[Math.floor(Math.random() * PALETTE_HANABI.length)];
      const count = 56;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const speed = (i % 2 === 0 ? 4.4 : 2.5) + Math.random() * 2.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: i % 2 === 0 ? 3.5 : 2.3,
          color: i % 2 === 0 ? mainColor : innerColor,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.008,
          rot: 0,
          vrot: 0,
          shape: "dot",
          swayPhase: 0,
          swayAmp: 0,
        });
      }
    };

    const spawnConfettiCannon = (fromLeft: boolean) => {
      const startX = fromLeft ? 20 : width - 20;
      const startY = height - 20;
      for (let i = 0; i < 65; i++) {
        const baseAngle = fromLeft ? -Math.PI * 0.28 : -Math.PI * 0.72;
        const angle = baseAngle + (Math.random() - 0.5) * 0.65;
        const speed = 9 + Math.random() * 10;
        particles.push({
          x: startX,
          y: startY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 7 + Math.random() * 7,
          color: PALETTE_CONFETTI[Math.floor(Math.random() * PALETTE_CONFETTI.length)],
          alpha: 1,
          decay: 0.0045 + Math.random() * 0.004,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.24,
          shape: i % 5 === 0 ? "star" : "rect",
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.4 + Math.random() * 0.8,
        });
      }
    };

    const seedInitial = () => {
      particles.length = 0;
      if (activeStyle === "hanabi") {
        spawnHanabiBurst(width * 0.26, height * 0.28);
        spawnHanabiBurst(width * 0.74, height * 0.24);
        spawnHanabiBurst(width * 0.5, height * 0.18);
      } else if (activeStyle === "sakura_storm") {
        for (let i = 0; i < 110; i++) {
          particles.push({
            x: Math.random() * width,
            y: Math.random() * height - height * 0.3,
            vx: -1.6 - Math.random() * 2.4,
            vy: 1.5 + Math.random() * 2.5,
            size: 6 + Math.random() * 7,
            color: PALETTE_SAKURA[Math.floor(Math.random() * PALETTE_SAKURA.length)],
            alpha: 0.85 + Math.random() * 0.15,
            decay: 0.001,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.08,
            shape: i % 8 === 0 ? "star" : "petal",
            swayPhase: Math.random() * Math.PI * 2,
            swayAmp: 1.4 + Math.random() * 1.5,
          });
        }
      } else if (activeStyle === "confetti_burst") {
        spawnConfettiCannon(true);
        spawnConfettiCannon(false);
      } else if (activeStyle === "lantern_sky") {
        for (let i = 0; i < 24; i++) {
          particles.push({
            x: width * 0.08 + Math.random() * width * 0.84,
            y: height * 0.25 + Math.random() * height * 0.95,
            vx: (Math.random() - 0.5) * 0.35,
            vy: -0.7 - Math.random() * 0.95,
            size: 16 + Math.random() * 11,
            color: PALETTE_LANTERN[Math.floor(Math.random() * PALETTE_LANTERN.length)],
            alpha: 0.92,
            decay: 0.0005,
            rot: (Math.random() - 0.5) * 0.12,
            vrot: 0,
            shape: "lantern",
            swayPhase: Math.random() * Math.PI * 2,
            swayAmp: 0.6 + Math.random() * 0.6,
            char: LANTERN_SEALS[i % LANTERN_SEALS.length],
          });
        }
        for (let i = 0; i < 55; i++) {
          particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: 0,
            vy: -0.25 - Math.random() * 0.4,
            size: 2 + Math.random() * 2.5,
            color: "#ffeaa7",
            alpha: 0.75,
            decay: 0.001,
            rot: 0,
            vrot: 0,
            shape: "dot",
            swayPhase: Math.random() * Math.PI * 2,
            swayAmp: 0.25,
          });
        }
      } else if (activeStyle === "golden_stars") {
        for (let i = 0; i < 85; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 2.5 + Math.random() * 7;
          particles.push({
            x: width * 0.5,
            y: height * 0.45,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 5 + Math.random() * 7,
            color: i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? "#ffd166" : "#ff9f43",
            alpha: 1,
            decay: 0.006 + Math.random() * 0.005,
            rot: Math.random() * Math.PI,
            vrot: (Math.random() - 0.5) * 0.15,
            shape: "star",
            swayPhase: 0,
            swayAmp: 0,
          });
        }
      }
    };

    seedInitial();
    let frame = 0;

    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      // Periodic extra bursts to keep the celebration lively
      if (!reducedMotion) {
        if (activeStyle === "hanabi" && frame % 46 === 0) {
          spawnHanabiBurst(width * (0.15 + Math.random() * 0.7), height * (0.14 + Math.random() * 0.38));
        } else if (activeStyle === "confetti_burst" && frame % 120 === 0) {
          spawnConfettiCannon(frame % 240 === 0);
        } else if (activeStyle === "golden_stars" && frame % 28 === 0) {
          // Shooting star meteor
          particles.push({
            x: Math.random() * width * 0.8 + width * 0.2,
            y: -10,
            vx: -10 - Math.random() * 6,
            vy: 6 + Math.random() * 4,
            size: 16 + Math.random() * 14,
            color: "#ffd166",
            alpha: 1,
            decay: 0.018,
            rot: 0,
            vrot: 0,
            shape: "streak",
            swayPhase: 0,
            swayAmp: 0,
          });
          // Twinkling burst
          const bx = width * (0.15 + Math.random() * 0.7);
          const by = height * (0.15 + Math.random() * 0.55);
          for (let j = 0; j < 18; j++) {
            const a = (Math.PI * 2 * j) / 18;
            particles.push({
              x: bx,
              y: by,
              vx: Math.cos(a) * (1.8 + Math.random() * 2.5),
              vy: Math.sin(a) * (1.8 + Math.random() * 2.5),
              size: 4 + Math.random() * 4,
              color: j % 2 === 0 ? "#ffd166" : "#fff6cc",
              alpha: 1,
              decay: 0.016,
              rot: a,
              vrot: 0.1,
              shape: "star",
              swayPhase: 0,
              swayAmp: 0,
            });
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.swayPhase += 0.04;

        if (activeStyle === "hanabi") {
          p.vx *= 0.975;
          p.vy = p.vy * 0.975 + 0.065;
          p.x += p.vx;
          p.y += p.vy;
          p.alpha -= p.decay;
        } else if (activeStyle === "sakura_storm") {
          p.x += p.vx + Math.sin(p.swayPhase) * p.swayAmp;
          p.y += p.vy;
          p.rot += p.vrot;
          if (p.y > height + 30) { p.y = -20; p.x = Math.random() * width; }
          if (p.x < -30) p.x = width + 20;
        } else if (activeStyle === "confetti_burst") {
          p.vx *= 0.985;
          p.vy += 0.18;
          p.x += p.vx + Math.sin(p.swayPhase) * p.swayAmp;
          p.y += p.vy;
          p.rot += p.vrot;
          p.alpha -= p.decay;
        } else if (activeStyle === "lantern_sky") {
          p.x += p.vx + Math.sin(p.swayPhase * 0.6) * p.swayAmp;
          p.y += p.vy;
          if (p.y < -60) { p.y = height + 40; p.x = width * 0.08 + Math.random() * width * 0.84; }
        } else {
          p.x += p.vx;
          p.y += p.vy;
          if (p.shape === "star") { p.vx *= 0.98; p.vy *= 0.98; }
          p.rot += p.vrot;
          p.alpha -= p.decay;
        }

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);

        if (p.shape === "dot") {
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = activeStyle === "hanabi" ? 12 : 6;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "petal") {
          ctx.fillStyle = p.color;
          drawSakuraPetal(ctx, p.size);
        } else if (p.shape === "rect") {
          ctx.fillStyle = p.color;
          const flipScale = Math.cos(p.swayPhase * 2);
          ctx.scale(1, Math.max(0.25, Math.abs(flipScale)));
          ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
        } else if (p.shape === "star") {
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 10;
          drawStar(ctx, p.size);
        } else if (p.shape === "lantern") {
          drawLantern(ctx, p.size, p.color, p.char || "祝");
        } else if (p.shape === "streak") {
          const grad = ctx.createLinearGradient(0, 0, -p.vx * 6, -p.vy * 6);
          grad.addColorStop(0, "#ffffff");
          grad.addColorStop(0.35, "#ffd166");
          grad.addColorStop(1, "rgba(255, 209, 102, 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-p.vx * 6, -p.vy * 6);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [payload, activeStyle]);

  if (!payload) return null;

  return (
    <div
      className={`celebration-backdrop celebration-backdrop--${activeStyle}`}
      role="dialog"
      aria-modal="true"
      aria-label="Chúc mừng hoàn thành"
      onClick={onClose}
    >
      <canvas ref={canvasRef} className="celebration-canvas" aria-hidden="true" />

      <div className="celebration-card" onClick={(e) => e.stopPropagation()}>
        {/* Top controls: Sound toggle + Close X */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", marginBottom: 4 }}>
          <button
            type="button"
            className={`icon-btn icon-btn--sm ${muted ? "" : "active"}`}
            title={muted ? "Bật âm thanh chúc mừng" : "Tắt âm thanh chúc mừng"}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (!next) playCelebrationFanfare(activeStyle);
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {muted ? (
                <>
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </>
              ) : (
                <>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </>
              )}
            </svg>
          </button>

          <button type="button" className="modal-close-btn" title="Đóng (Esc)" aria-label="Đóng" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Radiant Emblem Seal */}
        <div className="celebration-emblem">
          <span className="jp">{payload.seal || "祝"}</span>
        </div>

        <div className="eyebrow" style={{ color: "var(--accent-text)", marginTop: 10 }}>{payload.eyebrow}</div>
        <h2 className="celebration-title">{payload.title}</h2>
        <p className="celebration-sub">{payload.subtitle}</p>

        {/* Reward Badges: XP + New Tier Unlocked */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 12 }}>
          {payload.xpEarned && payload.xpEarned > 0 && (
            <span className="celebration-reward-pill celebration-reward-pill--xp">
              +{payload.xpEarned} XP Võ đường
            </span>
          )}
          {payload.newlyUnlockedTier && (
            <span className="celebration-reward-pill celebration-reward-pill--tier">
              ★ Mở khóa Cấp độ {payload.newlyUnlockedTier}!
            </span>
          )}
        </div>

        {/* Newly Unlocked Milestones */}
        {payload.milestones && payload.milestones.length > 0 && (
          <div className="celebration-milestones">
            <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 6 }}>
              MỐC MỚI HOÀN THÀNH
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              {payload.milestones.map((m) => (
                <div key={m.id} className="celebration-milestone-row">
                  <span className="hanko-chip" style={{ width: 32, height: 32, fontSize: 13 }}>{m.seal}</span>
                  <div style={{ textAlign: "left", flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5 }}>{m.title}</div>
                    <div style={{ fontSize: 12, color: "var(--secondary)" }}>{m.desc}</div>
                  </div>
                  <span className="badge badge-success">+{m.xpBonus} XP</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Style Switcher — lets user enjoy all 5 celebration effects */}
        <div className="celebration-style-bar" role="group" aria-label="Đổi hiệu ứng chúc mừng">
          {STYLE_LABELS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`celebration-style-chip ${activeStyle === s.id ? "active" : ""}`}
              onClick={() => {
                setActiveStyle(s.id);
                if (!muted) playCelebrationFanfare(s.id);
              }}
            >
              <span className="jp" style={{ fontSize: 11 }}>{s.kanji}</span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
          {payload.secondaryLabel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onClose();
                payload.onSecondary?.();
              }}
            >
              {payload.secondaryLabel}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose();
              payload.onPrimary?.();
            }}
          >
            {payload.primaryLabel || "Tiếp tục chinh phục →"}
          </button>
        </div>
      </div>
    </div>
  );
}
