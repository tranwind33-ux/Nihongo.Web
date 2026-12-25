import { useState } from "react";
import { speakJa } from "../services/speech";

interface AudioButtonProps {
  text: string;
  label?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
}

/** Crisp SVG sound-icon button with animated acoustic waves while speaking Japanese. */
export function AudioButton({ text, label, size = "sm", ariaLabel }: AudioButtonProps) {
  const [speaking, setSpeaking] = useState(false);

  if (!text.trim()) return null;

  return (
    <button
      type="button"
      className={`audio-btn audio-btn--${size} ${speaking ? "is-speaking" : ""} ${label ? "has-label" : ""}`}
      title={ariaLabel || label || `Nghe phát âm: ${text}`}
      aria-label={ariaLabel || label || `Nghe phát âm ${text}`}
      onClick={(e) => {
        e.stopPropagation();
        speakJa(
          text,
          () => setSpeaking(true),
          () => setSpeaking(false)
        );
      }}
    >
      <svg
        className="audio-icon"
        width={size === "md" ? 18 : 16}
        height={size === "md" ? 18 : 16}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fillOpacity="0.16" />
        <path className="wave wave-1" d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path className="wave wave-2" d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}
