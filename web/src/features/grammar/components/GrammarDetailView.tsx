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
  const [diagramOpen, setDiagramOpen] = useState(false);
  const [quizSeed, setQuizSeed] = useState(0);
  const [pickedOpt, setPickedOpt] = useState<string | null>(null);
  const [wrongOpts, setWrongOpts] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setNoteExpanded(false);
    setDiagramOpen(false);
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
    <div className="grammar-clean-stack">
      {/* BLOCK 1: Calm Hero Card (Level Badge + Icon Actions, Big Pattern, Clear Meaning) */}
      <section className="card grammar-clean-hero">
        <div className="grammar-clean-top">
          <span className="badge badge-info">{badge || "JLPT"}</span>

          <div className="grammar-clean-actions" role="toolbar" aria-label="Luyện ngữ pháp">
            {examples[0] && (
              <AudioButton text={examples[0].japanese} size="sm" ariaLabel="Nghe ví dụ tiêu biểu" />
            )}
            <button
              type="button"
              className="icon-btn icon-btn--sm icon-btn--primary"
              disabled={!canFlashcard}
              title="Luyện Flashcard ngữ pháp"
              aria-label="Flashcard ngữ pháp"
              onClick={onOpenFlashcard}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="7" y="6" width="14" height="15" rx="2" />
                <path d="M17 6V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={!canGame}
              title="Chơi trò chơi Dojo ngữ pháp"
              aria-label="Chơi trò chơi ngữ pháp"
              onClick={onOpenGame}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="7" width="20" height="12" rx="4" />
                <line x1="6" y1="13" x2="10" y2="13" />
                <line x1="8" y1="11" x2="8" y2="15" />
                <circle cx="15.5" cy="12" r="1" fill="currentColor" />
                <circle cx="18" cy="14" r="1" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>

        <div className="grammar-clean-pattern">
          <FuriganaWord
            word={pattern}
            reading={reading}
            showFurigana={showFurigana}
            onKanjiClick={onKanjiClick}
            uniformHeight={false}
          />
        </div>

        <div className="grammar-clean-meaning">{meaning}</div>
        {(romaji || meaningEn) && (
          <div className="desktop-only grammar-clean-sub">
            {[romaji, meaningEn].filter(Boolean).join(" · ")}
          </div>
        )}

        {/* Integrated Clean Formation & Concise Usage Note (single calm block, no rainbow clutter) */}
        {(formulaLines.length > 0 || condensedNote.short || relatedConj) && (
          <div className="grammar-clean-rules">
            {formulaLines.length > 0 && (
              <div className="grammar-clean-formula-block">
                <span className="grammar-clean-kicker">Cách ghép</span>
                <div className="grammar-clean-formula-lines">
                  {formulaLines.map((line, lIdx) => (
                    <div key={lIdx} className="grammar-clean-formula-row">
                      {line.tokens.map((tok, tIdx) => {
                        const isPatternTok = tIdx === line.tokens.length - 1 && line.tokens.length > 1;
                        return (
                          <span key={tIdx} className="grammar-clean-tok-wrap">
                            {tIdx > 0 && <span className="grammar-clean-plus">+</span>}
                            <span className={`jp grammar-clean-tok ${isPatternTok ? "is-accent" : ""}`}>
                              {localizeFormulaToken(tok)}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {condensedNote.short && (
              <div className="grammar-clean-note">
                <span className="grammar-clean-kicker">Ghi nhớ</span>
                <p style={{ margin: 0, whiteSpace: noteExpanded ? "pre-wrap" : "normal" }}>
                  {noteExpanded ? condensedNote.full : condensedNote.short}
                  {condensedNote.hasMore && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="btn-link"
                        style={{ padding: 0, fontSize: 12.5, display: "inline" }}
                        onClick={() => setNoteExpanded((v) => !v)}
                      >
                        {noteExpanded ? "Thu gọn" : "Xem thêm"}
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}

            {/* Optional subtle actions: Expand 2-clause diagram or Jump to Conjugation */}
            <div className="grammar-clean-links">
              <button
                type="button"
                className={`grammar-clean-toggle ${diagramOpen ? "is-open" : ""}`}
                aria-expanded={diagramOpen}
                onClick={() => setDiagramOpen((v) => !v)}
              >
                <span>{diagramOpen ? "Ẩn sơ đồ tách câu" : "Xem sơ đồ tách câu"}</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {relatedConj && (
                <button
                  type="button"
                  className="btn-link"
                  style={{ padding: "2px 6px", fontSize: 12.5, fontWeight: 700 }}
                  onClick={() => onJumpToConjugation(relatedConj)}
                >
                  {relatedConj.label} →
                </button>
              )}
            </div>

            {diagramOpen && (
              <div className="grammar-clean-diagram">
                <div className="grammar-clean-clause">
                  <span className="grammar-clean-kicker">{diagram.leftTitle}</span>
                  <div className="jp grammar-clean-clause-text">
                    {diagram.leftExampleText ? (
                      <RubySentence
                        text={diagram.leftExampleText}
                        ruby={diagram.leftExampleRuby}
                        showFurigana={showFurigana}
                        onKanjiClick={onKanjiClick}
                      />
                    ) : (
                      diagram.leftFormulaTokens.join(" + ")
                    )}
                  </div>
                </div>

                <div className="grammar-clean-connector jp">{diagram.connector}</div>

                <div className="grammar-clean-clause">
                  <span className="grammar-clean-kicker">{diagram.rightTitle}</span>
                  <div className="jp grammar-clean-clause-text">
                    {diagram.kind === "two-clause" ? (
                      <RubySentence
                        text={diagram.rightExampleText}
                        ruby={diagram.rightExampleRuby}
                        showFurigana={showFurigana}
                        onKanjiClick={onKanjiClick}
                      />
                    ) : (
                      <span style={{ color: "var(--success)" }}>{diagram.rightExampleText}</span>
                    )}
                  </div>
                  {diagram.rightMeaning && (
                    <div style={{ fontSize: 12.5, color: "var(--success)", fontWeight: 600 }}>
                      {diagram.rightMeaning}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* BLOCK 2: Clean, Airy Example Cards */}
      {examples.length > 0 && (
        <section className="grammar-clean-examples-section">
          <div className="eyebrow" style={{ paddingLeft: 2, marginBottom: 8 }}>
            Ví dụ ({examples.length})
          </div>
          <div className="grammar-examples-grid--2col">
            {examples.map((ex, idx) => {
              const span = findPatternSpanInSentence(ex.japanese, pattern);
              const isOddLast = examples.length > 1 && examples.length % 2 === 1 && idx === examples.length - 1;
              return (
                <div key={idx} className={`card grammar-clean-ex-card ${isOddLast ? "is-wide-span" : ""}`}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {ex.label && (
                      <div className="grammar-clean-ex-label">{ex.label}</div>
                    )}
                    <div className="grammar-clean-ex-jp">
                      <RubySentence
                        text={ex.japanese}
                        ruby={ex.ruby}
                        showFurigana={showFurigana}
                        highlightWord={span?.matched}
                        onKanjiClick={onKanjiClick}
                      />
                    </div>
                    {ex.vietnamese && (
                      <div className="grammar-clean-ex-vi">{ex.vietnamese}</div>
                    )}
                    {ex.english && (
                      <div className={ex.vietnamese ? "desktop-only grammar-clean-ex-en" : "grammar-clean-ex-en"}>
                        {ex.english}
                      </div>
                    )}
                  </div>
                  <AudioButton text={ex.japanese} size="sm" ariaLabel="Nghe câu ví dụ" />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* BLOCK 3: Minimal Quick Check */}
      {miniQuiz && (
        <section className="card grammar-clean-quiz">
          <div className="grammar-clean-quiz-head">
            <span className="eyebrow" style={{ color: "var(--accent-text)" }}>Kiểm tra nhanh</span>
            {miniQuiz.totalCandidates > 1 && (
              <button
                type="button"
                className="btn-link"
                style={{ padding: "2px 6px", fontSize: 12 }}
                onClick={handleNextMiniQuestion}
              >
                Câu khác ↻
              </button>
            )}
          </div>

          {miniQuiz.kind === "fill-blank" ? (
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="jp grammar-clean-ex-jp">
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
                  <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                    {miniQuiz.cueVi}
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

          {(solved || pickedOpt) && (
            <div
              className="grammar-clean-quiz-feedback"
              style={{ color: solved ? "var(--success)" : "var(--accent-text)" }}
            >
              {solved ? `✓ Chính xác! ${miniQuiz.explanationVi}` : "✗ Chưa đúng — hãy thử chọn đáp án khác."}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
