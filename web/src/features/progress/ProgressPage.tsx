import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../../contexts/AppContext";
import { api } from "../../services";
import { getDojoRank, MILESTONES } from "../../services/gameProgression";
import type { ProgressResponse } from "../../types";

interface Props {
  onStartWeakDrill: (topic: string | null, level: string | null) => void;
  expandedActions?: ReactNode;
}

export function ProgressPage({ onStartWeakDrill, expandedActions }: Props) {
  const { dojo, sentencesDone } = useApp();
  const [data, setData] = useState<ProgressResponse | null>(null);
  const rank = getDojoRank(dojo.xp);

  const load = () => { api.progress().then(setData).catch(() => {}); };
  useEffect(() => { load(); }, []);

  async function dismiss(key: string) {
    await api.dismissWeakness(key);
    load();
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <h1 className="page-title" style={{ fontSize: 22 }}>Tiến độ & Điểm yếu</h1>
        <button className="btn btn-primary btn-compact" onClick={() => onStartWeakDrill(data?.weakestTopic ?? null, data?.weakestLevel ?? null)}>
          Luyện điểm yếu →
        </button>
        {expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>}
      </div>

      <div className="grid-3" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="eyebrow">Danh hiệu Võ đường</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4 }}>
            <span className="jp dojo-rank-seal" style={{ fontSize: 13 }}>{rank.kanji}</span>
            <span style={{ fontSize: 24, fontWeight: 800, color: "var(--accent-text)" }}>{dojo.xp} XP</span>
          </div>
          <div className="page-sub">
            {rank.title} · Cấp {dojo.unlockedTier}/5 · {dojo.completedMilestones.length}/{MILESTONES.length} mốc
          </div>
        </div>
        <div className="card">
          <div className="eyebrow">Mục cần ôn & Độ chính xác</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 4 }}>
            <span style={{ fontSize: 30, fontWeight: 700, color: "var(--accent-text)" }}>{data?.weakCount ?? "—"}</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: "var(--success)" }}>
              {data ? `${data.weakAccuracyPercent}% chính xác` : ""}
            </span>
          </div>
          <div className="page-sub">Trên {data?.weakTrackedCount ?? 0} mục theo dõi · {sentencesDone.size} bài dịch đã luyện</div>
        </div>
        <div className="card">
          <div className="eyebrow">Kanji đã nhớ</div>
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>
            {data ? `${data.kanjiRemembered}/${data.kanjiTotal}` : "—"}
          </div>
          <div className="page-sub">Kana: {data ? `${data.kanaRemembered}/${data.kanaTotal}` : "—"}</div>
        </div>
      </div>

      {data && (
        <div style={{ padding: "12px 16px", borderRadius: 12, background: "var(--info-soft)", color: "var(--info)", fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          {data.recommendation}
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Danh sách điểm yếu cần củng cố</div>
        {data && data.topWeakItems.length > 0 ? (
          <div style={{ display: "grid", gap: 8 }}>
            {data.topWeakItems.map((item) => (
              <div
                key={item.key}
                style={{
                  display: "grid",
                  gridTemplateColumns: "110px 1fr 140px auto auto",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 14px",
                  border: "1px solid var(--line)",
                  borderRadius: 12,
                }}
              >
                <div>
                  <div className="jp" style={{ fontSize: 20, fontWeight: 700 }}>{item.prompt}</div>
                  <div className="jp" style={{ fontSize: 12, color: "var(--muted)" }}>{item.hint}</div>
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{item.answer}</div>
                  <div style={{ fontSize: 12, color: "var(--secondary)" }}>{item.topicLabel}</div>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", textAlign: "right" }}>
                  Sai {item.wrongCount} · Đúng {item.correctCount} · {item.accuracyPercent}%
                </div>
                <span className={`badge ${item.severity === "Rất yếu" ? "badge-danger" : item.severity === "Hay nhầm" ? "badge-warn" : "badge-info"}`}>
                  {item.severity}
                </span>
                <button className="btn-link" onClick={() => dismiss(item.key)}>Đã vững</button>
              </div>
            ))}
          </div>
        ) : (
          <p className="page-sub" style={{ margin: 0 }}>Chưa có từ hay sai. Hãy thử chơi ở mục Trò chơi để hệ thống tự ghi nhận.</p>
        )}
      </div>

      {data && (
        <div className="card">
          <div className="eyebrow" style={{ marginBottom: 12 }}>Tiến độ Kanji theo cấp JLPT</div>
          <div style={{ display: "grid", gap: 10 }}>
            {["N5", "N4", "N3", "N2", "N1"].map((lv) => {
              const rem = data.kanjiRememberedByLevel[lv] ?? 0;
              const tot = data.kanjiTotalByLevel[lv] ?? 1;
              const pct = Math.round((100 * rem) / Math.max(1, tot));
              return (
                <div key={lv} style={{ display: "grid", gridTemplateColumns: "48px 1fr 110px", alignItems: "center", gap: 12 }}>
                  <strong>{lv}</strong>
                  <div style={{ height: 8, background: "var(--info-soft)", borderRadius: 4, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--success)" }} />
                  </div>
                  <span style={{ fontSize: 13, color: "var(--secondary)", textAlign: "right" }}>{rem}/{tot} ({pct}%)</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
