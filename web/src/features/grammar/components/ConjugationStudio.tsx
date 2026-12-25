import { useEffect, useMemo, useState } from "react";
import { AudioButton } from "../../../components/AudioButton";
import { FuriganaWord } from "../../../components/FuriganaWord";
import {
  CONJUGATION_SAMPLES,
  CONJUGATION_TOPICS,
  TRICKY_GROUP1_RU_VERBS,
  conjugateSample,
  type ConjugatedForm,
  type ConjugationSample,
  type ConjugationTopicCategory,
  type ConjugationTopicMeta,
  type WordCategory,
} from "../../../services/conjugationEngine";
import { matchesQuery } from "../../../services/searchUtils";
import {
  FormRuleTree,
  LiveStemTree,
  TeFormBranchTree,
  VerbGroupDecisionTree,
} from "./ConjugationTrees";

export type ConjugationTab = WordCategory | "rules";

export interface ConjugationFocus {
  tab: ConjugationTab;
  formKey?: string;
}

interface Props {
  query: string;
  showFurigana: boolean;
  focus?: ConjugationFocus | null;
  onKanjiClick: (ch: string) => void;
  onStartFlashcard: (sample: ConjugationSample, forms: ConjugatedForm[]) => void;
  onStartGame: (sample: ConjugationSample, forms: ConjugatedForm[]) => void;
}

type FilterKey = "all" | ConjugationTopicCategory;

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: "all", label: "Tất cả (18 mục)" },
  { id: "foundation", label: "Phân nhóm" },
  { id: "verb", label: "14 Thể động từ" },
  { id: "adj-noun", label: "Tính từ & Danh từ" },
];

function resolveInitialTopicId(focus?: ConjugationFocus | null): string | null {
  if (!focus) return null;
  if (focus.formKey && CONJUGATION_TOPICS.some((t) => t.id === focus.formKey)) return focus.formKey;
  if (focus.tab === "rules") return "verb-groups";
  if (focus.tab === "i-adj" || focus.tab === "na-adj" || focus.tab === "noun") return focus.tab;
  return null;
}

/**
 * Progressive-disclosure Japanese Conjugation Studio:
 * 1) Landing grid displays all conjugation forms cleanly (zero overwhelm).
 * 2) Clicking any form opens its focused detail sheet with tailored tree diagram,
 *    compact sample-word dropdown tester, usage properties, exceptions, and Dojo practice.
 */
export function ConjugationStudio({
  query,
  showFurigana,
  focus,
  onKanjiClick,
  onStartFlashcard,
  onStartGame,
}: Props) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [activeTopicId, setActiveTopicId] = useState<string | null>(() => resolveInitialTopicId(focus));
  const [sampleId, setSampleId] = useState<string>("v-kaku");
  const [showFullStemTree, setShowFullStemTree] = useState(false);

  useEffect(() => {
    const resolved = resolveInitialTopicId(focus);
    if (resolved) {
      setActiveTopicId(resolved);
      setShowFullStemTree(false);
    }
  }, [focus]);

  const activeTopic: ConjugationTopicMeta | null = useMemo(
    () => CONJUGATION_TOPICS.find((t) => t.id === activeTopicId) ?? null,
    [activeTopicId]
  );

  // Sync compact dropdown sample word when opening a topic
  useEffect(() => {
    if (!activeTopic) return;
    if (activeTopic.wordCategory) {
      const first = CONJUGATION_SAMPLES.find((s) => s.category === activeTopic.wordCategory);
      if (first) setSampleId(first.id);
    } else if (activeTopic.category === "verb") {
      setSampleId((cur) => (CONJUGATION_SAMPLES.some((s) => s.id === cur && s.category === "verb") ? cur : "v-kaku"));
    }
  }, [activeTopic]);

  const filteredTopics = useMemo(
    () =>
      CONJUGATION_TOPICS.filter((t) => {
        if (filter !== "all" && t.category !== filter) return false;
        return matchesQuery(query, t.name, t.jpName, t.shortDesc, t.preview, t.level, ...t.usagePatterns);
      }),
    [filter, query]
  );

  const verbSamplesG1 = useMemo(() => CONJUGATION_SAMPLES.filter((s) => s.category === "verb" && s.verbGroup === 1), []);
  const verbSamplesG2 = useMemo(() => CONJUGATION_SAMPLES.filter((s) => s.category === "verb" && s.verbGroup === 2), []);
  const verbSamplesG3 = useMemo(() => CONJUGATION_SAMPLES.filter((s) => s.category === "verb" && s.verbGroup === 3), []);

  const currentSample = useMemo(() => {
    if (!activeTopic) return null;
    if (activeTopic.wordCategory) {
      return (
        CONJUGATION_SAMPLES.find((s) => s.id === sampleId && s.category === activeTopic.wordCategory) ??
        CONJUGATION_SAMPLES.find((s) => s.category === activeTopic.wordCategory) ??
        null
      );
    }
    return CONJUGATION_SAMPLES.find((s) => s.id === sampleId && s.category === "verb") ?? verbSamplesG1[1] ?? null;
  }, [activeTopic, sampleId, verbSamplesG1]);

  const allSampleForms = useMemo(() => (currentSample ? conjugateSample(currentSample) : []), [currentSample]);
  const activeVerbForm = useMemo(
    () => (activeTopic?.verbFormKey ? allSampleForms.find((f) => f.key === activeTopic.verbFormKey) ?? null : null),
    [activeTopic, allSampleForms]
  );

  // Build single-form multi-verb drill set (e.g. practice ALL 18 verbs in て形 when inside て形!)
  function startFocusedDrill(kind: "flashcard" | "game") {
    if (!activeTopic) return;
    if (activeTopic.verbFormKey) {
      const verbSamples = CONJUGATION_SAMPLES.filter((s) => s.category === "verb");
      const syntheticSample: ConjugationSample = {
        id: `form-${activeTopic.id}`,
        word: `${activeTopic.name}`,
        reading: activeTopic.jpName,
        meaningVi: activeTopic.jpName,
        category: "verb",
        level: activeTopic.level,
      };
      const formAcrossVerbs: ConjugatedForm[] = verbSamples
        .map((v) => {
          const hit = conjugateSample(v).find((f) => f.key === activeTopic.verbFormKey);
          if (!hit) return null;
          return {
            ...hit,
            key: v.id,
            name: `${v.word} (${v.meaningVi})`,
            jpName: `Nhóm ${v.verbGroup === 1 ? "I" : v.verbGroup === 2 ? "II" : "III"}`,
          };
        })
        .filter((x): x is ConjugatedForm => x !== null);
      if (kind === "flashcard") onStartFlashcard(syntheticSample, formAcrossVerbs);
      else onStartGame(syntheticSample, formAcrossVerbs);
      return;
    }

    if (currentSample && allSampleForms.length > 0) {
      if (kind === "flashcard") onStartFlashcard(currentSample, allSampleForms);
      else onStartGame(currentSample, allSampleForms);
    }
  }

  // =========================================================================
  // VIEW 1: LANDING GRID OF ALL CONJUGATION FORMS
  // =========================================================================
  if (!activeTopic) {
    return (
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div className="chip-row">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" className={`chip ${filter === f.id ? "active" : ""}`} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          <span className="desktop-only" style={{ fontSize: 12, color: "var(--muted)" }}>
            Chọn 1 thể để xem sơ đồ cây, thuộc tính &amp; thử chia trực tiếp
          </span>
        </div>

        <div className="conj-catalog-grid">
          {filteredTopics.map((topic) => (
            <button
              key={topic.id}
              type="button"
              className="conj-topic-card"
              onClick={() => {
                setActiveTopicId(topic.id);
                setShowFullStemTree(false);
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span className={`badge ${topic.category === "foundation" ? "badge-warn" : topic.category === "adj-noun" ? "badge-success" : "badge-info"}`} style={{ fontSize: 10.5 }}>
                  {topic.level}
                </span>
                <span className="jp" style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>{topic.jpName}</span>
              </div>

              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", marginTop: 4 }}>{topic.name}</div>
              <div className="jp conj-topic-preview">{topic.preview}</div>
              <div style={{ fontSize: 12.5, color: "var(--secondary)", lineHeight: 1.45, flex: 1 }}>{topic.shortDesc}</div>

              <div className="desktop-only" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 6, borderTop: "1px dashed var(--line)" }}>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Sơ đồ &amp; thử từ mẫu</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-text)" }}>Mở chi tiết →</span>
              </div>
            </button>
          ))}
        </div>

        {filteredTopics.length === 0 && (
          <div className="card" style={{ textAlign: "center", padding: 32 }}>
            <p className="page-sub">Không tìm thấy thể chia khớp “{query}”.</p>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: FOCUSED DETAIL SHEET FOR THE SELECTED FORM
  // =========================================================================
  const isVerbForm = Boolean(activeTopic.verbFormKey);
  const isTeOrTa = activeTopic.id === "te" || activeTopic.id === "ta" || activeTopic.id === "tara";
  const isFoundation = activeTopic.id === "verb-groups";

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* Compact Top Bar: Back to All Forms + Form Title + Compact Sample Dropdown + Practice Buttons */}
      <div className="card" style={{ padding: "12px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => setActiveTopicId(null)}
            >
              ← Tất cả các thể
            </button>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{activeTopic.name}</h2>
              <span className="jp" style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-text)" }}>{activeTopic.jpName}</span>
              <span className="badge badge-info">{activeTopic.level}</span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {/* Compact Sample-Word Dropdown Tester */}
            {!isFoundation && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--secondary)" }}>
                <span>Thử từ mẫu:</span>
                <select
                  className="search-input"
                  style={{ width: "auto", minHeight: 34, padding: "4px 10px", fontSize: 13 }}
                  value={currentSample?.id ?? ""}
                  onChange={(e) => setSampleId(e.target.value)}
                  aria-label="Chọn từ mẫu để thử chia thể"
                >
                  {isVerbForm ? (
                    <>
                      <optgroup label="Nhóm I (Godan)">
                        {verbSamplesG1.map((s) => (
                          <option key={s.id} value={s.id}>{s.word} ({s.meaningVi})</option>
                        ))}
                      </optgroup>
                      <optgroup label="Nhóm II (Ichidan)">
                        {verbSamplesG2.map((s) => (
                          <option key={s.id} value={s.id}>{s.word} ({s.meaningVi})</option>
                        ))}
                      </optgroup>
                      <optgroup label="Nhóm III (Bất quy tắc)">
                        {verbSamplesG3.map((s) => (
                          <option key={s.id} value={s.id}>{s.word} ({s.meaningVi})</option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    CONJUGATION_SAMPLES.filter((s) => s.category === activeTopic.wordCategory).map((s) => (
                      <option key={s.id} value={s.id}>{s.word} ({s.meaningVi})</option>
                    ))
                  )}
                </select>
              </label>
            )}

            {!isFoundation && (
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn"
                  title={`Flashcard 3D luyện ${activeTopic.name}`}
                  aria-label={`Flashcard ${activeTopic.name}`}
                  onClick={() => startFocusedDrill("flashcard")}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="7" y="6" width="14" height="15" rx="2" />
                    <path d="M17 6V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={`Chơi Dojo Game luyện ${activeTopic.name}`}
                  aria-label={`Chơi trò chơi ${activeTopic.name}`}
                  onClick={() => startFocusedDrill("game")}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="7" width="20" height="12" rx="4" />
                    <line x1="6" y1="13" x2="10" y2="13" /><line x1="8" y1="11" x2="8" y2="15" />
                    <circle cx="15.5" cy="12" r="1" fill="currentColor" /><circle cx="18" cy="14" r="1" fill="currentColor" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Live Interactive Test Result Bar for the Dropdown Word (Verb Forms) */}
        {isVerbForm && currentSample && activeVerbForm && (
          <div className="conj-live-test-bar">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className="badge badge-danger">
                Nhóm {currentSample.verbGroup === 1 ? "I" : currentSample.verbGroup === 2 ? "II" : "III"}
              </span>
              <span className="jp" style={{ fontSize: 22, fontWeight: 700, color: "var(--muted)" }}>
                <FuriganaWord word={currentSample.word} reading={currentSample.reading} showFurigana={showFurigana} onKanjiClick={onKanjiClick} uniformHeight={false} />
              </span>
              <span style={{ fontSize: 16, fontWeight: 800, color: "var(--info)" }}>→</span>
              <span className="jp" style={{ fontSize: 28, fontWeight: 800, color: "var(--accent-text)" }}>
                <FuriganaWord
                  word={activeVerbForm.full.split(" / ")[0]}
                  reading={activeVerbForm.reading}
                  showFurigana={showFurigana}
                  onKanjiClick={onKanjiClick}
                  uniformHeight={false}
                />
                {activeVerbForm.full.includes(" / ") && (
                  <span style={{ fontSize: 16, marginLeft: 6 }}>/ {activeVerbForm.full.split(" / ")[1]}</span>
                )}
              </span>
              <AudioButton text={activeVerbForm.reading} size="md" ariaLabel={`Nghe ${activeVerbForm.full}`} />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginLeft: "auto" }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--success)" }}>{activeVerbForm.meaningVi}</span>
              <span className="conj-rule-pill jp" style={{ marginTop: 0 }}>{activeVerbForm.ruleShort}</span>
            </div>
          </div>
        )}
      </div>

      {/* Tailored Tree Diagram for the Selected Topic */}
      {isFoundation ? (
        <>
          <VerbGroupDecisionTree />
          <div className="card" style={{ padding: "14px 16px" }}>
            <div className="eyebrow" style={{ marginBottom: 8 }}>8 động từ đuôi -いる / -える nhưng thuộc Nhóm I (rất hay bẫy JLPT)</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8 }}>
              {TRICKY_GROUP1_RU_VERBS.map((v) => (
                <div key={v.word} className="conj-exception-chip">
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>
                      <FuriganaWord word={v.word} reading={v.reading} showFurigana={showFurigana} onKanjiClick={onKanjiClick} />
                    </div>
                    <div style={{ fontSize: 12, color: "var(--secondary)" }}>
                      {v.meaning} · <strong className="jp" style={{ color: "var(--accent-text)" }}>{v.te}</strong>
                    </div>
                  </div>
                  <AudioButton text={v.reading} ariaLabel={`Nghe ${v.word}`} />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : isTeOrTa ? (
        <>
          <TeFormBranchTree />
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="tone-block tone-info" style={{ marginTop: 0 }}>
              <div className="eyebrow" style={{ color: "var(--info)", marginBottom: 4 }}>Nhóm II (Ichidan)</div>
              <div className="jp" style={{ fontSize: 14, fontWeight: 700 }}>
                Bỏ る + {activeTopic.id === "te" ? "て (食べて・見て)" : activeTopic.id === "ta" ? "た (食べた・見た)" : "たら (食べたら・見たら)"}
              </div>
            </div>
            <div className="tone-block tone-particle" style={{ marginTop: 0 }}>
              <div className="eyebrow" style={{ color: "var(--particle)", marginBottom: 4 }}>Nhóm III (Bất quy tắc)</div>
              <div className="jp" style={{ fontSize: 14, fontWeight: 700 }}>
                {activeTopic.id === "te"
                  ? "する → して · 来る → 来て (きて)"
                  : activeTopic.id === "ta"
                    ? "する → した · 来る → 来た (きた)"
                    : "する → したら · 来る → 来たら (きたら)"}
              </div>
            </div>
          </div>
        </>
      ) : isVerbForm ? (
        <>
          <FormRuleTree topic={activeTopic} activeGroup={currentSample?.verbGroup} />
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn-link"
              onClick={() => setShowFullStemTree((v) => !v)}
            >
              {showFullStemTree
                ? `Ẩn sơ đồ 5 nguyên âm của ${currentSample?.word} ▴`
                : `Xem sơ đồ trục 5 nguyên âm đầy đủ của ${currentSample?.word} ▾`}
            </button>
          </div>
          {showFullStemTree && currentSample && (
            <LiveStemTree
              sample={currentSample}
              forms={allSampleForms}
              highlightKey={activeTopic.verbFormKey}
              showFurigana={showFurigana}
              onKanjiClick={onKanjiClick}
            />
          )}
        </>
      ) : currentSample ? (
        <>
          <LiveStemTree
            sample={currentSample}
            forms={allSampleForms}
            showFurigana={showFurigana}
            onKanjiClick={onKanjiClick}
          />
          <div className="conj-cards-grid">
            {allSampleForms.map((f) => (
              <div key={f.key} className="conj-form-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 800, fontSize: 13 }}>{f.name}</span>
                    <span className="jp" style={{ fontSize: 11.5, color: "var(--muted)" }}>{f.jpName}</span>
                  </div>
                  <AudioButton text={f.reading} ariaLabel={`Nghe ${f.full}`} />
                </div>
                <div className="conj-result-word">
                  <FuriganaWord word={f.full} reading={f.reading} showFurigana={showFurigana} onKanjiClick={onKanjiClick} uniformHeight={false} />
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--success)" }}>{f.meaningVi}</div>
                <div className="conj-rule-pill jp">{f.ruleShort}</div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {/* Properties Card: Common Usages + Key Exceptions for THIS Specific Form */}
      {!isFoundation && (
        <div className="grid-2" style={{ gap: 10 }}>
          <div className="tone-block tone-success" style={{ marginTop: 0 }}>
            <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 4 }}>Ứng dụng &amp; Mẫu ngữ pháp đi kèm</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
              {activeTopic.usagePatterns.map((u, idx) => (
                <li key={idx} className="jp">{u}</li>
              ))}
            </ul>
          </div>
          <div className="tone-block tone-warn" style={{ marginTop: 0 }}>
            <div className="eyebrow" style={{ color: "var(--warn)", marginBottom: 4 }}>Ngoại lệ &amp; Lưu ý quan trọng</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
              {activeTopic.exceptions.map((ex, idx) => (
                <li key={idx} className="jp">{ex}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
