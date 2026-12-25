import type { MatchCard } from "../gameHelpers";

interface Props {
  cards: MatchCard[];
  hideHint: boolean;
  onCardClick: (card: MatchCard) => void;
}

export function MatchBoard({ cards, hideHint, onCardClick }: Props) {
  const sizeClass =
    cards.length >= 20 || cards.length === 10
      ? "match-grid--5"
      : cards.length === 6
        ? "match-grid--3"
        : "";

  return (
    <div className={`match-grid ${sizeClass}`}>
      {cards.map((c) => (
        <button
          key={c.key}
          className={`match-card ${c.state}`}
          disabled={c.state === "matched"}
          onClick={() => onCardClick(c)}
        >
          <div className="match-card-meta">
            <span>{c.isJp ? "NHẬT" : "VIỆT"}</span>
            <span style={{ color: c.state === "matched" ? "var(--success)" : "var(--accent)" }}>
              {c.state === "matched" ? "✓" : c.state === "wrong" ? "×" : ""}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%" }}>
            <div className={c.isJp ? "jp" : ""} style={{ fontSize: c.isJp ? (cards.length >= 16 ? 22 : 26) : 14.5, fontWeight: 700, lineHeight: 1.3 }}>
              {c.isJp ? c.pair.prompt : c.pair.answer}
            </div>
            {!hideHint && (c.isJp ? c.pair.hint : c.pair.answerSub) && (
              <div className={c.isJp ? "jp" : ""} style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                {c.isJp ? c.pair.hint : c.pair.answerSub}
              </div>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}
