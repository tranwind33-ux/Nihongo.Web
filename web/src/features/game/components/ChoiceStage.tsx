import { AudioButton } from "../../../components/AudioButton";
import type { GamePair } from "../../../types";
import type { ChoiceOption } from "../gameHelpers";

interface Props {
  current: GamePair;
  options: ChoiceOption[];
  answered: boolean;
  isAudioRound: boolean;
  effectiveReverse: boolean;
  hidePromptHint: boolean;
  questionTimeLimit: number;
  qTimer: number;
  onAnswer: (idx: number) => void;
}

export function ChoiceStage({
  current,
  options,
  answered,
  isAudioRound,
  effectiveReverse,
  hidePromptHint,
  questionTimeLimit,
  qTimer,
  onAnswer,
}: Props) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div
        className={`card quiz-prompt-box ${options.some((o) => o.state === "wrong") ? "is-wrong" : options.some((o) => o.state === "correct") ? "is-correct" : ""}`}
        style={{ textAlign: "center", padding: "32px 20px" }}
      >
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="eyebrow">
            {isAudioRound
              ? "THỬ THÁCH NGHE PHÁT ÂM CHỌN NGHĨA (PHÍM 1–4)"
              : effectiveReverse
                ? "ĐẢO CHIỀU · CHỌN TỪ TIẾNG NHẬT ĐÚNG (PHÍM 1–4)"
                : "CHỌN NGHĨA ĐÚNG (PHÍM 1–4)"}
          </span>
          {questionTimeLimit > 0 && <span className="badge badge-warn">{qTimer}s</span>}
        </div>

        {isAudioRound && !answered ? (
          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <AudioButton text={current.hint || current.prompt} size="md" label="Nghe lại từ tiếng Nhật" />
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Chữ Nhật đang ẩn — lắng nghe và chọn nghĩa chuẩn!</span>
          </div>
        ) : (
          <>
            <div className={effectiveReverse ? "" : "jp"} style={{ fontSize: effectiveReverse ? 30 : 48, fontWeight: 700, marginTop: 10 }}>
              {effectiveReverse ? current.answer : current.prompt}
            </div>
            {!hidePromptHint && (effectiveReverse ? current.answerSub : current.hint) && (
              <div className={effectiveReverse ? "" : "jp"} style={{ fontSize: 15, color: "var(--muted)", marginTop: 4 }}>
                {effectiveReverse ? current.answerSub : current.hint}
              </div>
            )}
          </>
        )}
      </div>

      <div className="grid-2">
        {options.map((opt, idx) => (
          <button
            key={opt.pair.id}
            onClick={() => onAnswer(idx)}
            className={`quiz-opt-btn ${opt.state === "correct" ? "is-correct" : opt.state === "wrong" ? "is-wrong" : ""}`}
          >
            <span className="badge badge-info">{idx + 1}</span>
            <div style={{ flex: 1 }}>
              <div className={effectiveReverse ? "jp" : ""} style={{ fontSize: effectiveReverse ? 24 : 16, fontWeight: 600 }}>
                {effectiveReverse ? opt.pair.prompt : opt.pair.answer}
              </div>
              {!hidePromptHint && (effectiveReverse ? opt.pair.hint : opt.pair.answerSub) && (
                <div style={{ fontSize: 12, opacity: opt.state !== "idle" ? 0.9 : 0.7 }}>
                  {effectiveReverse ? opt.pair.hint : opt.pair.answerSub}
                </div>
              )}
            </div>
            {opt.state !== "idle" && (
              <strong style={{ fontSize: 18 }}>
                {opt.state === "correct" ? "✓" : "×"}
              </strong>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
