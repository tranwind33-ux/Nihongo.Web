import { useEffect, useMemo, useState } from "react";
import { AudioButton } from "../../../components/AudioButton";
import { FuriganaWord } from "../../../components/FuriganaWord";
import { RubySentence } from "../../../components/RubySentence";
import {
  buildClauseDiagram,
  buildGrammarMiniQuiz,
  condenseGrammarNote,
  detectRelatedConjugation,
  findPatternSpanInSentence,
  localizeFormulaToken,
  parseFormulaLines,
  type GrammarPeerItem,
  type RelatedConjugationHint,
} from "../../../services/grammarNoteUtils";
import type { ExampleItem } from "../../../types";

interface Props {
  itemKey: string;
  pattern: string;
  reading: string;
  romaji: string;
  badge: string;
  complexityTier?: string;
  meaning: string;
  meaningEn: string;
  formation?: string | null;
  notes?: string | null;
  examples: ExampleItem[];
  peers: GrammarPeerItem[];
  showFurigana: boolean;
  canFlashcard: boolean;
  canGame: boolean;
  onKanjiClick: (ch: string) => void;
  onOpenFlashcard: () => void;
  onOpenGame: () => void;
  onJumpToConjugation: (hint: RelatedConjugationHint) => void;
}

export function GrammarDetailView({
  itemKey,
  pattern,
  reading,
  romaji,
  badge,
  complexityTier,
  meaning,
  meaningEn,
  formation,
  notes,
  examples,
  peers,
  showFurigana,
  canFlashcard,
  canGame,
  onKanjiClick,
  onOpenFlashcard,
  onOpenGame,
  onJumpToConjugation,
}: Props) {
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [quizSeed, setQuizSeed] = useState(0);
  const [pickedOpt, setPickedOpt] = useState<string | null>(null);
  const [wrongOpts, setWrongOpts] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setNoteExpanded(false);
    setQuizSeed(0);
    setPickedOpt(null);
    setWrongOpts(new Set());
  }, [itemKey]);

  const formulaLines = useMemo(() => parseFormulaLines(formation), [formation]);
  const condensedNote = useMemo(() => condenseGrammarNote(notes, meaning), [notes, meaning]);
  const relatedConj = useMemo(
    () => detectRelatedConjugation(pattern, formation || ""),
    [pattern, formation]
  );
  const diagram = useMemo(
    () => buildClauseDiagram(pattern, formation, meaning, examples),
    [pattern, formation, meaning, examples]
  );
  const miniQuiz = useMemo(
    () => buildGrammarMiniQuiz(pattern, meaning, examples, peers, quizSeed),
    [pattern, meaning, examples, peers, quizSeed]
  );

  const solved = Boolean(miniQuiz && pickedOpt === miniQuiz.correctOption);

  function handlePickOption(opt: string) {
    if (!miniQuiz || solved) return;
    setPickedOpt(opt);
    if (opt !== miniQuiz.correctOption) {
      setWrongOpts((prev) => new Set(prev).add(opt));
    }
  }

  function handleNextMiniQuestion() {
    setQuizSeed((s) => s + 1);
    setPickedOpt(null);
    setWrongOpts(new Set());
  }

  return (
    <div className="card grammar-t3-card">
      {/* TIER 1: Unified Header Bar (Coral Pattern Seal + Green Meaning + Action Cluster) */}
      <div className="grammar-t3-header">
        <div className="grammar-t3-title-group">
          <div className="grammar-t3-seal">
            <span className="grammar-t3-seal-badge">{badge}</span>
            <div className="grammar-t3-seal-pattern">
              <FuriganaWord
                word={pattern}
                reading={reading}
                showFurigana={showFurigana}
                onKanjiClick={onKanjiClick}
                uniformHeight={false}
              />
            </div>
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="grammar-t3-meaning">{meaning}</div>
            {(romaji || meaningEn) && (
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>
                {[romaji, meaningEn].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }} role="toolbar" aria-label="Luyện ngữ pháp">
          {examples[0] && <AudioButton text={examples[0].japanese} size="md" ariaLabel="Nghe ví dụ tiêu biểu" />}
          <button
            type="button"
            className="icon-btn"
            disabled={!canFlashcard}
            title="Flashcard các mẫu ngữ pháp này"
            aria-label="Flashcard ngữ pháp"
            onClick={onOpenFlashcard}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="7" y="6" width="14" height="15" rx="2" />
              <path d="M17 6V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!canGame}
            title="Mở trò chơi Dojo với ngữ pháp đang học"
            aria-label="Chơi trò chơi ngữ pháp đang học"
            onClick={onOpenGame}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="12" rx="4" />
              <line x1="6" y1="13" x2="10" y2="13" />
              <line x1="8" y1="11" x2="8" y2="15" />
              <circle cx="15.5" cy="12" r="1" fill="currentColor" />
              <circle cx="18" cy="14" r="1" fill="currentColor" />
            </svg>
          </button>
        </div>
      </div>

      {/* TIER 2: Visual 2-Clause / Structure Flow Diagram + Concise Yellow Tip */}
      <div className="grammar-t3-diagram">
        <div className="grammar-t3-diagram-head">
          <span className="eyebrow">
            {diagram.kind === "two-clause"
              ? "Sơ đồ tách 2 vế câu · Nhìn nhanh hiểu ngay cách nối"
              : "Sơ đồ cấu trúc · Nhìn nhanh hiểu ngay cách ghép"}
          </span>

          {formulaLines.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {formulaLines[0].tokens.map((tok, idx) => {
                const isLast = idx === formulaLines[0].tokens.length - 1 && formulaLines[0].tokens.length > 1;
                return (
                  <span key={idx} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    {idx > 0 && <strong style={{ color: "var(--info)", fontSize: 12 }}>+</strong>}
                    <span className={`jp grammar-token ${isLast ? "grammar-token--pattern" : ""}`} style={{ fontSize: 12, padding: "2px 8px" }}>
                      {localizeFormulaToken(tok)}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="grammar-clause-flow">
          {/* Left Blue Node */}
          <div className="grammar-clause-box tone-blue">
            <div className="grammar-clause-label" style={{ color: "var(--info)" }}>
              {diagram.leftTitle}
            </div>
            {diagram.leftExampleText ? (
              <div className="jp grammar-clause-main">
                <RubySentence
                  text={diagram.leftExampleText}
                  ruby={diagram.leftExampleRuby}
                  showFurigana={showFurigana}
                  onKanjiClick={onKanjiClick}
                />
              </div>
            ) : (
              <div className="grammar-clause-main" style={{ fontSize: 14 }}>
                {diagram.leftFormulaTokens.join(" + ")}
              </div>
            )}
            <div className="grammar-clause-sub">{diagram.leftFormulaTokens.join(" + ")}</div>
          </div>

          {/* Center Coral Connector Pill */}
          <div className="grammar-clause-bridge" aria-hidden="true">
            <span className="grammar-clause-line" />
            <span className="jp grammar-clause-pill">{diagram.connector}</span>
            <span className="grammar-clause-line" />
          </div>

          {/* Right Green Node */}
          <div className="grammar-clause-box tone-green">
            <div className="grammar-clause-label" style={{ color: "var(--success)" }}>
              {diagram.rightTitle}
            </div>
            {diagram.kind === "two-clause" ? (
              <div className="jp grammar-clause-main">
                <RubySentence
                  text={diagram.rightExampleText}
                  ruby={diagram.rightExampleRuby}
                  showFurigana={showFurigana}
                  onKanjiClick={onKanjiClick}
                />
              </div>
            ) : (
              <div className="grammar-clause-main" style={{ color: "var(--success)", fontSize: 15 }}>
                {diagram.rightExampleText}
              </div>
            )}
            {diagram.rightMeaning && (
              <div className="grammar-clause-sub" style={{ color: "var(--success)" }}>
                {diagram.rightMeaning}
              </div>
            )}
          </div>
        </div>

        {/* Extra formula variants if pattern has multiple lines */}
        {formulaLines.length > 1 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {formulaLines.slice(1).map((line, lIdx) => (
              <span
                key={lIdx}
                className="jp"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "3px 10px",
                  borderRadius: 8,
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  color: "var(--secondary)",
                }}
              >
                {line.tokens.map(localizeFormulaToken).join(" + ")}
              </span>
            ))}
          </div>
        )}

        {/* Concise Yellow Tip Strip + Contextual Jump to Conjugation Tree */}
        {(condensedNote.short || relatedConj) && (
          <div className="mnemonic-strip" style={{ marginTop: 10, justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ whiteSpace: noteExpanded ? "pre-wrap" : "normal", flex: 1, minWidth: 200 }}>
              {condensedNote.short ? (
                <>
                  <strong style={{ color: "var(--warn)" }}>Lưu ý: </strong>
                  {noteExpanded ? condensedNote.full : condensedNote.short}
                </>
              ) : (
                <span>Bấm nút bên phải để ôn nhanh sơ đồ chia thể dùng cho mẫu này.</span>
              )}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
              {condensedNote.hasMore && (
                <button
                  type="button"
                  className="btn-link"
                  style={{ padding: "2px 6px", fontSize: 11.5 }}
                  onClick={() => setNoteExpanded((v) => !v)}
                >
                  {noteExpanded ? "Thu gọn" : "Xem thêm"}
                </button>
              )}
              {relatedConj && (
                <button
                  type="button"
                  className="btn-link"
                  style={{ padding: "2px 8px", fontSize: 12, fontWeight: 700 }}
                  onClick={() => onJumpToConjugation(relatedConj)}
                >
                  {relatedConj.label} →
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* TIER 3: Spacious 2-Column Examples Grid (odd final card spans full width cleanly) */}
      {examples.length > 0 && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="eyebrow">Ví dụ thực tế ({examples.length})</span>
              {complexityTier === "complex" ? (
                <span className="badge badge-danger" style={{ fontSize: 11 }}>
                  Phức tạp · Phân tách rạch ròi
                </span>
              ) : complexityTier === "medium" ? (
                <span className="badge badge-info" style={{ fontSize: 11 }}>
                  Đa dạng cách ghép
                </span>
              ) : (
                <span className="badge badge-success" style={{ fontSize: 11 }}>
                  Cơ bản
                </span>
              )}
            </div>
            <span style={{ fontSize: 11, color: "var(--muted)" }}>Rê chuột vào Kanji để xem từ ghép đang gắn</span>
          </div>
          <div className="grammar-examples-grid--2col">
            {examples.map((ex, idx) => {
              const span = findPatternSpanInSentence(ex.japanese, pattern);
              const isOddLast = examples.length > 1 && examples.length % 2 === 1 && idx === examples.length - 1;
              const toneClass = ["tone-blue", "tone-coral", "tone-green", "tone-purple", "tone-warn"][idx % 5];
              const numGlyph = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"][idx] ?? `${idx + 1}.`;
              return (
                <div key={idx} className={`grammar-example-tile ${isOddLast ? "is-wide-span" : ""}`}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {ex.label && (
                      <div style={{ marginBottom: 5 }}>
                        <span className={`grammar-example-tag ${toneClass}`}>
                          <span>{numGlyph}</span>
                          <span>{ex.label}</span>
                        </span>
                      </div>
                    )}
                    <div style={{ fontSize: 16.5, fontWeight: 600, lineHeight: 1.8 }}>
                      <RubySentence
                        text={ex.japanese}
                        ruby={ex.ruby}
                        showFurigana={showFurigana}
                        highlightWord={span?.matched}
                        onKanjiClick={onKanjiClick}
                      />
                    </div>
                    {ex.vietnamese && (
                      <div style={{ fontSize: 13.5, color: "var(--success)", fontWeight: 600, marginTop: 4 }}>
                        {ex.vietnamese}
                      </div>
                    )}
                    {ex.english && (
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{ex.english}</div>
                    )}
                  </div>
                  <AudioButton text={ex.japanese} ariaLabel="Nghe câu ví dụ" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TIER 4: Interactive 1-Question Quick Check (Kiểm tra nhanh) */}
      {miniQuiz && (
        <div className="grammar-mini-quiz">
          <div className="grammar-mini-quiz-head">
            <span className="eyebrow" style={{ color: "var(--accent-text)" }}>
              ⚡ Kiểm tra nhanh 1 câu
            </span>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span
                className="grammar-mini-quiz-status"
                style={{
                  color: solved ? "var(--success)" : pickedOpt ? "var(--accent-text)" : "var(--muted)",
                }}
              >
                {solved
                  ? `✓ Chính xác! ${miniQuiz.explanationVi}`
                  : pickedOpt
                    ? "✗ Chưa đúng — hãy thử chọn đáp án khác nhé!"
                    : miniQuiz.promptText}
              </span>
              {miniQuiz.totalCandidates > 1 && (
                <button
                  type="button"
                  className="btn-link"
                  style={{ padding: "2px 8px", fontSize: 12 }}
                  onClick={handleNextMiniQuestion}
                >
                  Câu khác ↻
                </button>
              )}
            </div>
          </div>

          {miniQuiz.kind === "fill-blank" ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="jp" style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.85 }}>
                  <RubySentence
                    text={miniQuiz.beforeText}
                    ruby={miniQuiz.beforeRuby}
                    showFurigana={showFurigana}
                    onKanjiClick={onKanjiClick}
                  />
                  <span className={`grammar-quiz-blank ${solved ? "is-solved" : ""}`}>
                    {solved ? miniQuiz.correctOption : "　　"}
                  </span>
                  <RubySentence
                    text={miniQuiz.afterText}
                    ruby={miniQuiz.afterRuby}
                    showFurigana={showFurigana}
                    onKanjiClick={onKanjiClick}
                  />
                </div>
                {miniQuiz.cueVi && (
                  <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
                    Gợi ý nghĩa: {miniQuiz.cueVi}
                  </div>
                )}
              </div>
              {solved && <AudioButton text={miniQuiz.fullSentence} size="sm" ariaLabel="Nghe câu hoàn chỉnh" />}
            </div>
          ) : (
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>{miniQuiz.promptText}</div>
          )}

          <div className="grammar-quiz-options">
            {miniQuiz.options.map((opt) => {
              const isCorrect = solved && opt === miniQuiz.correctOption;
              const isWrong = wrongOpts.has(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={solved}
                  className={`grammar-quiz-opt ${miniQuiz.kind === "fill-blank" ? "jp" : ""} ${
                    isCorrect ? "is-correct" : isWrong ? "is-wrong" : ""
                  }`}
                  onClick={() => handlePickOption(opt)}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
