import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SearchInput } from "../../components/SearchInput";
import { useApp } from "../../contexts/AppContext";
import {
  adminApi,
  type AdminAuditLog,
  type AdminOverviewResponse,
  type AdminStudentExamResult,
  type AdminUserDetailResponse,
  type AdminUserSummary,
  type AdminUsersResponse,
} from "../../services/adminApi";

type AdminTab = "overview" | "users" | "results" | "system";

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;

const PAGE_LABELS: Record<string, string> = {
  overview: "Tổng quan",
  alphabet: "Bảng chữ cái",
  vocabulary: "Từ vựng",
  kanji: "Kanji",
  grammar: "Ngữ pháp",
  lessons: "Bài học N3",
  sentences: "Tập dịch câu",
  review: "Ôn tập FSRS",
  exam: "Kỳ thi JLPT",
  game: "Trò chơi",
  progress: "Tiến độ",
  general: "Khác",
};

const TOPIC_LABELS: Record<string, string> = {
  vocabulary: "Từ vựng",
  kanji: "Kanji",
  grammar: "Ngữ pháp",
  kana: "Bảng chữ cái",
};

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  return `${Math.max(1, m)} phút`;
}

function formatStudyTime(sec: number): string {
  if (!sec || sec <= 0) return "0 phút";
  if (sec < 60) return `${sec} giây`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}g ${m}p`;
  return `${m} phút`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Chưa có";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortDay(ymd: string): string {
  const parts = ymd.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : ymd;
}

function actionBadgeLabel(action: string): { text: string; tone: string } {
  switch (action) {
    case "UPDATE_ROLE": return { text: "Đổi quyền", tone: "badge-info" };
    case "LOCK_USER": return { text: "Khóa TK", tone: "badge-danger" };
    case "UNLOCK_USER": return { text: "Mở khóa", tone: "badge-success" };
    case "RESET_PASSWORD": return { text: "Đặt lại MK", tone: "badge-warn" };
    case "REVOKE_SESSIONS": return { text: "Thu hồi phiên", tone: "badge-warn" };
    case "DELETE_USER": return { text: "Xóa TK", tone: "badge-danger" };
    case "PURGE_SESSIONS": return { text: "Dọn phiên", tone: "badge-info" };
    default: return { text: action, tone: "badge-info" };
  }
}

interface Props {
  onOpenAuth: () => void;
  onOpenLearnerView?: () => void;
  expandedActions?: ReactNode;
}

export function AdminPage({ onOpenAuth, onOpenLearnerView, expandedActions }: Props) {
  const { user, authChecked } = useApp();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null);
  const [examResults, setExamResults] = useState<AdminStudentExamResult[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // User filters & inline controls
  const [userQuery, setUserQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [resetTarget, setResetTarget] = useState<AdminUserSummary | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Exam results & forgotten vocab filters
  const [examQuery, setExamQuery] = useState("");
  const [examLevelFilter, setExamLevelFilter] = useState("");
  const [examTypeFilter, setExamTypeFilter] = useState("");
  const [examPassFilter, setExamPassFilter] = useState("");
  const [weakTopicFilter, setWeakTopicFilter] = useState("");

  // Per-user deep-dive detail modal
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<AdminUserDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const isAdmin = user?.role === "admin";

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ov, us, exams, logs] = await Promise.all([
        adminApi.overview(),
        adminApi.users(userQuery, roleFilter, statusFilter),
        adminApi.examResults(examLevelFilter, examTypeFilter, examQuery, 100),
        adminApi.auditLogs(60),
      ]);
      setOverview(ov);
      setUsersData(us);
      setExamResults(exams);
      setAuditLogs(logs);
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "Không thể tải dữ liệu quản trị." });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, userQuery, roleFilter, statusFilter, examLevelFilter, examTypeFilter, examQuery]);

  useEffect(() => {
    if (!isAdmin) return;
    const t = setTimeout(() => { loadAll(); }, 120);
    return () => clearTimeout(t);
  }, [isAdmin, loadAll]);

  const openUserDetail = useCallback(async (id: string) => {
    setDetailUserId(id);
    setDetailData(null);
    setDetailLoading(true);
    try {
      const d = await adminApi.userDetail(id);
      setDetailData(d);
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "Không thể tải chi tiết học viên." });
      setDetailUserId(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!detailUserId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailUserId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailUserId]);

  async function runAction(id: string, fn: () => Promise<string>) {
    setBusyId(id);
    setBanner(null);
    try {
      const msg = await fn();
      setBanner({ ok: true, text: msg });
      setConfirmDeleteId(null);
      await loadAll();
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "Thao tác thất bại." });
    } finally {
      setBusyId(null);
    }
  }

  function exportReportJson() {
    if (!overview || !usersData) return;
    const payload = {
      exportedAtUtc: new Date().toISOString(),
      overview,
      users: usersData.users,
      guestSummary: usersData.guestSummary,
      examResults,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nihongo-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBanner({ ok: true, text: "Đã xuất báo cáo tổng hợp quản trị (.json)." });
  }

  if (!authChecked) {
    return (
      <div className="card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
        Đang kiểm tra quyền quản trị…
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: "24px auto", textAlign: "center", padding: "30px 24px" }}>
        <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Khu vực quản trị</div>
        <h2 style={{ margin: "8px 0 6px", fontSize: 22 }}>
          {user ? "Tài khoản chưa có quyền Admin" : "Cần đăng nhập tài khoản Quản trị"}
        </h2>
        <p className="page-sub" style={{ lineHeight: 1.6 }}>
          {user
            ? `Bạn đang đăng nhập bằng tài khoản @${user.username} (Học viên). Hãy đăng nhập bằng tài khoản Quản trị viên để xem thống kê và quản lý hệ thống.`
            : "Tài khoản đầu tiên đăng ký trên hệ thống sẽ tự động được cấp quyền Quản trị viên (Admin). Hãy đăng nhập hoặc đăng ký ngay."}
        </p>
        <div style={{ marginTop: 18 }}>
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            {user ? "Đổi sang tài khoản Admin" : "Đăng nhập / Đăng ký Admin"}
          </button>
        </div>
      </div>
    );
  }

  const maxLevelVocab = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.vocabByLevel[lv] ?? 0)) : 1;
  const maxLevelKanji = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.kanjiByLevel[lv] ?? 0)) : 1;
  const maxLevelGrammar = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.grammarByLevel[lv] ?? 0)) : 1;

  const filteredExams = examResults.filter((ex) => {
    if (examPassFilter === "passed") return ex.passed;
    if (examPassFilter === "failed") return !ex.passed;
    return true;
  });

  const filteredGlobalWeak = (overview?.topGlobalWeaknesses ?? []).filter((w) =>
    !weakTopicFilter || w.topic.toLowerCase() === weakTopicFilter
  );

  return (
    <div className="admin-page">
      {/* Header Bar */}
      <div className="admin-head-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h1 className="page-title mobile-hide-title" style={{ fontSize: 22 }}>Quản trị hệ thống</h1>
          <span className="badge badge-danger">Admin · @{user.username}</span>
          {overview && <span className="badge badge-info desktop-only">{overview.backendName}</span>}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginLeft: "auto" }}>
          {onOpenLearnerView && (
            <button type="button" className="btn btn-secondary btn-compact" onClick={onOpenLearnerView}>
              ← Giao diện học viên
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-compact" disabled={loading} onClick={loadAll}>
            {loading ? "Đang tải…" : "Làm mới ↻"}
          </button>
          <button type="button" className="btn btn-secondary btn-compact desktop-only" disabled={!overview} onClick={exportReportJson}>
            Xuất JSON
          </button>
          {expandedActions}
        </div>
      </div>

      {/* 4 Clean Section Tabs */}
      <div className="admin-tabs-bar" role="tablist" aria-label="Chức năng quản trị">
        {(
          [
            ["overview", "Tổng quan"],
            ["users", `Người dùng (${overview?.totalUsers ?? 0})`],
            ["results", `Kết quả thi & Hay quên (${(overview?.totalJlptExams ?? 0) + (overview?.totalQuizAttempts ?? 0)})`],
            ["system", "Hệ thống & Nhật ký"],
          ] as [AdminTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`admin-tab-btn ${tab === id ? "active" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {banner && (
        <div className={`auth-alert ${banner.ok ? "auth-alert--ok" : "auth-alert--err"}`} style={{ marginBottom: 12 }}>
          {banner.text}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW — FORGOTTEN VOCAB, EXAM RESULTS, STUDY TIME & KPIs  */}
      {/* =================================================================== */}
      {tab === "overview" && overview && (
        <div style={{ display: "grid", gap: 14 }}>
          <div className="admin-kpi-grid">
            <div className="card admin-kpi-card">
              <div className="eyebrow">Tài khoản &amp; Phiên</div>
              <div className="admin-kpi-value">{overview.totalUsers}</div>
              <div className="admin-kpi-sub">
                {overview.activeSessions} phiên mở · +{overview.newUsersLast7Days} tuần này · {overview.disabledUsers} khóa
              </div>
            </div>

            <div className="card admin-kpi-card">
              <div className="eyebrow">Tổng thời gian học</div>
              <div className="admin-kpi-value" style={{ color: "var(--info)" }}>
                {formatStudyTime(overview.totalStudySeconds)}
              </div>
              <div className="admin-kpi-sub">
                Hôm nay: {formatStudyTime(overview.totalStudySecondsToday)} · Toàn học viên
              </div>
            </div>

            <div className="card admin-kpi-card">
              <div className="eyebrow">Kanji &amp; Từ vựng nhớ</div>
              <div className="admin-kpi-value" style={{ color: "var(--accent-text)" }}>
                {(overview.totalKanjiRemembered + overview.totalVocabRemembered).toLocaleString("vi-VN")}
              </div>
              <div className="admin-kpi-sub">
                {overview.totalKanjiRemembered} Kanji · {overview.totalVocabRemembered} Từ · {overview.totalFsrsCards} FSRS
              </div>
            </div>

            <div className="card admin-kpi-card">
              <div className="eyebrow">Kỳ thi JLPT &amp; Bài test</div>
              <div className="admin-kpi-value" style={{ color: "var(--success)" }}>
                {overview.totalJlptExams + overview.totalQuizAttempts}
              </div>
              <div className="admin-kpi-sub">
                JLPT: {overview.totalJlptExams} ({overview.jlptPassRatePercent}% đỗ) · Quiz: {overview.totalQuizAttempts} ({overview.avgQuizAccuracyPercent}% đúng)
              </div>
            </div>
          </div>

          {/* Highlight row: Forgotten Vocabulary + Recent Student Test/JLPT Results */}
          <div className="admin-two-col">
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <div>
                  <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Thống kê điểm yếu chung</div>
                  <h2 style={{ margin: "2px 0 0", fontSize: 16 }}>Từ vựng mọi người hay quên nhất</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("results")}>
                  Xem tất cả →
                </button>
              </div>

              {overview.topForgottenVocab.length === 0 ? (
                <div className="admin-empty">Chưa có từ vựng nào bị trả lời sai từ học viên.</div>
              ) : (
                <div className="admin-weak-list">
                  {overview.topForgottenVocab.slice(0, 7).map((w, idx) => (
                    <div key={w.itemKey} className="admin-weak-row">
                      <span className="admin-rank-num">{idx + 1}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
                          <span className="jp" style={{ fontSize: 16, fontWeight: 700 }}>{w.prompt}</span>
                          {w.hint && <span className="jp" style={{ fontSize: 12, color: "var(--muted)" }}>{w.hint}</span>}
                          {w.level && <span className="badge badge-info" style={{ fontSize: 10 }}>{w.level}</span>}
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>{w.answer}</div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--danger)" }}>{w.totalWrong} lần quên</div>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>{w.learnersCount} học viên · {w.accuracyPercent}% đúng</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <div>
                  <div className="eyebrow" style={{ color: "var(--success)" }}>Theo dõi năng lực</div>
                  <h2 style={{ margin: "2px 0 0", fontSize: 16 }}>Kết quả bài test &amp; JLPT gần nhất</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("results")}>
                  Chi tiết →
                </button>
              </div>

              {overview.recentExamResults.length === 0 ? (
                <div className="admin-empty">Chưa có học viên nào làm kỳ thi JLPT hoặc bài kiểm tra.</div>
              ) : (
                <div className="admin-weak-list">
                  {overview.recentExamResults.slice(0, 7).map((ex) => (
                    <div key={`${ex.examType}-${ex.id}`} className="admin-weak-row">
                      <span className={`badge ${ex.examType === "JLPT" ? "badge-danger" : "badge-info"}`} style={{ fontSize: 10.5 }}>
                        {ex.examType === "JLPT" ? `JLPT ${ex.level}` : `Quiz ${ex.level}`}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <button
                          type="button"
                          className="admin-link-btn"
                          onClick={() => openUserDetail(ex.userId)}
                          title="Xem hồ sơ chi tiết học viên này"
                        >
                          {ex.displayName} <span style={{ color: "var(--muted)", fontWeight: 500 }}>@{ex.username}</span>
                        </button>
                        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          Đúng {ex.correctCount}/{ex.totalQuestions} ({ex.accuracyPercent}%) · {formatDateTime(ex.completedAtUtc)}
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: ex.passed ? "var(--success)" : "var(--danger)" }}>
                          {ex.score}/{ex.maxScore}
                        </div>
                        <span className={`badge ${ex.passed ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10 }}>
                          {ex.passed ? "ĐỖ" : "CHƯA ĐẠT"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* JLPT Content Distribution & Recent Audit Logs */}
          <div className="admin-two-col">
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
                <div>
                  <div className="eyebrow">Phân bổ kho học liệu</div>
                  <h2 style={{ margin: "2px 0 0", fontSize: 16 }}>Từ vựng · Kanji · Ngữ pháp (N5–N1)</h2>
                </div>
                <span className="badge badge-info">
                  {(overview.content.vocabTotal + overview.content.kanjiTotal + overview.content.grammarTotal).toLocaleString("vi-VN")} mục
                </span>
              </div>

              <div className="admin-level-bars">
                {LEVELS.map((lv) => {
                  const v = overview.content.vocabByLevel[lv] ?? 0;
                  const k = overview.content.kanjiByLevel[lv] ?? 0;
                  const g = overview.content.grammarByLevel[lv] ?? 0;
                  return (
                    <div key={lv} className="admin-level-row">
                      <span className="admin-level-tag">{lv}</span>
                      <div className="admin-bar-stack">
                        <div className="admin-bar-line" title={`Từ vựng ${lv}: ${v}`}>
                          <span className="admin-bar-fill admin-bar-fill--vocab" style={{ width: `${Math.max(4, (v * 100) / maxLevelVocab)}%` }} />
                          <span className="admin-bar-num">{v} từ</span>
                        </div>
                        <div className="admin-bar-line" title={`Kanji ${lv}: ${k}`}>
                          <span className="admin-bar-fill admin-bar-fill--kanji" style={{ width: `${Math.max(4, (k * 100) / maxLevelKanji)}%` }} />
                          <span className="admin-bar-num">{k} Kanji</span>
                        </div>
                        <div className="admin-bar-line" title={`Ngữ pháp ${lv}: ${g}`}>
                          <span className="admin-bar-fill admin-bar-fill--grammar" style={{ width: `${Math.max(4, (g * 100) / maxLevelGrammar)}%` }} />
                          <span className="admin-bar-num">{g} NP</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div>
                  <div className="eyebrow">Kiểm soát vận hành</div>
                  <h2 style={{ margin: "2px 0 0", fontSize: 16 }}>Nhật ký quản trị gần nhất</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("system")}>
                  Xem toàn bộ →
                </button>
              </div>
              {overview.recentAuditLogs.length === 0 ? (
                <div className="admin-empty">Chưa có thao tác quản trị nào được ghi nhận.</div>
              ) : (
                <div className="admin-audit-list">
                  {overview.recentAuditLogs.slice(0, 6).map((log) => {
                    const b = actionBadgeLabel(log.action);
                    return (
                      <div key={log.id} className="admin-audit-row">
                        <span className={`badge ${b.tone}`} style={{ fontSize: 10.5 }}>{b.text}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13 }}>
                            <strong>@{log.adminUsername}</strong> → <strong>{log.target}</strong>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)" }}>{log.detail}</div>
                        </div>
                        <span style={{ fontSize: 11.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
                          {formatDateTime(log.createdAtUtc)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: USER MANAGEMENT & PER-USER DETAILED INSPECTOR                */}
      {/* =================================================================== */}
      {tab === "users" && (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="card" style={{ padding: "12px 14px" }}>
            <div className="admin-filter-row">
              <div style={{ flex: "1 1 220px", minWidth: 180 }}>
                <SearchInput
                  value={userQuery}
                  onChange={setUserQuery}
                  placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị…"
                  ariaLabel="Tìm người dùng"
                />
              </div>
              <select className="search-input" style={{ width: "auto", minHeight: 38 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Lọc vai trò">
                <option value="">Tất cả vai trò</option>
                <option value="admin">Quản trị viên</option>
                <option value="user">Học viên</option>
              </select>
              <select className="search-input" style={{ width: "auto", minHeight: 38 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Lọc trạng thái">
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="disabled">Đang bị khóa</option>
              </select>
            </div>
          </div>

          {usersData?.guestSummary && (
            <div className="card admin-guest-strip">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="badge badge-warn">Khách</span>
                  <strong>{usersData.guestSummary.displayName}</strong>
                </div>
                <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
                  Thời gian: <strong>{formatStudyTime(usersData.guestSummary.studySecondsTotal)}</strong> · Kanji:{" "}
                  <strong>{usersData.guestSummary.kanjiRemembered}</strong> · Từ vựng:{" "}
                  <strong>{usersData.guestSummary.vocabRemembered}</strong> · FSRS:{" "}
                  <strong>{usersData.guestSummary.fsrsCards}</strong> · JLPT:{" "}
                  <strong>{usersData.guestSummary.jlptExamsCount}</strong> · Điểm yếu:{" "}
                  <strong>{usersData.guestSummary.weakItemsCount}</strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => openUserDetail(usersData.guestSummary.id)}
              >
                Xem chi tiết →
              </button>
            </div>
          )}

          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Vai trò &amp; Trạng thái</th>
                    <th>Thời gian học</th>
                    <th>Kanji &amp; Tiến độ</th>
                    <th>Hay sai &amp; Kỳ thi</th>
                    <th style={{ textAlign: "right" }}>Kiểm soát</th>
                  </tr>
                </thead>
                <tbody>
                  {!usersData || usersData.users.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                        Không tìm thấy tài khoản nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    usersData.users.map((u) => {
                      const isSelf = u.id === user.id;
                      const isBusy = busyId === u.id;
                      return (
                        <tr key={u.id} className={u.isDisabled ? "is-disabled-row" : ""}>
                          <td>
                            <button
                              type="button"
                              className="admin-link-btn"
                              onClick={() => openUserDetail(u.id)}
                              title="Bấm để xem thống kê chi tiết học viên"
                            >
                              {u.displayName} {isSelf && <span className="badge badge-info" style={{ fontSize: 10 }}>Bạn</span>}
                            </button>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>
                              @{u.username} · {u.activeSessions} phiên · ĐN: {formatDateTime(u.lastLoginAtUtc)}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                              <span className={`badge ${u.role === "admin" ? "badge-danger" : "badge-info"}`}>
                                {u.role === "admin" ? "Admin" : "Học viên"}
                              </span>
                              <span className={`badge ${u.isDisabled ? "badge-warn" : "badge-success"}`}>
                                {u.isDisabled ? "Đã khóa" : "Hoạt động"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--info)" }}>
                              {formatStudyTime(u.studySecondsTotal)}
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                              Hôm nay: {formatStudyTime(u.studySecondsToday)}
                            </div>
                          </td>
                          <td>
                            <div className="admin-metrics-inline">
                              <span title="Kanji nhớ"><strong>{u.kanjiRemembered}</strong> Kanji</span>
                              <span title="Từ vựng nhớ"><strong>{u.vocabRemembered}</strong> Từ</span>
                              <span title="Thẻ FSRS"><strong>{u.fsrsCards}</strong> FSRS</span>
                              <span title="Bài học N3"><strong>{u.n3Completed}</strong> N3</span>
                              <span title="XP Võ đường"><strong>{u.dojoXp}</strong> XP</span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12.5 }}>
                              <span style={{ color: u.weakItemsCount > 0 ? "var(--danger)" : "var(--muted)", fontWeight: 700 }}>
                                {u.weakItemsCount} lỗi
                              </span>
                              {u.topWeakTopic && (
                                <span style={{ color: "var(--muted)" }}> · Hay sai: {TOPIC_LABELS[u.topWeakTopic] ?? u.topWeakTopic}</span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                              JLPT: <strong>{u.jlptExamsCount}</strong>
                              {u.bestJlptScore !== null && ` (cao nhất ${u.bestJlptScore}/180)`} · Quiz: <strong>{u.quizAttempts}</strong>
                            </div>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-compact"
                                onClick={() => openUserDetail(u.id)}
                              >
                                Chi tiết
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-compact"
                                disabled={isBusy}
                                title={u.role === "admin" ? "Hạ xuống Học viên" : "Cấp quyền Admin"}
                                onClick={() =>
                                  runAction(u.id, async () => {
                                    const next = u.role === "admin" ? "user" : "admin";
                                    await adminApi.updateRole(u.id, next);
                                    return `Đã đổi vai trò @${u.username} sang ${next === "admin" ? "Admin" : "Học viên"}.`;
                                  })
                                }
                              >
                                {u.role === "admin" ? "Gỡ Admin" : "Cấp Admin"}
                              </button>

                              {!isSelf && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-compact"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runAction(u.id, async () => {
                                      await adminApi.setDisabled(u.id, !u.isDisabled);
                                      return u.isDisabled
                                        ? `Đã mở khóa tài khoản @${u.username}.`
                                        : `Đã khóa tài khoản @${u.username} và đăng xuất mọi phiên.`;
                                    })
                                  }
                                >
                                  {u.isDisabled ? "Mở khóa" : "Khóa"}
                                </button>
                              )}

                              <button
                                type="button"
                                className="btn btn-secondary btn-compact"
                                disabled={isBusy}
                                onClick={() => { setResetTarget(u); setNewPassword(""); }}
                              >
                                Đổi MK
                              </button>

                              <button
                                type="button"
                                className="btn btn-secondary btn-compact"
                                disabled={isBusy}
                                title="Đăng xuất tất cả thiết bị của tài khoản này"
                                onClick={() =>
                                  runAction(u.id, async () => {
                                    const res = await adminApi.revokeSessions(u.id);
                                    return `Đã thu hồi ${res.revoked} phiên đăng nhập của @${u.username}.`;
                                  })
                                }
                              >
                                Đăng xuất
                              </button>

                              {!isSelf && (
                                confirmDeleteId === u.id ? (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-compact"
                                    style={{ background: "var(--danger)", borderColor: "var(--danger)" }}
                                    disabled={isBusy}
                                    onClick={() =>
                                      runAction(u.id, async () => {
                                        await adminApi.deleteUser(u.id);
                                        return `Đã xóa hoàn toàn tài khoản @${u.username}.`;
                                      })
                                    }
                                  >
                                    Xác nhận xóa
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-compact"
                                    style={{ color: "var(--danger)" }}
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteId(u.id)}
                                  >
                                    Xóa
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: EXAM RESULTS, FORGOTTEN VOCABULARY & CONTENT INVENTORY       */}
      {/* =================================================================== */}
      {tab === "results" && overview && (
        <div style={{ display: "grid", gap: 14 }}>
          {/* All Student Exam Results (JLPT + Quiz 10) */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <div className="eyebrow" style={{ color: "var(--success)" }}>Kết quả kiểm tra toàn hệ thống</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 17 }}>Bảng điểm Kỳ thi JLPT &amp; Bài test của học viên</h2>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="badge badge-info">{overview.totalJlptExams} kỳ thi JLPT</span>
                <span className="badge badge-success">Đỗ JLPT: {overview.jlptPassRatePercent}%</span>
                <span className="badge badge-warn">{overview.totalQuizAttempts} Quiz 10</span>
              </div>
            </div>

            <div className="admin-filter-row" style={{ marginBottom: 12 }}>
              <div style={{ flex: "1 1 200px", minWidth: 160 }}>
                <SearchInput value={examQuery} onChange={setExamQuery} placeholder="Lọc theo tên học viên…" ariaLabel="Tìm học viên theo kết quả thi" />
              </div>
              <select className="search-input" style={{ width: "auto", minHeight: 38 }} value={examTypeFilter} onChange={(e) => setExamTypeFilter(e.target.value)} aria-label="Loại bài test">
                <option value="">Tất cả loại bài</option>
                <option value="JLPT">Kỳ thi JLPT chuẩn</option>
                <option value="Quiz10">Kiểm tra Quiz 10</option>
              </select>
              <select className="search-input" style={{ width: "auto", minHeight: 38 }} value={examLevelFilter} onChange={(e) => setExamLevelFilter(e.target.value)} aria-label="Cấp độ JLPT">
                <option value="">Tất cả cấp N</option>
                {LEVELS.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
              </select>
              <select className="search-input" style={{ width: "auto", minHeight: 38 }} value={examPassFilter} onChange={(e) => setExamPassFilter(e.target.value)} aria-label="Kết quả">
                <option value="">Đỗ &amp; Chưa đạt</option>
                <option value="passed">Chỉ bài ĐỖ</option>
                <option value="failed">Chỉ bài CHƯA ĐẠT</option>
              </select>
            </div>

            {filteredExams.length === 0 ? (
              <div className="admin-empty">Chưa có kết quả bài thi nào khớp bộ lọc.</div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Học viên</th>
                      <th>Bài thi</th>
                      <th>Điểm số</th>
                      <th>Chi tiết 4 phần thi JLPT</th>
                      <th>Thời gian</th>
                      <th>Ngày thi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExams.map((ex) => (
                      <tr key={`${ex.examType}-${ex.id}`}>
                        <td>
                          <button type="button" className="admin-link-btn" onClick={() => openUserDetail(ex.userId)}>
                            {ex.displayName}
                          </button>
                          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>@{ex.username}</div>
                        </td>
                        <td>
                          <span className={`badge ${ex.examType === "JLPT" ? "badge-danger" : "badge-info"}`}>
                            {ex.examType === "JLPT" ? `JLPT ${ex.level}` : `Quiz ${ex.level}`}
                          </span>
                          {ex.examType === "JLPT" && (
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginTop: 3 }}>
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                                {ex.mode === "quick"
                                  ? "Thi nhanh"
                                  : ex.mode === "weakness"
                                    ? "Điểm yếu"
                                    : ex.mode === "section"
                                      ? `Chuyên sâu ${ex.focusSection || ""}`
                                      : "Đề chuẩn"}
                              </span>
                              {ex.strictMode && (
                                <span
                                  className={`badge ${(ex.focusViolations ?? 0) > 0 ? "badge-warn" : "badge-success"}`}
                                  style={{ fontSize: 9.5 }}
                                  title={
                                    (ex.focusViolations ?? 0) > 0
                                      ? `Rời cửa sổ thi ${ex.focusViolations} lần (${ex.focusAwaySeconds ?? 0}s)`
                                      : "Phòng thi chuẩn · Tập trung 100%"
                                  }
                                >
                                  {(ex.focusViolations ?? 0) > 0
                                    ? `Rời tab: ${ex.focusViolations} (${ex.focusAwaySeconds ?? 0}s)`
                                    : "Phòng thi chuẩn"}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <strong style={{ fontSize: 15, color: ex.passed ? "var(--success)" : "var(--danger)" }}>
                              {ex.score}/{ex.maxScore}
                            </strong>
                            <span className={`badge ${ex.passed ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10 }}>
                              {ex.passed ? "ĐỖ" : "TRƯỢT"}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                            Đúng {ex.correctCount}/{ex.totalQuestions} ({ex.accuracyPercent}%)
                          </div>
                        </td>
                        <td>
                          {ex.sections.length > 0 ? (
                            <div className="admin-section-pills">
                              {ex.sections.map((s) => (
                                <span
                                  key={s.key}
                                  className={`admin-sec-chip ${s.passedSection ? "" : "is-fail"}`}
                                  title={`${s.titleVi}: đúng ${s.correct}/${s.total} (tối thiểu ${s.minPassScore}/${s.maxScore}đ)`}
                                >
                                  {s.titleVi}: <strong>{s.score}/{s.maxScore}</strong>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--muted)" }}>Trắc nghiệm từ vựng 10 câu</span>
                          )}
                        </td>
                        <td style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>
                          {ex.durationSeconds > 0 ? formatStudyTime(ex.durationSeconds) : "—"}
                        </td>
                        <td style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>
                          {formatDateTime(ex.completedAtUtc)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Global Most-Forgotten Words & Weak Items */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <div>
                <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Phân tích lỗi sai toàn hệ thống</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 17 }}>Top từ vựng &amp; kiến thức mọi người hay quên</h2>
              </div>
              <select
                className="search-input"
                style={{ width: "auto", minHeight: 34 }}
                value={weakTopicFilter}
                onChange={(e) => setWeakTopicFilter(e.target.value)}
                aria-label="Lọc chủ đề hay quên"
              >
                <option value="">Tất cả chủ đề</option>
                <option value="vocabulary">Chỉ Từ vựng</option>
                <option value="kanji">Chỉ Kanji</option>
                <option value="grammar">Chỉ Ngữ pháp</option>
                <option value="kana">Chỉ Bảng chữ cái</option>
              </select>
            </div>

            {filteredGlobalWeak.length === 0 ? (
              <div className="admin-empty">Chưa có dữ liệu mục hay quên theo bộ lọc này.</div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Từ vựng / Kiến thức</th>
                      <th>Nghĩa / Đáp án</th>
                      <th>Loại · Cấp</th>
                      <th>Số người sai</th>
                      <th>Tổng lượt quên</th>
                      <th>Tỷ lệ đúng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGlobalWeak.map((w, idx) => (
                      <tr key={w.itemKey}>
                        <td style={{ fontWeight: 700, color: "var(--muted)" }}>{idx + 1}</td>
                        <td>
                          <span className="jp" style={{ fontSize: 17, fontWeight: 700 }}>{w.prompt}</span>
                          {w.hint && <span className="jp" style={{ fontSize: 12, color: "var(--muted)", marginLeft: 6 }}>{w.hint}</span>}
                        </td>
                        <td style={{ fontSize: 13 }}>{w.answer}</td>
                        <td>
                          <span className="badge badge-info" style={{ fontSize: 10.5 }}>
                            {(TOPIC_LABELS[w.topic.toLowerCase()] ?? w.topic)}{w.level ? ` · ${w.level}` : ""}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{w.learnersCount} học viên</td>
                        <td style={{ fontWeight: 700, color: "var(--danger)" }}>{w.totalWrong}</td>
                        <td>
                          <span className={`badge ${w.accuracyPercent >= 70 ? "badge-success" : w.accuracyPercent >= 40 ? "badge-warn" : "badge-danger"}`}>
                            {w.accuracyPercent}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Content Inventory Compact Strip */}
          <div className="admin-content-grid">
            <div className="card admin-kpi-card">
              <div className="eyebrow">Từ vựng JLPT</div>
              <div className="admin-kpi-value">{overview.content.vocabTotal.toLocaleString("vi-VN")}</div>
              <div className="admin-kpi-sub">Minna: {overview.content.minnaLessons} bài ({overview.content.minnaItems} từ)</div>
            </div>
            <div className="card admin-kpi-card">
              <div className="eyebrow">Kho chữ Kanji</div>
              <div className="admin-kpi-value">{overview.content.kanjiTotal.toLocaleString("vi-VN")}</div>
              <div className="admin-kpi-sub">N5–N1 kèm nét vẽ, bộ thủ &amp; từ ghép</div>
            </div>
            <div className="card admin-kpi-card">
              <div className="eyebrow">Ngữ pháp JLPT</div>
              <div className="admin-kpi-value">{overview.content.grammarTotal.toLocaleString("vi-VN")}</div>
              <div className="admin-kpi-sub">{overview.content.grammarEnriched} mẫu làm giàu ví dụ</div>
            </div>
            <div className="card admin-kpi-card">
              <div className="eyebrow">Khóa N3 &amp; Đọc dịch</div>
              <div className="admin-kpi-value">{overview.content.n3Lessons} / {overview.content.sentenceLessons}</div>
              <div className="admin-kpi-sub">{overview.content.classroomSources} bộ tài liệu lớp học</div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: SYSTEM HEALTH & FULL AUDIT LOG                               */}
      {/* =================================================================== */}
      {tab === "system" && overview && (
        <div style={{ display: "grid", gap: 14 }}>
          <div className="admin-two-col">
            <div className="card">
              <div className="eyebrow">Thông số máy chủ</div>
              <h2 style={{ margin: "2px 0 12px", fontSize: 16 }}>Trạng thái hệ thống hiện tại</h2>
              <div className="admin-kv-list">
                <div className="admin-kv-row"><span>Cơ sở dữ liệu</span><strong>{overview.backendName} ({overview.databaseName})</strong></div>
                <div className="admin-kv-row"><span>Thời gian chạy</span><strong>{formatUptime(overview.uptimeSeconds)}</strong></div>
                <div className="admin-kv-row"><span>Khởi động lúc</span><strong>{formatDateTime(overview.startedAtUtc)}</strong></div>
                <div className="admin-kv-row"><span>Bộ nhớ RAM API</span><strong>{overview.memoryMb} MB</strong></div>
                <div className="admin-kv-row"><span>Phiên đăng nhập mở</span><strong>{overview.activeSessions} phiên</strong></div>
                <div className="admin-kv-row">
                  <span>Thư mục dữ liệu</span>
                  <code style={{ fontSize: 11.5, wordBreak: "break-all" }}>{overview.dataRoot}</code>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="eyebrow">Bảo trì &amp; Báo cáo</div>
              <h2 style={{ margin: "2px 0 12px", fontSize: 16 }}>Thao tác nhanh cho Quản trị viên</h2>
              <div style={{ display: "grid", gap: 10 }}>
                <div className="admin-tool-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Dọn phiên đăng nhập đã hết hạn</div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Xóa token quá hạn 30 ngày để giữ bảng phiên luôn gọn nhẹ.</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busyId === "purge"}
                    onClick={() =>
                      runAction("purge", async () => {
                        const res = await adminApi.purgeExpiredSessions();
                        return `Đã dọn ${res.purged} phiên đăng nhập hết hạn.`;
                      })
                    }
                  >
                    Dọn ngay
                  </button>
                </div>

                <div className="admin-tool-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Xuất báo cáo tổng hợp (.json)</div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Lưu toàn bộ thống kê thời gian học, người dùng, điểm JLPT &amp; nhật ký.</div>
                  </div>
                  <button type="button" className="btn btn-primary btn-compact" onClick={exportReportJson}>
                    Tải xuống
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div>
                <div className="eyebrow">Audit Log</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 16 }}>Lịch sử thao tác quản trị ({auditLogs.length})</h2>
              </div>
            </div>
            {auditLogs.length === 0 ? (
              <div className="admin-empty">Chưa có thao tác quản trị nào.</div>
            ) : (
              <div className="admin-audit-list">
                {auditLogs.map((log) => {
                  const b = actionBadgeLabel(log.action);
                  return (
                    <div key={log.id} className="admin-audit-row">
                      <span className={`badge ${b.tone}`} style={{ fontSize: 10.5 }}>{b.text}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13 }}>
                          <strong>@{log.adminUsername}</strong> tác động lên <strong>{log.target}</strong>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>{log.detail}</div>
                      </div>
                      <span style={{ fontSize: 11.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
                        {formatDateTime(log.createdAtUtc)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: PER-USER DETAILED ANALYTICS INSPECTOR                        */}
      {/* =================================================================== */}
      {detailUserId && (
        <div className="modal-backdrop" onClick={() => setDetailUserId(null)} role="dialog" aria-modal="true" aria-label="Thống kê chi tiết học viên">
          <div className="modal-sheet admin-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
              <div>
                <div className="eyebrow">Hồ sơ chi tiết học viên</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 21 }}>
                  {detailData ? detailData.user.displayName : "Đang tải hồ sơ…"}
                  {detailData && (
                    <span style={{ fontSize: 13.5, fontWeight: 500, color: "var(--muted)", marginLeft: 8 }}>
                      @{detailData.user.username}
                    </span>
                  )}
                </h2>
              </div>
              <button type="button" className="modal-close-btn" aria-label="Đóng" onClick={() => setDetailUserId(null)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {detailLoading || !detailData ? (
              <div style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>Đang tổng hợp dữ liệu chi tiết…</div>
            ) : (
              <div style={{ display: "grid", gap: 14 }}>
                {/* Top 4 summary stats */}
                <div className="admin-detail-kpi-grid">
                  <div className="admin-detail-kpi">
                    <div className="eyebrow">Thời gian học</div>
                    <strong style={{ color: "var(--info)" }}>{formatStudyTime(detailData.user.studySecondsTotal)}</strong>
                    <span>Hôm nay: {formatStudyTime(detailData.user.studySecondsToday)} · {detailData.studySessionsCount} phiên</span>
                  </div>
                  <div className="admin-detail-kpi">
                    <div className="eyebrow">Kanji đã nhớ</div>
                    <strong style={{ color: "var(--accent-text)" }}>{detailData.user.kanjiRemembered} chữ</strong>
                    <span>Từ vựng: {detailData.user.vocabRemembered} · Kana: {detailData.user.kanaRemembered}/92</span>
                  </div>
                  <div className="admin-detail-kpi">
                    <div className="eyebrow">Thẻ FSRS &amp; N3</div>
                    <strong>{detailData.user.fsrsCards} thẻ</strong>
                    <span>{detailData.fsrsDueCount} đến hạn · {detailData.fsrsTotalLapses} lần quên · {detailData.user.n3Completed} N3</span>
                  </div>
                  <div className="admin-detail-kpi">
                    <div className="eyebrow">Kỳ thi &amp; Điểm yếu</div>
                    <strong style={{ color: "var(--success)" }}>
                      {detailData.jlptExams.length} JLPT · {detailData.quizAttempts.length} Quiz
                    </strong>
                    <span>{detailData.user.weakItemsCount} mục hay sai · {detailData.user.dojoXp} XP</span>
                  </div>
                </div>

                {/* 7-day Study Chart + Study by Page */}
                <div className="admin-two-col">
                  <div className="admin-subcard">
                    <div className="eyebrow" style={{ marginBottom: 8 }}>Thời gian học 7 ngày gần nhất</div>
                    {(() => {
                      const maxSec = Math.max(60, ...detailData.studyDaily.map((d) => d.seconds));
                      return (
                        <div className="admin-7day-chart">
                          {detailData.studyDaily.map((d) => {
                            const pct = Math.round((d.seconds * 100) / maxSec);
                            return (
                              <div key={d.date} className="admin-7day-col" title={`${d.date}: ${formatStudyTime(d.seconds)}`}>
                                <span className="admin-7day-val">{d.seconds > 0 ? `${Math.max(1, Math.round(d.seconds / 60))}p` : "0"}</span>
                                <div className="admin-7day-track">
                                  <div className="admin-7day-bar" style={{ height: `${Math.max(d.seconds > 0 ? 10 : 2, pct)}%` }} />
                                </div>
                                <span className="admin-7day-lbl">{formatShortDay(d.date)}</span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="admin-subcard">
                    <div className="eyebrow" style={{ marginBottom: 8 }}>Phân bổ thời gian theo mục học</div>
                    {Object.keys(detailData.studyByPage).length === 0 ? (
                      <div className="admin-empty" style={{ padding: 14 }}>Chưa ghi nhận thời lượng theo từng mục.</div>
                    ) : (
                      <div style={{ display: "grid", gap: 6 }}>
                        {Object.entries(detailData.studyByPage)
                          .sort((a, b) => b[1] - a[1])
                          .slice(0, 6)
                          .map(([pg, sec]) => (
                            <div key={pg} className="admin-kv-row" style={{ padding: "5px 0" }}>
                              <span>{PAGE_LABELS[pg] ?? pg}</span>
                              <strong>{formatStudyTime(sec)}</strong>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Kanji Breakdown by JLPT Level */}
                <div className="admin-subcard">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <div className="eyebrow">Kanji đã nhớ theo cấp độ JLPT</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {LEVELS.map((lv) => (
                        <span key={lv} className="badge badge-info">
                          {lv}: {detailData.kanjiByLevel[lv] ?? 0}
                        </span>
                      ))}
                    </div>
                  </div>
                  {detailData.recentRememberedKanji.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Chưa đánh dấu nhớ chữ Kanji nào.</div>
                  ) : (
                    <div className="admin-kanji-pills">
                      {detailData.recentRememberedKanji.map((ch) => (
                        <span key={ch} className="admin-kanji-pill jp">{ch}</span>
                      ))}
                    </div>
                  )}
                </div>

                {/* What the user gets wrong most */}
                <div className="admin-subcard">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <div>
                      <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Hay sai cái gì?</div>
                      <h3 style={{ margin: "2px 0 0", fontSize: 15 }}>Điểm yếu cá nhân &amp; Từ hay quên</h3>
                    </div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {Object.entries(detailData.weakByTopic).map(([tp, cnt]) => (
                        <span key={tp} className="badge badge-danger" style={{ fontSize: 10.5 }}>
                          {TOPIC_LABELS[tp] ?? tp}: {cnt}
                        </span>
                      ))}
                    </div>
                  </div>

                  {detailData.topWeaknesses.length === 0 ? (
                    <div className="admin-empty" style={{ padding: 14 }}>Học viên này chưa có mục nào bị trả lời sai.</div>
                  ) : (
                    <div className="admin-weak-list">
                      {detailData.topWeaknesses.slice(0, 10).map((w) => (
                        <div key={w.itemKey} className="admin-weak-row">
                          <span className="badge badge-info" style={{ fontSize: 10 }}>
                            {TOPIC_LABELS[w.topic.toLowerCase()] ?? w.topic} {w.level}
                          </span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <span className="jp" style={{ fontSize: 15, fontWeight: 700 }}>{w.prompt}</span>
                            {w.hint && <span className="jp" style={{ fontSize: 12, color: "var(--muted)", marginLeft: 6 }}>{w.hint}</span>}
                            <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{w.answer}</div>
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <strong style={{ fontSize: 12.5, color: "var(--danger)" }}>Sai {w.wrongCount} lần</strong>
                            <div style={{ fontSize: 11, color: "var(--muted)" }}>
                              Đúng {w.accuracyPercent}%{w.consecutiveWrongs > 1 ? ` · ${w.consecutiveWrongs} liên tiếp` : ""}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* User's JLPT Exam & Quiz History */}
                <div className="admin-subcard">
                  <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 8 }}>
                    Kết quả Kỳ thi JLPT ({detailData.jlptExams.length}) &amp; Quiz 10 ({detailData.quizAttempts.length})
                  </div>
                  {detailData.jlptExams.length === 0 && detailData.quizAttempts.length === 0 ? (
                    <div className="admin-empty" style={{ padding: 14 }}>Chưa làm kỳ thi JLPT hoặc bài Quiz nào.</div>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {detailData.jlptExams.map((ex) => (
                        <div key={ex.id} className="admin-weak-row" style={{ flexWrap: "wrap" }}>
                          <span className="badge badge-danger">JLPT {ex.level}</span>
                          <div style={{ flex: 1, minWidth: 160 }}>
                            <strong>{ex.totalScore}/{ex.maxScore} điểm</strong>{" "}
                            <span className={`badge ${ex.passed ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10 }}>
                              {ex.passed ? "ĐỖ" : "CHƯA ĐẠT"}
                            </span>
                            <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                              Đúng {ex.correctCount}/{ex.totalQuestions} · {formatStudyTime(ex.durationSeconds)} · {formatDateTime(ex.completedAtUtc)}
                            </div>
                          </div>
                          <div className="admin-section-pills">
                            {ex.sections.map((s) => (
                              <span key={s.key} className={`admin-sec-chip ${s.passedSection ? "" : "is-fail"}`}>
                                {s.titleVi}: <strong>{s.score}/{s.maxScore}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}

                      {detailData.quizAttempts.slice(0, 6).map((q) => (
                        <div key={q.id} className="admin-weak-row">
                          <span className="badge badge-info">Quiz {q.level}</span>
                          <div style={{ flex: 1 }}>
                            <strong>{q.correct}/{q.total} câu đúng</strong> ({q.accuracyPercent}%)
                          </div>
                          <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{formatDateTime(q.completedAtUtc)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Reset Password Modal */}
      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)} role="dialog" aria-modal="true" aria-label="Đặt lại mật khẩu">
          <div className="modal-sheet auth-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Quản trị tài khoản</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>Đặt lại mật khẩu cho @{resetTarget.username}</h2>
              </div>
              <button type="button" className="modal-close-btn" aria-label="Đóng" onClick={() => setResetTarget(null)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className="page-sub" style={{ marginBottom: 12 }}>
              Sau khi đổi mật khẩu, tất cả phiên đăng nhập cũ của <strong>{resetTarget.displayName}</strong> sẽ tự động bị đăng xuất.
            </p>
            <input
              type="text"
              className="search-input"
              placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)…"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoFocus
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)}>Hủy</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={newPassword.length < 6 || busyId === resetTarget.id}
                onClick={() => {
                  const target = resetTarget;
                  const pwd = newPassword;
                  setResetTarget(null);
                  runAction(target.id, async () => {
                    await adminApi.resetPassword(target.id, pwd);
                    return `Đã đặt lại mật khẩu mới cho @${target.username}.`;
                  });
                }}
              >
                Lưu mật khẩu mới
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
