import { AudioButton } from "./AudioButton";

interface Props {
  kanjiRemembered: number;
  kanjiTotal: number;
  onStartStudy: () => void;
}

function getJapaneseGreeting() {
  const h = new Date().getHours();
  if (h < 11) return { jp: "おはようございます", romaji: "Ohayou gozaimasu", vi: "Chào buổi sáng — bắt đầu nhẹ nhàng cùng tiếng Nhật nhé!" };
  if (h < 18) return { jp: "こんにちは", romaji: "Konnichiwa", vi: "Chào buổi chiều — duy trì nhịp học mỗi ngày thật đều nhé!" };
  return { jp: "こんばんは", romaji: "Konbanwa", vi: "Chào buổi tối — ôn lại vài chữ Kanji trước khi nghỉ nhé!" };
}

/** Anime-inspired scenic Japanese banner (Mt. Fuji sunset, vermilion Torii gate, drifting sakura). */
export function AnimeHeroBanner({ kanjiRemembered, kanjiTotal, onStartStudy }: Props) {
  const g = getJapaneseGreeting();
  const pct = kanjiTotal > 0 ? Math.round((kanjiRemembered / kanjiTotal) * 100) : 0;

  return (
    <section className="anime-hero">
      <svg
        className="anime-hero-art"
        viewBox="0 0 1100 240"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFF1EB" />
            <stop offset="52%" stopColor="#FCE1E4" />
            <stop offset="100%" stopColor="#DDE8F8" />
          </linearGradient>
          <linearGradient id="fujiGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4A6B9C" />
            <stop offset="100%" stopColor="#264A7A" />
          </linearGradient>
          <radialGradient id="sunGlow" cx="76%" cy="34%" r="28%">
            <stop offset="0%" stopColor="#FF9A8B" stopOpacity="0.82" />
            <stop offset="55%" stopColor="#FFCDD2" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#FFF1EB" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Anime sky & glowing sun */}
        <rect width="1100" height="240" fill="url(#skyGrad)" />
        <circle cx="840" cy="78" r="92" fill="url(#sunGlow)" />
        <circle cx="840" cy="78" r="34" fill="#E86A6A" opacity="0.88" />

        {/* Soft anime clouds */}
        <path d="M580,58 Q610,44 645,56 Q675,46 705,60 L580,60 Z" fill="#FFFFFF" opacity="0.72" />
        <path d="M900,52 Q930,38 965,50 Q995,40 1030,54 L900,54 Z" fill="#FFFFFF" opacity="0.65" />

        {/* Distant mountain mist */}
        <path d="M540,240 L670,152 L790,240 Z" fill="#9BB3D3" opacity="0.35" />

        {/* Mt. Fuji silhouette + snow cap */}
        <path d="M635,240 L790,94 L835,94 L995,240 Z" fill="url(#fujiGrad)" opacity="0.88" />
        <path d="M790,94 L835,94 L863,121 L843,116 L828,126 L812,115 L796,125 L781,115 L762,121 Z" fill="#FFFFFF" opacity="0.95" />

        {/* Lake reflection */}
        <rect x="600" y="218" width="500" height="22" fill="#264A7A" opacity="0.16" />

        {/* Vermilion Torii gate on right */}
        <g transform="translate(948, 128)" fill="#C94A4A">
          <path d="M-8,6 Q48,-4 104,6 L100,15 Q48,7 -4,15 Z" />
          <rect x="6" y="24" width="84" height="7" rx="2" />
          <rect x="16" y="12" width="9" height="96" rx="2" />
          <rect x="71" y="12" width="9" height="96" rx="2" />
          <rect x="44" y="13" width="8" height="14" rx="1" />
        </g>

        {/* Sakura branch silhouette + blossoms */}
        <path d="M1100,22 Q1035,44 982,78 Q946,100 912,110" fill="none" stroke="#6E3B42" strokeWidth="3.5" strokeLinecap="round" opacity="0.45" />
        <g fill="#F48FB1" opacity="0.8">
          <circle cx="988" cy="72" r="9" />
          <circle cx="1015" cy="56" r="11" />
          <circle cx="1044" cy="40" r="10" />
          <circle cx="952" cy="96" r="8" />
          <circle cx="924" cy="108" r="7" />
          <circle cx="1072" cy="28" r="12" />
        </g>
        <g fill="#FFFFFF" opacity="0.72">
          <circle cx="988" cy="72" r="3" />
          <circle cx="1015" cy="56" r="3.5" />
          <circle cx="1044" cy="40" r="3" />
        </g>

        {/* Floating sakura petals */}
        <g fill="#F08AA8" opacity="0.7">
          <ellipse cx="695" cy="84" rx="6" ry="3.2" transform="rotate(-25 695 84)" />
          <ellipse cx="748" cy="138" rx="5" ry="2.6" transform="rotate(28 748 138)" />
          <ellipse cx="892" cy="146" rx="5.5" ry="2.8" transform="rotate(-18 892 146)" />
          <ellipse cx="624" cy="128" rx="4.5" ry="2.3" transform="rotate(42 624 128)" />
        </g>
      </svg>

      <div className="anime-hero-content">
        <div className="anime-hero-kicker">
          <span className="hanko-chip">日本語</span>
          <span className="jp" style={{ fontWeight: 700, fontSize: 15, color: "var(--accent-text)" }}>{g.jp}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>· {g.romaji}</span>
          <AudioButton text={g.jp} ariaLabel={`Nghe lời chào ${g.jp}`} />
        </div>
        <h1 className="anime-hero-title">Nihongo Studio</h1>
        <p className="anime-hero-sub">{g.vi}</p>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
          <button className="btn btn-primary" onClick={onStartStudy}>
            Tiếp tục học Kanji →
          </button>
          <span className="badge badge-info">
            Kanji đã nhớ: {kanjiRemembered}/{kanjiTotal} ({pct}%)
          </span>
        </div>
      </div>
    </section>
  );
}
