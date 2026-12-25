import type { RefObject } from "react";
import type { GamePair } from "../../../types";
import type { GameTopic } from "../gameHelpers";

interface Props {
  current: GamePair;
  topic: GameTopic;
  tierName: string;
  typed: string;
  revealed: string;
  typeFlash: "idle" | "ok" | "err";
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (val: string) => void;
  onSkip: () => void;
}

export function TypeStage({
  current,
  topic,
  tierName,
  typed,
  revealed,
  typeFlash,
  inputRef,
  onChange,
  onSkip,
}: Props) {
  return (
    <div className="card" style={{ textAlign: "center", padding: "44px 24px" }}>
      <div className="eyebrow">DOJO GÕ NHANH · {tierName.toUpperCase()}</div>
      <div className="jp" style={{ fontSize: 56, fontWeight: 700, marginTop: 10 }}>{current.prompt}</div>
      <div style={{ fontSize: 18, color: "var(--secondary)", marginTop: 6 }}>
        {topic === "kana"
          ? current.hint
          : topic === "kanji"
            ? `${current.hint}${current.answerSub ? ` · ${current.answerSub}` : ""}`
            : current.answer}
      </div>
      <div style={{ maxWidth: 420, margin: "22px auto 0" }}>
        <input
          ref={inputRef}
          className="search-input"
          style={{
            textAlign: "center",
            fontSize: 20,
            fontWeight: 600,
            padding: "12px 16px",
            borderWidth: 2,
            borderColor: typeFlash === "ok" ? "var(--success)" : typeFlash === "err" ? "var(--accent)" : "var(--info)",
            background: typeFlash === "ok" ? "var(--success-soft)" : typeFlash === "err" ? "var(--accent-soft)" : "var(--page)",
          }}
          placeholder={topic === "kanji" ? "Gõ Hán Việt hoặc Hiragana…" : "Gõ Romaji hoặc Hiragana…"}
          value={typed}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              onSkip();
            }
          }}
        />
      </div>
      {revealed && <div style={{ color: "var(--accent-text)", fontWeight: 600, marginTop: 12 }}>{revealed}</div>}
      <button className="btn btn-secondary btn-compact" style={{ marginTop: 18 }} onClick={onSkip}>
        Bỏ qua · Tab
      </button>
    </div>
  );
}
