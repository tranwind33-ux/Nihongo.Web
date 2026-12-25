import { type ReactNode } from "react";
import { AudioButton } from "./AudioButton";
import { JpText } from "./JpText";

export interface Flashcard3DProps {
  /** Changing this key triggers a smooth deck slide-in transition for the next card. */
  cardKey: string;
  flipped: boolean;
  onToggleFlip: () => void;
  badge?: string;
  frontMain: string;
  frontSub?: string;
  speakText?: string;
  backEyebrow?: string;
  backReading?: string;
  backMeaning: string;
  backExtra?: ReactNode;
  watermark?: string;
  onKanjiClick?: (ch: string) => void;
  minHeight?: number;
}

/**
 * Tactile 3D perspective-flipping Japanese flashcard with stacked deck depth,
 * sheen sweep, distinct front/back faces, and non-flipping audio control.
 */
export function Flashcard3D({
  cardKey,
  flipped,
  onToggleFlip,
  badge,
  frontMain,
  frontSub,
  speakText,
  backEyebrow,
  backReading,
  backMeaning,
  backExtra,
  watermark = "語",
  onKanjiClick,
  minHeight = 290,
}: Flashcard3DProps) {
  const promptLen = [...frontMain].length;
  const frontFontSize = promptLen <= 1 ? 74 : promptLen <= 4 ? 52 : promptLen <= 9 ? 36 : 24;

  return (
    <div className="fc3d-deck-wrap">
      <div className="fc3d-stack-layer fc3d-stack-layer--2" aria-hidden="true" />
      <div className="fc3d-stack-layer fc3d-stack-layer--1" aria-hidden="true" />

      <div key={cardKey} className="fc3d-scene">
        <div
          className={`fc3d-card ${flipped ? "is-flipped" : ""}`}
          style={{ minHeight }}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? "Mặt sau flashcard — nhấn để lật lại mặt trước" : "Mặt trước flashcard — nhấn để lật xem đáp án"}
          onClick={onToggleFlip}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              onToggleFlip();
            }
          }}
        >
          {/* FRONT FACE */}
          <div className="fc3d-face fc3d-face--front" style={{ minHeight }}>
            <div className="fc3d-ribbon fc3d-ribbon--front" aria-hidden="true" />
            <span className="fc3d-watermark jp" aria-hidden="true">{watermark}</span>

            <div className="fc3d-top-row">
              {badge ? <span className="badge badge-info">{badge}</span> : <span />}
              <div onClick={(e) => e.stopPropagation()}>
                <AudioButton
                  text={speakText || frontMain}
                  size="md"
                  ariaLabel={`Nghe phát âm ${frontMain}`}
                />
              </div>
            </div>

            <div className="fc3d-center">
              <div className="jp fc3d-front-main" style={{ fontSize: frontFontSize }}>
                {frontMain}
              </div>
              {frontSub && <div className="jp fc3d-front-sub">{frontSub}</div>}
            </div>
          </div>

          {/* BACK FACE */}
          <div className="fc3d-face fc3d-face--back" style={{ minHeight }}>
            <div className="fc3d-ribbon fc3d-ribbon--back" aria-hidden="true" />

            <div className="fc3d-top-row">
              <div
                style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
                onClick={(e) => { if (onKanjiClick) e.stopPropagation(); }}
              >
                <span className="jp fc3d-back-mini-jp">
                  {onKanjiClick ? <JpText text={frontMain} onKanjiClick={onKanjiClick} /> : frontMain}
                </span>
                {badge && <span className="badge badge-success">{badge}</span>}
              </div>
              <div onClick={(e) => e.stopPropagation()}>
                <AudioButton
                  text={speakText || frontMain}
                  size="sm"
                  ariaLabel={`Nghe lại ${frontMain}`}
                />
              </div>
            </div>

            <div className="fc3d-center fc3d-center--back">
              {backEyebrow && <div className="fc3d-back-eyebrow">{backEyebrow}</div>}
              {backReading && backReading !== frontMain && (
                <div className="jp fc3d-back-reading">{backReading}</div>
              )}
              <div className="fc3d-back-meaning">{backMeaning}</div>
              {backExtra && <div className="fc3d-back-extra">{backExtra}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
