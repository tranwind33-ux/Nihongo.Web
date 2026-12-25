import { useEffect, useState, type ReactNode } from "react";
import { AnimeHeroBanner } from "../../components/AnimeHeroBanner";
import { AudioButton } from "../../components/AudioButton";
import { FuriganaWord } from "../../components/FuriganaWord";
import { JpText } from "../../components/JpText";
import { api } from "../../services";
import type { KanjiDetail, ProgressResponse, ReviewDeckResponse } from "../../types";

const DAILY_KANJI_POOL = [
  "光", "桜", "夢", "心", "道", "風", "海", "星", "花", "空",
  "学", "友", "時", "春", "夏", "秋", "冬", "山", "川", "森",
  "旅", "音", "声", "笑", "歩", "読", "書", "話", "見", "思",
];

function getTodayKanjiIndex() {
  const d = new Date();
  return (d.getFullYear() * 366 + (d.getMonth() + 1) * 31 + d.getDate()) % DAILY_KANJI_POOL.length;
}

interface Props {
  progress: ProgressResponse | null;
  showFurigana: boolean;
  onNavigate: (page: string) => void;
  onStartWeakDrill: () => void;
  onKanjiClick: (ch: string) => void;
  expandedActions?: ReactNode;
}

export function OverviewPage({ progress, showFurigana, onNavigate, onStartWeakDrill, onKanjiClick, expandedActions }: Props) {
  const [review, setReview] = useState<ReviewDeckResponse | null>(null);
  const [kanjiIdx, setKanjiIdx] = useState(getTodayKanjiIndex);
  const [dailyKanji, setDailyKanji] = useState<KanjiDetail | null>(null);

  useEffect(() => {
    api.review().then(setReview).catch(() => {});
  }, []);

  useEffect(() => {
    const ch = DAILY_KANJI_POOL[kanjiIdx % DAILY_KANJI_POOL.length];
    api.kanjiDetail(ch).then(setDailyKanji).catch(() => {});
  }, [kanjiIdx]);

  const dueCount = review?.dueCount ?? 0;
  const weakCount = progress?.weakCount ?? 0;

  return (
    <div>
      {expandedActions && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
          {expandedActions}
        </div>
      )}

      <AnimeHeroBanner
        kanjiRemembered={progress?.kanjiRemembered ?? 0}
        kanjiTotal={progress?.kanjiTotal ?? 0}
        onStartStudy={() => onNavigate("kanji")}
      />

      {/* 3 Core Learning Stat Cards (compact 3-col horizontal strip on mobile!) */}
      <div className="grid-3 compact-stats-3" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className="card stat-card"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("alphabet")}
        >
          <div className="eyebrow">Bảng chữ</div>
          <div className="stat-value">
            {progress ? `${progress.kanaRemembered}/${progress.kanaTotal}` : "—"}
          </div>
          <div className="page-sub desktop-only">Hiragana & Katakana đã nhớ</div>
        </button>

        <button
          type="button"
          className="card stat-card"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("kanji")}
        >
          <div className="eyebrow">Kanji nhớ</div>
          <div className="stat-value" style={{ color: "var(--accent-text)" }}>
            {progress ? `${progress.kanjiRemembered}/${progress.kanjiTotal}` : "—"}
          </div>
          <div className="page-sub desktop-only">N5 đến N1 · có nét vẽ & luyện viết</div>
        </button>

        <div className="card stat-card">
          <div className="eyebrow">Điểm yếu</div>
          <div className="stat-value" style={{ color: "var(--success)" }}>
            {progress ? weakCount : "—"}
          </div>
          <div className="page-sub">
            {weakCount > 0 ? (
              <button className="btn-link" style={{ padding: 0, fontSize: 12 }} onClick={onStartWeakDrill}>
                Luyện ngay →
              </button>
            ) : (
              <span className="desktop-only">Chưa có từ hay sai</span>
            )}
          </div>
        </div>
      </div>

      {/* Mẫu 1: Mục tiêu hôm nay + Kanji của ngày */}
      <div className="grid-2" style={{ alignItems: "stretch" }}>
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 10 }}>Mục tiêu hôm nay</div>
            <div style={{ display: "grid", gap: 8 }}>
              <button type="button" className="daily-task-row" onClick={() => onNavigate("review")}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="step-num" style={{ background: "var(--accent-soft)", color: "var(--accent-text)" }}>1</span>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Ôn thẻ FSRS đến hạn</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {dueCount > 0 ? `${dueCount} thẻ đang chờ bạn ôn hôm nay` : "Thêm 10 thẻ mới để giữ nhịp nhớ lâu"}
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--accent-text)" }}>Bắt đầu →</span>
              </button>

              <button type="button" className="daily-task-row" onClick={() => onNavigate("vocabulary")}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="step-num" style={{ background: "var(--info-soft)", color: "var(--info)" }}>2</span>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Học từ vựng Minna 1–50</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>Trọn bộ N5 & N4 có phiên âm, Flashcard & Trò chơi</div>
                  </div>
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--info)" }}>Mở bài →</span>
              </button>

              <button
                type="button"
                className="daily-task-row"
                onClick={weakCount > 0 ? onStartWeakDrill : () => onNavigate("game")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="step-num" style={{ background: "var(--success-soft)", color: "var(--success)" }}>3</span>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {weakCount > 0 ? `Xử lý ${weakCount} từ điểm yếu` : "Chơi 1 ván phản xạ nhanh"}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>5 chế độ Ghép cặp, Gõ nhanh, Sinh tồn & Kiểm tra</div>
                  </div>
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--success)" }}>Luyện →</span>
              </button>
            </div>
          </div>

          <div className="chip-row overview-quick-chips desktop-only" style={{ paddingTop: 6, borderTop: "1px dashed var(--line)" }}>
            <button className="chip" onClick={() => onNavigate("grammar")}>Ngữ pháp</button>
            <button className="chip" onClick={() => onNavigate("lessons")}>Bài học N3</button>
            <button className="chip" onClick={() => onNavigate("sentences")}>Tập dịch câu</button>
            <button className="chip" onClick={() => onNavigate("progress")}>Tiến độ</button>
          </div>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="eyebrow">Kanji của ngày</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {dailyKanji && (
                <AudioButton
                  text={dailyKanji.compounds[0]?.reading || dailyKanji.kunyomi[0] || dailyKanji.character}
                  ariaLabel={`Nghe âm chữ ${dailyKanji.character}`}
                />
              )}
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                title="Đổi chữ Kanji ngẫu nhiên khác"
                aria-label="Đổi chữ Kanji khác"
                onClick={() => setKanjiIdx((i) => (i + 1) % DAILY_KANJI_POOL.length)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
              </button>
            </div>
          </div>

          {dailyKanji ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <button
                  type="button"
                  onClick={() => onKanjiClick(dailyKanji.character)}
                  style={{
                    width: 86,
                    height: 86,
                    borderRadius: 16,
                    border: "1px solid var(--line)",
                    background: "var(--info-soft)",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                  title={`Bấm để mở thẻ chi tiết chữ ${dailyKanji.character}`}
                >
                  <span className="jp" style={{ fontSize: 52, fontWeight: 700, lineHeight: 1, color: "var(--text)" }}>
                    <JpText text={dailyKanji.character} onKanjiClick={onKanjiClick} />
                  </span>
                </button>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent-text)" }}>{dailyKanji.hanViet}</span>
                    <span className="badge badge-info">{dailyKanji.level} · {dailyKanji.strokes} nét</span>
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 700, marginTop: 4 }}>
                    {dailyKanji.meaningVi || dailyKanji.meaningsEn.slice(0, 2).join("; ")}
                  </div>
                  {dailyKanji.compounds.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                      {dailyKanji.compounds.slice(0, 3).map((c) => (
                        <span
                          key={c.id}
                          style={{
                            fontSize: 12,
                            padding: "3px 8px",
                            borderRadius: 8,
                            background: "var(--page)",
                            border: "1px solid var(--line)",
                          }}
                        >
                          <strong className="jp">
                            <FuriganaWord
                              word={c.word}
                              reading={c.reading}
                              showFurigana={showFurigana}
                              onKanjiClick={onKanjiClick}
                              uniformHeight={false}
                            />
                          </strong>{" "}
                          <span style={{ color: "var(--muted)" }}>{c.meaningVi}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px dashed var(--line)" }}>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>Chạm vào chữ để xem chi tiết &amp; tập viết</span>
                <button className="btn-link" style={{ padding: "2px 6px" }} onClick={() => onKanjiClick(dailyKanji.character)}>
                  Xem nét vẽ & từ ghép →
                </button>
              </div>
            </>
          ) : (
            <p className="page-sub">Đang tải chữ Kanji của ngày…</p>
          )}
        </div>
      </div>
    </div>
  );
}
