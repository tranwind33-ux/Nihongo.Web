export type AtmosphereEffect = "none" | "sakura" | "momiji" | "snow" | "fireflies" | "rain" | "animals";

/** Lightweight, non-intrusive Japanese seasonal & anime atmospheric particle layer. */
export function AtmosphereLayer({ effect }: { effect: AtmosphereEffect }) {
  if (effect === "none") return null;

  if (effect === "animals") {
    return (
      <div className="sakura-layer" aria-hidden="true">
        {/* Fluttering butterflies */}
        <svg className="fx-butterfly fx-butterfly-1" width="24" height="20" viewBox="0 0 24 20">
          <ellipse cx="7" cy="8" rx="6" ry="5" fill="#FBBF24" opacity="0.85" />
          <ellipse cx="17" cy="8" rx="6" ry="5" fill="#FBBF24" opacity="0.85" />
          <ellipse cx="8" cy="14" rx="4" ry="3.5" fill="#F59E0B" opacity="0.85" />
          <ellipse cx="16" cy="14" rx="4" ry="3.5" fill="#F59E0B" opacity="0.85" />
          <rect x="11" y="4" width="2" height="12" rx="1" fill="#78350F" />
        </svg>
        <svg className="fx-butterfly fx-butterfly-2" width="20" height="18" viewBox="0 0 24 20">
          <ellipse cx="7" cy="8" rx="6" ry="5" fill="#F472B6" opacity="0.8" />
          <ellipse cx="17" cy="8" rx="6" ry="5" fill="#F472B6" opacity="0.8" />
          <ellipse cx="8" cy="14" rx="4" ry="3.5" fill="#FB7185" opacity="0.8" />
          <ellipse cx="16" cy="14" rx="4" ry="3.5" fill="#FB7185" opacity="0.8" />
          <rect x="11" y="4" width="2" height="12" rx="1" fill="#831843" />
        </svg>

        {/* Bottom playful meadow strip */}
        <div className="fx-meadow-stage">
          {/* Playful Shiba Inu trotting & hopping */}
          <svg className="fx-animal fx-shiba" width="54" height="44" viewBox="0 0 54 44">
            {/* Tail */}
            <path d="M8,22 Q2,12 11,11" fill="none" stroke="#D97724" strokeWidth="4.5" strokeLinecap="round" />
            {/* Body */}
            <ellipse cx="24" cy="28" rx="14" ry="9" fill="#E68A3E" />
            <ellipse cx="25" cy="31" rx="10" ry="5" fill="#FFF7EB" />
            {/* Legs */}
            <rect x="14" y="33" width="4" height="8" rx="2" fill="#D97724" />
            <rect x="30" y="33" width="4" height="8" rx="2" fill="#D97724" />
            {/* Head + Ears */}
            <polygon points="31,13 35,3 39,13" fill="#D97724" />
            <polygon points="41,13 46,4 48,14" fill="#D97724" />
            <circle cx="40" cy="18" r="9.5" fill="#E68A3E" />
            <ellipse cx="42" cy="21" rx="6.5" ry="5.5" fill="#FFF7EB" />
            {/* Happy eyes & nose */}
            <circle cx="38" cy="17" r="1.4" fill="#222" />
            <circle cx="45" cy="17" r="1.4" fill="#222" />
            <circle cx="42.5" cy="20" r="1.5" fill="#222" />
            <circle cx="36" cy="20" r="1.8" fill="#F48FB1" opacity="0.6" />
          </svg>

          {/* Bouncing White Bunny */}
          <svg className="fx-animal fx-bunny" width="42" height="44" viewBox="0 0 42 44">
            <ellipse cx="16" cy="10" rx="3.2" ry="9" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" transform="rotate(-10 16 10)" />
            <ellipse cx="24" cy="10" rx="3.2" ry="9" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" transform="rotate(12 24 10)" />
            <ellipse cx="16" cy="10" rx="1.4" ry="5.5" fill="#FBCFE8" transform="rotate(-10 16 10)" />
            <ellipse cx="24" cy="10" rx="1.4" ry="5.5" fill="#FBCFE8" transform="rotate(12 24 10)" />
            <circle cx="9" cy="31" r="4" fill="#FFFFFF" stroke="#E2E8F0" />
            <ellipse cx="21" cy="31" rx="11" ry="8.5" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" />
            <circle cx="22" cy="21" r="8" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" />
            <circle cx="25" cy="20" r="1.3" fill="#222" />
            <circle cx="27" cy="22.5" r="1.6" fill="#F48FB1" opacity="0.7" />
          </svg>

          {/* Calico Cat chasing a rolling ball */}
          <svg className="fx-animal fx-cat" width="52" height="42" viewBox="0 0 52 42">
            <path d="M44,24 Q50,12 43,10" fill="none" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
            <ellipse cx="30" cy="28" rx="13" ry="8.5" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.2" />
            <ellipse cx="33" cy="25" rx="6" ry="4" fill="#F59E0B" opacity="0.85" />
            <ellipse cx="25" cy="27" rx="4.5" ry="3.5" fill="#374151" opacity="0.8" />
            <rect x="20" y="33" width="3.8" height="7" rx="1.8" fill="#FFFFFF" stroke="#E5E7EB" />
            <rect x="35" y="33" width="3.8" height="7" rx="1.8" fill="#FFFFFF" stroke="#E5E7EB" />
            <polygon points="10,14 12,4 18,12" fill="#F59E0B" />
            <polygon points="19,12 24,4 26,14" fill="#374151" />
            <circle cx="18" cy="19" r="8.5" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.2" />
            <circle cx="15" cy="18.5" r="1.3" fill="#222" />
            <circle cx="21" cy="18.5" r="1.3" fill="#222" />
            <polygon points="17,20.5 19,20.5 18,22" fill="#F48FB1" />
          </svg>

          {/* Playful Chick bouncing */}
          <svg className="fx-animal fx-chick" width="32" height="32" viewBox="0 0 32 32">
            <circle cx="16" cy="18" r="10" fill="#FDE047" />
            <ellipse cx="14" cy="19" rx="4.5" ry="3" fill="#FACC15" />
            <polygon points="24,16 30,18 24,20" fill="#F97316" />
            <circle cx="20" cy="15" r="1.4" fill="#222" />
            <line x1="13" y1="27" x2="13" y2="31" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
            <line x1="19" y1="27" x2="19" y2="31" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    );
  }

  if (effect === "rain") {
    const drops = Array.from({ length: 18 }, (_, i) => ({
      left: `${(i * 5.7 + 2) % 98}%`,
      delay: `${(i * 0.37) % 2.4}s`,
      dur: `${1.1 + (i % 4) * 0.22}s`,
    }));
    return (
      <div className="sakura-layer" aria-hidden="true">
        {drops.map((d, i) => (
          <span key={i} className="fx-rain" style={{ left: d.left, animationDelay: d.delay, animationDuration: d.dur }} />
        ))}
      </div>
    );
  }

  if (effect === "fireflies") {
    const orbs = [
      { left: "12%", top: "24%", delay: "0s", dur: "7s", size: 7 },
      { left: "28%", top: "68%", delay: "1.5s", dur: "9s", size: 6 },
      { left: "46%", top: "35%", delay: "3s", dur: "8s", size: 8 },
      { left: "63%", top: "75%", delay: "0.8s", dur: "10s", size: 6 },
      { left: "78%", top: "28%", delay: "2.2s", dur: "7.5s", size: 7 },
      { left: "89%", top: "62%", delay: "4s", dur: "8.5s", size: 6 },
      { left: "35%", top: "16%", delay: "2.8s", dur: "9.5s", size: 5 },
      { left: "72%", top: "48%", delay: "1.1s", dur: "6.8s", size: 7 },
    ];
    return (
      <div className="sakura-layer" aria-hidden="true">
        {orbs.map((o, i) => (
          <span
            key={i}
            className="fx-firefly"
            style={{ left: o.left, top: o.top, width: o.size, height: o.size, animationDelay: o.delay, animationDuration: o.dur }}
          />
        ))}
      </div>
    );
  }

  const items = [
    { left: "5%", delay: "0s", dur: "13s", size: 11 },
    { left: "18%", delay: "2.5s", dur: "16s", size: 9 },
    { left: "32%", delay: "5.2s", dur: "14.5s", size: 12 },
    { left: "47%", delay: "1.4s", dur: "18s", size: 10 },
    { left: "61%", delay: "6.8s", dur: "15s", size: 11 },
    { left: "74%", delay: "3.1s", dur: "17s", size: 9 },
    { left: "86%", delay: "8.2s", dur: "14s", size: 12 },
    { left: "94%", delay: "4.4s", dur: "16.5s", size: 8 },
  ];

  const cls = effect === "momiji" ? "fx-momiji" : effect === "snow" ? "fx-snow" : "sakura-petal";

  return (
    <div className="sakura-layer" aria-hidden="true">
      {items.map((p, idx) => (
        <span
          key={idx}
          className={cls}
          style={{
            left: p.left,
            width: p.size,
            height: effect === "snow" ? p.size : p.size * 0.72,
            animationDelay: p.delay,
            animationDuration: p.dur,
          }}
        />
      ))}
    </div>
  );
}
