import { AudioButton } from "../../../components/AudioButton";
import type { Quiz10Question } from "../../../types";

interface Props {
  question: Quiz10Question;
  index: number;
  total: number;
  choice: number | null;
  tier: number;
  tierName: string;
  hideReading: boolean;
  questionTimeLimit: number;
  qTimer: number;
  onAnswer: (idx: number) => void;
  onNext: () => void;
}

export function Quiz10Stage({
  question,
  index,
  total,
  choice,
  tier,
  tierName,
  hideReading,
  questionTimeLimit,
  qTimer,
  onAnswer,
  onNext,
}: Props) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div
        className={`card quiz-prompt-box ${choice === null ? "" : choice === question.correctIndex ? "is-correct" : "is-wrong"}`}
        style={{ textAlign: "center", padding: "30px 20px" }}
      >
        <div style={{ display: "flex", justifyContent: "center", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span className="eyebrow">CÂU {index + 1}/{total} · {question.level}</span>
          {questionTimeLimit > 0 && <span className="badge badge-warn">{qTimer}s</span>}
          <AudioButton text={question.reading || question.word} ariaLabel={`Nghe phát âm ${question.word}`} />
        </div>
        <div className="jp" style={{ fontSize: 48, fontWeight: 700, marginTop: 8 }}>{question.word}</div>
        {(!hideReading || choice !== null) ? (
          <div className="jp" style={{ fontSize: 15, color: "var(--muted)", marginTop: 4 }}>
            {question.reading} {tier === 1 && question.romaji ? `· ${question.romaji}` : ""}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
            Chế độ {tierName}: ẩn phiên âm — bấm loa nếu cần nghe!
          </div>
        )}
      </div>

      <div className="grid-2">
        {question.options.map((opt, idx) => {
          const isPicked = choice === idx;
          const isRight = choice !== null && idx === question.correctIndex;
          const isWrong = isPicked && !isRight;
          return (
            <button
              key={idx}
              disabled={choice !== null}
              onClick={() => onAnswer(idx)}
              className={`quiz-opt-btn ${isRight ? "is-correct" : isWrong ? "is-wrong" : ""}`}
            >
              <span className="badge badge-info">{idx + 1}</span>
              <span style={{ flex: 1, fontSize: 16, fontWeight: 600 }}>{opt}</span>
              {isRight && <strong style={{ fontSize: 17 }}>✓</strong>}
              {isWrong && <strong style={{ fontSize: 17 }}>×</strong>}
            </button>
          );
        })}
      </div>

      {choice !== null && (
        <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div>
            {question.exampleJa && <div className="jp" style={{ fontSize: 15, fontWeight: 600 }}>{question.exampleJa}</div>}
            {question.exampleEn && <div style={{ fontSize: 13, color: "var(--secondary)" }}>{question.exampleEn}</div>}
          </div>
          <button className="btn btn-primary" onClick={onNext}>
            {index + 1 >= total ? "Xem kết quả →" : "Câu tiếp theo →"}
          </button>
        </div>
      )}
    </div>
  );
}
