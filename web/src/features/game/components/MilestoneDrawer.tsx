import { MILESTONES, type DojoProgress, type DojoRank } from "../../../services/gameProgression";

interface Props {
  dojo: DojoProgress;
  rank: DojoRank;
}

export function MilestoneDrawer({ dojo, rank }: Props) {
  const rankPct = rank.nextXp
    ? Math.min(100, Math.round(((dojo.xp - rank.minXp) * 100) / (rank.nextXp - rank.minXp)))
    : 100;

  return (
    <div className="card" style={{ padding: "14px 16px", marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <div>
          <div className="eyebrow">Lộ trình chinh phục Võ đường ({dojo.completedMilestones.length}/{MILESTONES.length} mốc)</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
            {rank.nextXp ? `Còn ${rank.nextXp - dojo.xp} XP nữa để lên danh hiệu tiếp theo` : "Bạn đã đạt danh hiệu Võ sư Truyền thuyết!"}
          </div>
        </div>
        <div style={{ width: 170 }}>
          <div className="fc3d-progress-track">
            <div className="fc3d-progress-fill" style={{ width: `${rankPct}%` }} />
          </div>
        </div>
      </div>

      <div className="milestone-grid">
        {MILESTONES.map((m) => {
          const unlocked = dojo.completedMilestones.includes(m.id);
          return (
            <div key={m.id} className={`milestone-tile ${unlocked ? "unlocked" : ""}`}>
              <span className="jp milestone-seal">{m.seal}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 12.5, display: "flex", alignItems: "center", gap: 5 }}>
                  <span>{m.title}</span>
                  {unlocked && <span style={{ color: "var(--success)" }}>✓</span>}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.35 }}>{m.desc}</div>
              </div>
              <span className={`badge ${unlocked ? "badge-success" : "badge-info"}`} style={{ fontSize: 10.5 }}>
                +{m.xpBonus}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
