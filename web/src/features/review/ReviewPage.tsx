import { useEffect, useState, type ReactNode } from "react";
import { Flashcard3D } from "../../components/Flashcard3D";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { useApp } from "../../contexts/AppContext";
import { api, speakJa } from "../../services";
import type { ReviewDeckResponse } from "../../types";
import { JlptExamPanel } from "./JlptExamPanel";

type ReviewTab = "fsrs" | "exam";

export function ReviewPage({
  onKanjiClick,
  expandedActions,
}: {
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}) {
  const { setReviewDueCount } = useApp();
  const [activeTab, setActiveTab] = useState<ReviewTab>("fsrs");
  const [examActive, setExamActive] = useState(false);
  const [confirmLeaveExam, setConfirmLeaveExam] = useState(false);
  const [deck, setDeck] = useState<ReviewDeckResponse | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [kind, setKind] = useState("vocabulary");
  const [level, setLevel] = useState("N5");
  const [busy, setBusy] = useState(false);

  const applyDeck = (next: ReviewDeckResponse) => {
    setDeck(next);
    setReviewDueCount(next.dueCount ?? 0);
  };

  const load = () => { api.review().then(applyDeck).catch(() => {}); };
  useEffect(() => { load(); }, []);

  async function addBatch() {
    setBusy(true);
    try {
      const updated = await api.addReviewBatch(kind, level, 10);
      applyDeck(updated);
      setFlipped(false);
    } finally { setBusy(false); }
  }

  async function rate(grade: number) {
    if (!deck?.nextCard || busy) return;
    setBusy(true);
    try {
      const updated = await api.rateReview(deck.nextCard.id, grade);
      applyDeck(updated);
      setFlipped(false);
    } finally { setBusy(false); }
  }

  const card = deck?.nextCard ?? null;

  // Keyboard shortcuts: Space/Enter flip, R speak, 1-4 grade when flipped
  useEffect(() => {
    if (activeTab !== "fsrs" || !card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        speakJa(card.reading && card.kind !== "kanji" ? card.reading : card.word);
      } else if (flipped && !busy && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        rate(Number(e.key));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab, card, flipped, busy]);

  const goodDays = card ? Math.max(1, Math.round(card.reps === 0 ? 2 : card.stability * 2.2)) : 2;
  const easyDays = card ? Math.max(2, Math.round(card.reps === 0 ? 4 : card.stability * 3.1)) : 4;
  const totalSession = (deck?.dueCount ?? 0) + (deck?.reviewedToday ?? 0);
  const progressPct = totalSession > 0 ? Math.min(100, Math.round(((deck?.reviewedToday ?? 0) * 100) / totalSession)) : 0;

  return (
    <div>
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER (yields to JlptExamPanel section title while an exam is active) */}
      {!(activeTab === "exam" && examActive) && (
        <MobileContextPicker
          icon="review"
          label={activeTab === "exam" ? "Kỳ thi JLPT" : `Ôn FSRS${deck?.dueCount ? ` (${deck.dueCount})` : ""}`}
          sheetTitle="Chọn chế độ Ôn tập & Kỳ thi"
        >
          {(close) => (
            <div className="mobile-picker-body">
              <div className="mobile-picker-list">
                <button
                  type="button"
                  className={`mobile-picker-option ${activeTab === "fsrs" ? "active" : ""}`}
                  onClick={() => {
                    setConfirmLeaveExam(false);
                    setActiveTab("fsrs");
                    load();
                    close();
                  }}
                >
                  <div>
                    <strong>Thẻ ôn FSRS {deck?.dueCount ? `(${deck.dueCount} đến hạn)` : ""}</strong>
                    <small>Flashcard 3D theo lịch lặp ngắt quãng thông minh</small>
                  </div>
                  {activeTab === "fsrs" && <span>✓</span>}
                </button>
                <button
                  type="button"
                  className={`mobile-picker-option ${activeTab === "exam" ? "active" : ""}`}
                  onClick={() => {
                    setConfirmLeaveExam(false);
                    setActiveTab("exam");
                    close();
                  }}
                >
                  <div>
                    <strong>Kỳ thi JLPT (N5 – N1)</strong>
                    <small>Đề chuẩn 4 phần · Thi nhanh · Phục thù điểm yếu</small>
                  </div>
                  {activeTab === "exam" && <span>✓</span>}
                </button>
              </div>

              {activeTab === "fsrs" && (
                <div className="mobile-picker-section">
                  <div className="mobile-picker-label">Thêm nhanh 10 thẻ vào bộ FSRS</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <select className="search-input" style={{ flex: 1, minHeight: 38 }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại thẻ">
                      <option value="vocabulary">Từ vựng</option>
                      <option value="kanji">Kanji</option>
                    </select>
                    <select className="search-input" style={{ width: 84, minHeight: 38 }} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Cấp độ JLPT">
                      {["N5", "N4", "N3", "N2", "N1"].map((lv) => <option key={lv} value={lv}>{lv}</option>)}
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary btn-compact"
                      disabled={busy}
                      onClick={() => { addBatch(); close(); }}
                    >
                      + 10 thẻ
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </MobileContextPicker>
      )}

      <div className="review-toolbar desktop-only" style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        <h1 className="page-title mobile-hide-title" style={{ fontSize: 22 }}>Ôn tập</h1>

        <div className="admin-tabs-bar" style={{ marginBottom: 0 }} role="tablist" aria-label="Chế độ ôn tập">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "fsrs"}
            className={`admin-tab-btn ${activeTab === "fsrs" ? "active" : ""}`}
            onClick={() => {
              if (activeTab === "exam" && examActive) {
                setConfirmLeaveExam(true);
                return;
              }
              setConfirmLeaveExam(false);
              setActiveTab("fsrs");
              load();
            }}
          >
            Thẻ ôn FSRS {deck?.dueCount ? `(${deck.dueCount})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "exam"}
            className={`admin-tab-btn ${activeTab === "exam" ? "active" : ""}`}
            onClick={() => {
              setConfirmLeaveExam(false);
              setActiveTab("exam");
            }}
          >
            Kỳ thi JLPT {examActive ? "●" : ""}
          </button>
        </div>

        {activeTab === "fsrs" && (
          <>
            <select className="search-input mobile-mini-select" style={{ width: "auto", minHeight: 34 }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại thẻ">
              <option value="vocabulary">Từ vựng</option>
              <option value="kanji">Kanji</option>
            </select>
            <select className="search-input mobile-mini-select mobile-mini-select--xs" style={{ width: "auto", minHeight: 34 }} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Cấp độ JLPT">
              {["N5", "N4", "N3", "N2", "N1"].map((lv) => <option key={lv} value={lv}>{lv}</option>)}
            </select>
            <button className="btn btn-secondary btn-compact" disabled={busy} onClick={addBatch}>+ 10 thẻ</button>
          </>
        )}
        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      {confirmLeaveExam && activeTab === "exam" && examActive && (
        <div className="card jlpt-confirm-bar" style={{ marginBottom: 12 }}>
          <span>
            Bạn đang làm bài thi JLPT. Nếu rời sang thẻ ôn FSRS, bản nháp vẫn được tự động lưu nhưng đồng hồ vẫn chạy.
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-compact"
              onClick={() => {
                setConfirmLeaveExam(false);
                setActiveTab("fsrs");
                load();
              }}
            >
              Chuyển sang FSRS
            </button>
            <button type="button" className="btn btn-secondary btn-compact" onClick={() => setConfirmLeaveExam(false)}>
              Ở lại phòng thi
            </button>
          </div>
        </div>
      )}

      {activeTab === "exam" ? (
        <JlptExamPanel
          onExamActiveChange={setExamActive}
          onGoToFsrs={() => {
            setConfirmLeaveExam(false);
            setActiveTab("fsrs");
            load();
          }}
        />
      ) : (
        <>

      <div className="grid-3 compact-stats-3" style={{ marginBottom: 14 }}>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div className="eyebrow">Đến hạn</div>
          <div className="stat-value" style={{ fontSize: 28, color: "var(--accent-text)", marginTop: 4 }}>{deck?.dueCount ?? 0}</div>
        </div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div className="eyebrow">Tổng thẻ</div>
          <div className="stat-value" style={{ fontSize: 28, marginTop: 4 }}>{deck?.totalCards ?? 0}</div>
        </div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="eyebrow">Hôm nay</span>
            {totalSession > 0 && <span className="desktop-only" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--success)" }}>{progressPct}%</span>}
          </div>
          <div className="stat-value" style={{ fontSize: 28, color: "var(--success)", marginTop: 4 }}>{deck?.reviewedToday ?? 0}</div>
          {totalSession > 0 && (
            <div className="fc3d-progress-track desktop-only" style={{ marginTop: 8 }}>
              <div className="fc3d-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>
      </div>

      {card ? (
        <div className="fc3d-stage">
          <Flashcard3D
            cardKey={`${card.id}-${card.reps}-${card.lapses}`}
            flipped={flipped}
            onToggleFlip={() => setFlipped((f) => !f)}
            badge={`${card.kind === "kanji" ? "Kanji" : "Từ vựng"} · ${card.level}`}
            frontMain={card.word}
            speakText={card.reading && card.kind !== "kanji" ? card.reading : card.word}
            backEyebrow={card.kind === "kanji" ? `Âm Hán Việt · ${card.reading}` : "Nghĩa tiếng Việt"}
            backReading={card.kind === "kanji" ? "" : card.reading}
            backMeaning={card.meaningVi}
            backExtra={
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                Lần ôn: {card.reps} · Độ bền nhớ: {card.stability.toFixed(1)} ngày
              </span>
            }
            watermark={card.kind === "kanji" ? "漢" : "語"}
            onKanjiClick={onKanjiClick}
            minHeight={310}
          />

          <div className="fc3d-action-area">
            {flipped && (
              <div className="fc3d-rating-panel">
                <div className="eyebrow" style={{ textAlign: "center", marginBottom: 10 }}>
                  Bạn nhớ thẻ này ở mức nào?
                </div>
                <div className="fc3d-rating-grid">
                  <button type="button" className="fc3d-rate-btn fc3d-rate-btn--again" disabled={busy} onClick={() => rate(1)}>
                    <span className="fc3d-rate-key">1</span>
                    <span className="fc3d-rate-label">Quên</span>
                    <span className="fc3d-rate-time">10 phút</span>
                  </button>
                  <button type="button" className="fc3d-rate-btn fc3d-rate-btn--hard" disabled={busy} onClick={() => rate(2)}>
                    <span className="fc3d-rate-key">2</span>
                    <span className="fc3d-rate-label">Khó</span>
                    <span className="fc3d-rate-time">12 giờ</span>
                  </button>
                  <button type="button" className="fc3d-rate-btn fc3d-rate-btn--good" disabled={busy} onClick={() => rate(3)}>
                    <span className="fc3d-rate-key">3</span>
                    <span className="fc3d-rate-label">Tốt</span>
                    <span className="fc3d-rate-time">~{goodDays} ngày</span>
                  </button>
                  <button type="button" className="fc3d-rate-btn fc3d-rate-btn--easy" disabled={busy} onClick={() => rate(4)}>
                    <span className="fc3d-rate-key">4</span>
                    <span className="fc3d-rate-label">Dễ</span>
                    <span className="fc3d-rate-time">~{easyDays} ngày</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="card" style={{ textAlign: "center", padding: 40 }}>
          <h2 style={{ margin: "0 0 8px" }}>{deck && deck.totalCards > 0 ? "Bạn đã ôn hết thẻ đến hạn hôm nay!" : "Bộ thẻ FSRS đang trống"}</h2>
          <p className="page-sub">Bấm nút "+ Thêm 10 thẻ" ở góc trên để thêm từ vựng hoặc Kanji theo cấp bạn muốn ôn.</p>
          <button className="btn btn-primary" style={{ marginTop: 14 }} disabled={busy} onClick={addBatch}>+ Thêm 10 thẻ {level} ngay</button>
        </div>
      )}
        </>
      )}
    </div>
  );
}
