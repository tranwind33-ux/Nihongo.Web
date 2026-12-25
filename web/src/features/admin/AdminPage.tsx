import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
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
type UserSortKey = "newest" | "study" | "kanji" | "jlpt" | "weak";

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "N";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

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
    case "CREATE_USER": return { text: "Tạo TK", tone: "badge-success" };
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

function csvCell(val: string | number | boolean | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const lines = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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

  // User filters, sorting & menus
  const [userQuery, setUserQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [userSort, setUserSort] = useState<UserSortKey>("newest");
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createUsername, setCreateUsername] = useState("");
  const [createDisplayName, setCreateDisplayName] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createRole, setCreateRole] = useState<"user" | "admin">("user");
  const [createShowPass, setCreateShowPass] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AdminUserSummary | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetShowPass, setResetShowPass] = useState(false);

  // Exam results, weak items & audit log filters
  const [examQuery, setExamQuery] = useState("");
  const [examLevelFilter, setExamLevelFilter] = useState("");
  const [examTypeFilter, setExamTypeFilter] = useState("");
  const [examPassFilter, setExamPassFilter] = useState("");
  const [weakTopicFilter, setWeakTopicFilter] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");

  // Per-user deep-dive detail modal
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<AdminUserDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const isAdmin = user?.role === "admin";
  const initialLoadedRef = useRef(false);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ov, us, exams, logs] = await Promise.all([
        adminApi.overview(),
        adminApi.users(userQuery, roleFilter, statusFilter),
        adminApi.examResults(examLevelFilter, examTypeFilter, examQuery, 100),
        adminApi.auditLogs(80),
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

  // Initial load once when Admin enters
  useEffect(() => {
    if (!isAdmin || initialLoadedRef.current) return;
    initialLoadedRef.current = true;
    loadAll();
  }, [isAdmin, loadAll]);

  // Focused debounced fetch ONLY for users when user filters change
  useEffect(() => {
    if (!isAdmin || !initialLoadedRef.current) return;
    const t = window.setTimeout(() => {
      adminApi.users(userQuery, roleFilter, statusFilter).then(setUsersData).catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [isAdmin, userQuery, roleFilter, statusFilter]);

  // Focused debounced fetch ONLY for exam results when exam filters change
  useEffect(() => {
    if (!isAdmin || !initialLoadedRef.current) return;
    const t = window.setTimeout(() => {
      adminApi.examResults(examLevelFilter, examTypeFilter, examQuery, 100).then(setExamResults).catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [isAdmin, examLevelFilter, examTypeFilter, examQuery]);

  // Close row dropdown menu on outside click
  useEffect(() => {
    if (!openMenuUserId) return;
    const onDocClick = () => {
      setOpenMenuUserId(null);
      setConfirmDeleteId(null);
    };
    window.addEventListener("click", onDocClick);
    return () => window.removeEventListener("click", onDocClick);
  }, [openMenuUserId]);

  // Escape key closes open modals/menus
  useEffect(() => {
    if (!detailUserId && !resetTarget && !createOpen && !openMenuUserId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (resetTarget) { setResetTarget(null); return; }
      if (createOpen) { setCreateOpen(false); return; }
      if (detailUserId) { setDetailUserId(null); return; }
      if (openMenuUserId) { setOpenMenuUserId(null); setConfirmDeleteId(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailUserId, resetTarget, createOpen, openMenuUserId]);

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

  async function runAction(id: string, fn: () => Promise<string>, refreshDetailId?: string) {
    setBusyId(id);
    setBanner(null);
    try {
      const msg = await fn();
      setBanner({ ok: true, text: msg });
      setConfirmDeleteId(null);
      setOpenMenuUserId(null);
      await loadAll();
      if (refreshDetailId && detailUserId === refreshDetailId) {
        const refreshed = await adminApi.userDetail(refreshDetailId).catch(() => null);
        if (refreshed) setDetailData(refreshed);
        else setDetailUserId(null);
      }
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "Thao tác thất bại." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const u = createUsername.trim();
    if (u.length < 3) {
      setCreateError("Tên đăng nhập cần tối thiểu 3 ký tự.");
      return;
    }
    if (createPassword.length < 6) {
      setCreateError("Mật khẩu cần tối thiểu 6 ký tự.");
      return;
    }
    setBusyId("create-user");
    try {
      const created = await adminApi.createUser({
        username: u,
        password: createPassword,
        displayName: createDisplayName.trim() || u,
        role: createRole,
      });
      setCreateOpen(false);
      setCreateUsername("");
      setCreateDisplayName("");
      setCreatePassword("");
      setCreateRole("user");
      setBanner({ ok: true, text: `Đã tạo tài khoản @${created.username} (${created.role === "admin" ? "Quản trị viên" : "Học viên"}).` });
      await loadAll();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Không thể tạo tài khoản.");
    } finally {
      setBusyId(null);
    }
  }

  function handleResetPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 6) return;
    const target = resetTarget;
    const pwd = newPassword;
    setResetTarget(null);
    setNewPassword("");
    runAction(
      target.id,
      async () => {
        await adminApi.resetPassword(target.id, pwd);
        return `Đã đặt lại mật khẩu mới cho @${target.username}.`;
      },
      target.id
    );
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

  function exportUsersCsv() {
    if (!usersData) return;
    downloadCsv(
      `nihongo-hoc-vien-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Tên hiển thị", "Tên đăng nhập", "Vai trò", "Trạng thái",
        "Tổng thời gian học (phút)", "Hôm nay (phút)",
        "Kanji nhớ", "Từ vựng nhớ", "Thẻ FSRS", "Bài N3", "XP Võ đường",
        "Số điểm yếu", "Số kỳ thi JLPT", "JLPT cao nhất", "Quiz 10", "Ngày tạo", "Đăng nhập gần nhất",
      ],
      usersData.users.map((u) => [
        u.displayName,
        u.username,
        u.role === "admin" ? "Quản trị viên" : "Học viên",
        u.isDisabled ? "Đã khóa" : "Hoạt động",
        Math.round(u.studySecondsTotal / 60),
        Math.round(u.studySecondsToday / 60),
        u.kanjiRemembered,
        u.vocabRemembered,
        u.fsrsCards,
        u.n3Completed,
        u.dojoXp,
        u.weakItemsCount,
        u.jlptExamsCount,
        u.bestJlptScore ?? "",
        u.quizAttempts,
        formatDateTime(u.createdAtUtc),
        formatDateTime(u.lastLoginAtUtc),
      ])
    );
    setBanner({ ok: true, text: `Đã xuất danh sách ${usersData.users.length} tài khoản (.csv).` });
  }

  function exportExamsCsv() {
    downloadCsv(
      `nihongo-ket-qua-thi-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Học viên", "Username", "Loại", "Cấp độ", "Chế độ", "Điểm", "Tối đa", "Kết quả", "Đúng", "Tổng câu", "Tỷ lệ %", "Thời lượng (giây)", "Ngày thi"],
      filteredExams.map((ex) => [
        ex.displayName,
        ex.username,
        ex.examType,
        ex.level,
        ex.mode,
        ex.score,
        ex.maxScore,
        ex.passed ? "ĐỖ" : "CHƯA ĐẠT",
        ex.correctCount,
        ex.totalQuestions,
        ex.accuracyPercent,
        ex.durationSeconds,
        formatDateTime(ex.completedAtUtc),
      ])
    );
    setBanner({ ok: true, text: `Đã xuất ${filteredExams.length} kết quả thi (.csv).` });
  }

  const sortedUsers = useMemo(() => {
    const list = [...(usersData?.users ?? [])];
    switch (userSort) {
      case "study":
        return list.sort((a, b) => b.studySecondsTotal - a.studySecondsTotal);
      case "kanji":
        return list.sort((a, b) => (b.kanjiRemembered + b.vocabRemembered) - (a.kanjiRemembered + a.vocabRemembered));
      case "jlpt":
        return list.sort((a, b) => (b.bestJlptScore ?? -1) - (a.bestJlptScore ?? -1));
      case "weak":
        return list.sort((a, b) => b.weakItemsCount - a.weakItemsCount);
      default:
        return list.sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime());
    }
  }, [usersData, userSort]);

  const topLearners = useMemo(() => {
    return [...(usersData?.users ?? [])]
      .sort((a, b) =>
        (b.studySecondsTotal + b.kanjiRemembered * 60 + b.dojoXp) -
        (a.studySecondsTotal + a.kanjiRemembered * 60 + a.dojoXp)
      )
      .slice(0, 5);
  }, [usersData]);

  const filteredExams = useMemo(
    () =>
      examResults.filter((ex) => {
        if (examPassFilter === "passed") return ex.passed;
        if (examPassFilter === "failed") return !ex.passed;
        return true;
      }),
    [examResults, examPassFilter]
  );

  const filteredGlobalWeak = useMemo(
    () =>
      (overview?.topGlobalWeaknesses ?? []).filter(
        (w) => !weakTopicFilter || w.topic.toLowerCase() === weakTopicFilter
      ),
    [overview, weakTopicFilter]
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        log.adminUsername.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditQuery, auditActionFilter]);

  if (!authChecked) {
    return (
      <div className="card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
        Đang kiểm tra quyền quản trị…
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="card admin-gate-card">
        <div className="admin-gate-seal" aria-hidden="true">管</div>
        <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Khu vực quản trị</div>
        <h2 style={{ margin: "6px 0 8px", fontSize: 22 }}>
          {user ? "Tài khoản chưa có quyền Quản trị" : "Cần đăng nhập tài khoản Quản trị"}
        </h2>
        <p className="page-sub" style={{ lineHeight: 1.65, maxWidth: 420, margin: "0 auto" }}>
          {user
            ? `Bạn đang đăng nhập bằng tài khoản @${user.username} (Học viên). Chỉ tài khoản Quản trị viên mới có quyền xem thống kê và quản lý hệ thống.`
            : "Khu vực này dành riêng cho Quản trị viên hệ thống. Vui lòng đăng nhập bằng tài khoản Admin để tiếp tục."}
        </p>
        <div style={{ marginTop: 20, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            {user ? "Đổi tài khoản" : "Đăng nhập"}
          </button>
          {onOpenLearnerView && (
            <button type="button" className="btn btn-secondary" onClick={onOpenLearnerView}>
              ← Về trang học tập
            </button>
          )}
        </div>
      </div>
    );
  }

  const isCloudDb = overview?.backendName.toLowerCase().includes("postgres") ?? false;
  const maxLevelVocab = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.vocabByLevel[lv] ?? 0)) : 1;
  const maxLevelKanji = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.kanjiByLevel[lv] ?? 0)) : 1;
  const maxLevelGrammar = overview ? Math.max(1, ...LEVELS.map((lv) => overview.content.grammarByLevel[lv] ?? 0)) : 1;
  const systemDaily = overview?.systemStudyDaily ?? [];

  return (
    <div className="admin-page">
      {/* Unified Washi Studio Command Header */}
      <section className="card admin-hero">
        <div className="admin-hero-left">
          <div className="admin-hero-seal" aria-hidden="true">管</div>
          <div style={{ minWidth: 0 }}>
            <div className="admin-hero-eyebrow-row">
              <span className="eyebrow" style={{ color: "var(--accent-text)" }}>Nihongo Admin Console</span>
              {overview && (
                <span className={`admin-db-pill ${isCloudDb ? "is-cloud" : "is-local"}`}>
                  <span className="admin-db-dot" aria-hidden="true" />
                  {overview.backendName}
                </span>
              )}
            </div>
            <h1 className="admin-hero-title">
              Quản trị hệ thống
              <span className="admin-hero-user">@{user.username}</span>
            </h1>
          </div>
        </div>

        <div className="admin-hero-actions">
          <button
            type="button"
            className="btn btn-primary btn-compact"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            + Tạo tài khoản
          </button>
          <button type="button" className="btn btn-secondary btn-compact" disabled={loading} onClick={loadAll}>
            {loading ? "Đang tải…" : "Làm mới ↻"}
          </button>
          <button type="button" className="btn btn-secondary btn-compact desktop-only" disabled={!overview} onClick={exportReportJson}>
            Xuất JSON
          </button>
          {onOpenLearnerView && (
            <button type="button" className="btn btn-secondary btn-compact" onClick={onOpenLearnerView}>
              ← Học viên
            </button>
          )}
          {expandedActions}
        </div>
      </section>

      {/* Segmented Icon Tab Bar */}
      <div className="admin-tabs-bar" role="tablist" aria-label="Chức năng quản trị">
        {(
          [
            { id: "overview", label: "Tổng quan", count: null },
            { id: "users", label: "Học viên", count: overview?.totalUsers ?? 0 },
            { id: "results", label: "Thi & Điểm yếu", count: (overview?.totalJlptExams ?? 0) + (overview?.totalQuizAttempts ?? 0) },
            { id: "system", label: "Hệ thống & Nhật ký", count: auditLogs.length },
          ] as { id: AdminTab; label: string; count: number | null }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`admin-tab-btn ${tab === item.id ? "active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            <AdminTabIcon name={item.id} />
            <span>{item.label}</span>
            {item.count !== null && <span className="admin-tab-count">{item.count}</span>}
          </button>
        ))}
      </div>

      {banner && (
        <div className={`auth-alert ${banner.ok ? "auth-alert--ok" : "auth-alert--err"} admin-banner`}>
          <span>{banner.text}</span>
          <button type="button" className="admin-banner-close" aria-label="Đóng thông báo" onClick={() => setBanner(null)}>✕</button>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW                                                     */}
      {/* =================================================================== */}
      {tab === "overview" && !overview && (
        <div className="card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
          Đang tổng hợp số liệu hệ thống…
        </div>
      )}

      {tab === "overview" && overview && (
        <div className="admin-stack">
          {/* 4 Elevated KPI Metric Cards */}
          <div className="admin-kpi-grid">
            <div className="card admin-kpi-card admin-kpi-card--accent">
              <div className="admin-kpi-top">
                <div className="eyebrow">Tài khoản &amp; Phiên</div>
                <span className="admin-kpi-icon admin-kpi-icon--accent" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
              </div>
              <div className="admin-kpi-value">{overview.totalUsers}</div>
              <div className="admin-kpi-sub">
                <strong>{overview.activeSessions}</strong> phiên mở · +{overview.newUsersLast7Days} tuần này
                {overview.disabledUsers > 0 ? ` · ${overview.disabledUsers} khóa` : ""}
              </div>
            </div>

            <div className="card admin-kpi-card admin-kpi-card--info">
              <div className="admin-kpi-top">
                <div className="eyebrow">Tổng thời gian học</div>
                <span className="admin-kpi-icon admin-kpi-icon--info" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                  </svg>
                </span>
              </div>
              <div className="admin-kpi-value" style={{ color: "var(--info)" }}>
                {formatStudyTime(overview.totalStudySeconds)}
              </div>
              <div className="admin-kpi-sub">
                Hôm nay: <strong>{formatStudyTime(overview.totalStudySecondsToday)}</strong>
                {(overview.guestDevicesCount ?? 0) > 0 ? ` · ${overview.guestDevicesCount} khách` : ""}
              </div>
            </div>

            <div className="card admin-kpi-card admin-kpi-card--warn">
              <div className="admin-kpi-top">
                <div className="eyebrow">Kanji &amp; Từ vựng nhớ</div>
                <span className="admin-kpi-icon admin-kpi-icon--warn" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  </svg>
                </span>
              </div>
              <div className="admin-kpi-value" style={{ color: "var(--accent-text)" }}>
                {(overview.totalKanjiRemembered + overview.totalVocabRemembered).toLocaleString("vi-VN")}
              </div>
              <div className="admin-kpi-sub">
                {overview.totalKanjiRemembered} Kanji · {overview.totalVocabRemembered} Từ · {overview.totalFsrsCards} FSRS
              </div>
            </div>

            <div className="card admin-kpi-card admin-kpi-card--success">
              <div className="admin-kpi-top">
                <div className="eyebrow">Kỳ thi JLPT &amp; Quiz</div>
                <span className="admin-kpi-icon admin-kpi-icon--success" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </span>
              </div>
              <div className="admin-kpi-value" style={{ color: "var(--success)" }}>
                {overview.totalJlptExams + overview.totalQuizAttempts}
              </div>
              <div className="admin-kpi-sub">
                JLPT: <strong>{overview.jlptPassRatePercent}%</strong> đỗ ({overview.totalJlptExams}) · Quiz: <strong>{overview.avgQuizAccuracyPercent}%</strong> đúng
              </div>
            </div>
          </div>

          {/* Activity Trend 7 Days + Top Active Learners */}
          <div className="admin-two-col">
            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow" style={{ color: "var(--info)" }}>Nhịp độ học tập</div>
                  <h2 className="admin-panel-title">Thời gian học toàn hệ thống (7 ngày)</h2>
                </div>
                <span className="badge badge-info">
                  Hôm nay: {formatStudyTime(overview.totalStudySecondsToday)}
                </span>
              </div>

              {systemDaily.length === 0 ? (
                <div className="admin-empty">Chưa có dữ liệu học tập trong 7 ngày qua.</div>
              ) : (
                (() => {
                  const maxSec = Math.max(60, ...systemDaily.map((d) => d.seconds));
                  return (
                    <div className="admin-7day-chart admin-7day-chart--lg">
                      {systemDaily.map((d, i) => {
                        const pct = Math.round((d.seconds * 100) / maxSec);
                        const isToday = i === systemDaily.length - 1;
                        return (
                          <div key={d.date} className={`admin-7day-col ${isToday ? "is-today" : ""}`} title={`${d.date}: ${formatStudyTime(d.seconds)}`}>
                            <span className="admin-7day-val">{d.seconds > 0 ? `${Math.max(1, Math.round(d.seconds / 60))}p` : "0"}</span>
                            <div className="admin-7day-track">
                              <div className="admin-7day-bar" style={{ height: `${Math.max(d.seconds > 0 ? 10 : 3, pct)}%` }} />
                            </div>
                            <span className="admin-7day-lbl">{isToday ? "Hôm nay" : formatShortDay(d.date)}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>

            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Học viên nổi bật</div>
                  <h2 className="admin-panel-title">Top học viên tích cực</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("users")}>
                  Quản lý →
                </button>
              </div>

              {topLearners.length === 0 ? (
                <div className="admin-empty">Chưa có tài khoản học viên nào đăng ký.</div>
              ) : (
                <div className="admin-weak-list">
                  {topLearners.map((u, idx) => (
                    <button
                      key={u.id}
                      type="button"
                      className="admin-weak-row admin-weak-row--clickable"
                      onClick={() => openUserDetail(u.id)}
                    >
                      <span className={`admin-rank-num ${idx === 0 ? "is-gold" : ""}`}>{idx + 1}</span>
                      <span className={`admin-avatar ${u.role === "admin" ? "is-admin" : ""}`} aria-hidden="true">
                        {getInitials(u.displayName)}
                      </span>
                      <div style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--text)" }}>
                          {u.displayName}
                          <span style={{ color: "var(--muted)", fontWeight: 500, marginLeft: 5, fontSize: 12 }}>@{u.username}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {u.kanjiRemembered} Kanji · {u.vocabRemembered} Từ · {u.dojoXp} XP
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: "var(--info)" }}>{formatStudyTime(u.studySecondsTotal)}</div>
                        {u.bestJlptScore !== null && (
                          <div style={{ fontSize: 11, color: "var(--success)", fontWeight: 700 }}>JLPT {u.bestJlptScore}/180</div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Forgotten Vocab + Recent Exams */}
          <div className="admin-two-col">
            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Điểm yếu chung</div>
                  <h2 className="admin-panel-title">Từ vựng mọi người hay quên nhất</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("results")}>
                  Xem tất cả →
                </button>
              </div>

              {overview.topForgottenVocab.length === 0 ? (
                <div className="admin-empty">Chưa có từ vựng nào bị trả lời sai từ học viên.</div>
              ) : (
                <div className="admin-weak-list">
                  {overview.topForgottenVocab.slice(0, 6).map((w, idx) => (
                    <div key={w.itemKey} className="admin-weak-row">
                      <span className="admin-rank-num">{idx + 1}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
                          <span className="jp" style={{ fontSize: 16, fontWeight: 700 }}>{w.prompt}</span>
                          {w.hint && <span className="jp" style={{ fontSize: 12, color: "var(--muted)" }}>{w.hint}</span>}
                          {w.level && <span className="badge badge-info" style={{ fontSize: 10 }}>{w.level}</span>}
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--secondary)" }}>{w.answer}</div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0, minWidth: 92 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: "var(--danger)" }}>{w.totalWrong} lần quên</div>
                        <div className="admin-mini-meter" title={`Tỷ lệ đúng ${w.accuracyPercent}%`}>
                          <span style={{ width: `${w.accuracyPercent}%` }} />
                        </div>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>{w.learnersCount} người · {w.accuracyPercent}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow" style={{ color: "var(--success)" }}>Theo dõi năng lực</div>
                  <h2 className="admin-panel-title">Kết quả bài test &amp; JLPT gần nhất</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setTab("results")}>
                  Chi tiết →
                </button>
              </div>

              {overview.recentExamResults.length === 0 ? (
                <div className="admin-empty">Chưa có học viên nào làm kỳ thi JLPT hoặc bài kiểm tra.</div>
              ) : (
                <div className="admin-weak-list">
                  {overview.recentExamResults.slice(0, 6).map((ex) => (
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

          {/* Content Distribution + Recent Audit Logs */}
          <div className="admin-two-col">
            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow">Phân bổ kho học liệu</div>
                  <h2 className="admin-panel-title">Từ vựng · Kanji · Ngữ pháp (N5–N1)</h2>
                </div>
                <div className="admin-legend">
                  <span><i className="admin-bar-fill--vocab" />Từ</span>
                  <span><i className="admin-bar-fill--kanji" />Kanji</span>
                  <span><i className="admin-bar-fill--grammar" />NP</span>
                </div>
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
                          <span className="admin-bar-num">{v}</span>
                        </div>
                        <div className="admin-bar-line" title={`Kanji ${lv}: ${k}`}>
                          <span className="admin-bar-fill admin-bar-fill--kanji" style={{ width: `${Math.max(4, (k * 100) / maxLevelKanji)}%` }} />
                          <span className="admin-bar-num">{k}</span>
                        </div>
                        <div className="admin-bar-line" title={`Ngữ pháp ${lv}: ${g}`}>
                          <span className="admin-bar-fill admin-bar-fill--grammar" style={{ width: `${Math.max(4, (g * 100) / maxLevelGrammar)}%` }} />
                          <span className="admin-bar-num">{g}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card admin-panel">
              <div className="admin-panel-head">
                <div>
                  <div className="eyebrow">Kiểm soát vận hành</div>
                  <h2 className="admin-panel-title">Nhật ký quản trị gần nhất</h2>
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
      {/* TAB 2: USER MANAGEMENT & CLEAN ROW ACTIONS                          */}
      {/* =================================================================== */}
      {tab === "users" && (
        <div className="admin-stack">
          <div className="card admin-toolbar-card">
            <div className="admin-filter-row">
              <div style={{ flex: "1 1 220px", minWidth: 180 }}>
                <SearchInput
                  value={userQuery}
                  onChange={setUserQuery}
                  placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị…"
                  ariaLabel="Tìm người dùng"
                />
              </div>
              <select className="search-input admin-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Lọc vai trò">
                <option value="">Tất cả vai trò</option>
                <option value="admin">Quản trị viên</option>
                <option value="user">Học viên</option>
              </select>
              <select className="search-input admin-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Lọc trạng thái">
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="disabled">Đang bị khóa</option>
              </select>
              <select className="search-input admin-select" value={userSort} onChange={(e) => setUserSort(e.target.value as UserSortKey)} aria-label="Sắp xếp học viên">
                <option value="newest">Sắp xếp: Mới nhất</option>
                <option value="study">Học nhiều nhất</option>
                <option value="kanji">Nhớ Kanji/Từ nhiều nhất</option>
                <option value="jlpt">Điểm JLPT cao nhất</option>
                <option value="weak">Nhiều điểm yếu nhất</option>
              </select>
              <button type="button" className="btn btn-secondary btn-compact" disabled={!usersData?.users.length} onClick={exportUsersCsv}>
                Xuất CSV
              </button>
            </div>
          </div>

          {usersData?.guestSummary && (
            <div className="card admin-guest-strip">
              <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                <span className="admin-avatar is-guest" aria-hidden="true">客</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="badge badge-warn">Khách</span>
                    <strong style={{ fontSize: 14 }}>{usersData.guestSummary.displayName}</strong>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>
                    Thời gian: <strong>{formatStudyTime(usersData.guestSummary.studySecondsTotal)}</strong> · Kanji:{" "}
                    <strong>{usersData.guestSummary.kanjiRemembered}</strong> · Từ vựng:{" "}
                    <strong>{usersData.guestSummary.vocabRemembered}</strong> · FSRS:{" "}
                    <strong>{usersData.guestSummary.fsrsCards}</strong> · JLPT:{" "}
                    <strong>{usersData.guestSummary.jlptExamsCount}</strong> · Điểm yếu:{" "}
                    <strong>{usersData.guestSummary.weakItemsCount}</strong>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => openUserDetail(usersData.guestSummary.id)}
              >
                Xem hồ sơ →
              </button>
            </div>
          )}

          <div className="card" style={{ padding: 0, overflow: "visible" }}>
            <div className={`admin-table-wrap ${openMenuUserId ? "has-open-menu" : ""}`}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Vai trò &amp; Trạng thái</th>
                    <th>Thời gian học</th>
                    <th>Tiến độ học tập</th>
                    <th>Kỳ thi &amp; Điểm yếu</th>
                    <th style={{ textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>
                        Không tìm thấy tài khoản nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    sortedUsers.map((u, rowIdx) => {
                      const isSelf = u.id === user.id;
                      const isBusy = busyId === u.id;
                      const menuOpen = openMenuUserId === u.id;
                      const openUp = sortedUsers.length >= 3 && rowIdx >= sortedUsers.length - 2;
                      return (
                        <tr key={u.id} className={u.isDisabled ? "is-disabled-row" : ""}>
                          <td>
                            <div className="admin-user-cell">
                              <span className={`admin-avatar ${u.role === "admin" ? "is-admin" : ""} ${u.isDisabled ? "is-locked" : ""}`} aria-hidden="true">
                                {getInitials(u.displayName)}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <button
                                  type="button"
                                  className="admin-link-btn"
                                  onClick={() => openUserDetail(u.id)}
                                  title="Xem hồ sơ chi tiết học viên"
                                >
                                  {u.displayName} {isSelf && <span className="badge badge-info" style={{ fontSize: 10 }}>Bạn</span>}
                                </button>
                                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                                  @{u.username} · {u.activeSessions} phiên · ĐN: {formatDateTime(u.lastLoginAtUtc)}
                                </div>
                              </div>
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
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: "var(--info)", fontVariantNumeric: "tabular-nums" }}>
                              {formatStudyTime(u.studySecondsTotal)}
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                              Hôm nay: {formatStudyTime(u.studySecondsToday)}
                            </div>
                          </td>
                          <td>
                            <div className="admin-metrics-inline">
                              <span><strong>{u.kanjiRemembered}</strong> Kanji</span>
                              <span><strong>{u.vocabRemembered}</strong> Từ</span>
                              <span><strong>{u.fsrsCards}</strong> FSRS</span>
                              <span><strong>{u.n3Completed}</strong> N3</span>
                              <span><strong>{u.dojoXp}</strong> XP</span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12.5 }}>
                              <span style={{ color: u.weakItemsCount > 0 ? "var(--danger)" : "var(--muted)", fontWeight: 700 }}>
                                {u.weakItemsCount} lỗi
                              </span>
                              {u.topWeakTopic && (
                                <span style={{ color: "var(--muted)" }}> · {TOPIC_LABELS[u.topWeakTopic] ?? u.topWeakTopic}</span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                              JLPT: <strong>{u.jlptExamsCount}</strong>
                              {u.bestJlptScore !== null && ` (${u.bestJlptScore}/180)`} · Quiz: <strong>{u.quizAttempts}</strong>
                            </div>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-compact"
                                onClick={() => openUserDetail(u.id)}
                              >
                                Hồ sơ
                              </button>

                              <button
                                type="button"
                                className="icon-btn admin-icon-action"
                                disabled={isBusy}
                                title="Đặt lại mật khẩu"
                                aria-label={`Đặt lại mật khẩu cho ${u.username}`}
                                onClick={() => {
                                  setResetTarget(u);
                                  setNewPassword("");
                                  setResetShowPass(false);
                                }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                                </svg>
                              </button>

                              {!isSelf && (
                                <button
                                  type="button"
                                  className={`icon-btn admin-icon-action ${u.isDisabled ? "active" : ""}`}
                                  disabled={isBusy}
                                  title={u.isDisabled ? "Mở khóa tài khoản" : "Khóa tài khoản"}
                                  aria-label={u.isDisabled ? `Mở khóa ${u.username}` : `Khóa ${u.username}`}
                                  onClick={() =>
                                    runAction(u.id, async () => {
                                      await adminApi.setDisabled(u.id, !u.isDisabled);
                                      return u.isDisabled
                                        ? `Đã mở khóa tài khoản @${u.username}.`
                                        : `Đã khóa tài khoản @${u.username} và đăng xuất mọi phiên.`;
                                    })
                                  }
                                >
                                  {u.isDisabled ? (
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" />
                                    </svg>
                                  ) : (
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                    </svg>
                                  )}
                                </button>
                              )}

                              <div className="admin-menu-wrap" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={`icon-btn admin-icon-action ${menuOpen ? "active" : ""}`}
                                  disabled={isBusy}
                                  title="Thêm thao tác"
                                  aria-label={`Thêm thao tác cho ${u.username}`}
                                  aria-expanded={menuOpen}
                                  onClick={() => {
                                    setOpenMenuUserId(menuOpen ? null : u.id);
                                    setConfirmDeleteId(null);
                                  }}
                                >
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                    <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
                                  </svg>
                                </button>

                                {menuOpen && (
                                  <div className={`admin-row-menu ${openUp ? "is-up" : ""}`} role="menu">
                                    {!isSelf && (
                                      <button
                                        type="button"
                                        className="admin-row-menu-item"
                                        role="menuitem"
                                        onClick={() =>
                                          runAction(u.id, async () => {
                                            const next = u.role === "admin" ? "user" : "admin";
                                            await adminApi.updateRole(u.id, next);
                                            return `Đã đổi vai trò @${u.username} sang ${next === "admin" ? "Admin" : "Học viên"}.`;
                                          })
                                        }
                                      >
                                        {u.role === "admin" ? "Hạ xuống Học viên" : "Cấp quyền Admin"}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      className="admin-row-menu-item"
                                      role="menuitem"
                                      onClick={() =>
                                        runAction(u.id, async () => {
                                          const res = await adminApi.revokeSessions(u.id);
                                          return `Đã thu hồi ${res.revoked} phiên đăng nhập của @${u.username}.`;
                                        })
                                      }
                                    >
                                      Thu hồi tất cả phiên ({u.activeSessions})
                                    </button>

                                    {!isSelf && (
                                      confirmDeleteId === u.id ? (
                                        <div className="admin-row-menu-confirm">
                                          <button
                                            type="button"
                                            className="btn btn-primary btn-compact"
                                            style={{ background: "var(--danger)", borderColor: "var(--danger)", flex: 1 }}
                                            onClick={() =>
                                              runAction(u.id, async () => {
                                                await adminApi.deleteUser(u.id);
                                                return `Đã xóa hoàn toàn tài khoản @${u.username}.`;
                                              })
                                            }
                                          >
                                            Xóa vĩnh viễn
                                          </button>
                                          <button
                                            type="button"
                                            className="btn btn-secondary btn-compact"
                                            onClick={() => setConfirmDeleteId(null)}
                                          >
                                            Hủy
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          className="admin-row-menu-item is-danger"
                                          role="menuitem"
                                          onClick={() => setConfirmDeleteId(u.id)}
                                        >
                                          Xóa tài khoản…
                                        </button>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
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
        <div className="admin-stack">
          <div className="card admin-panel">
            <div className="admin-panel-head" style={{ marginBottom: 12 }}>
              <div>
                <div className="eyebrow" style={{ color: "var(--success)" }}>Kết quả kiểm tra toàn hệ thống</div>
                <h2 className="admin-panel-title">Bảng điểm Kỳ thi JLPT &amp; Quiz 10</h2>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span className="badge badge-info">{overview.totalJlptExams} JLPT</span>
                <span className="badge badge-success">Đỗ: {overview.jlptPassRatePercent}%</span>
                <span className="badge badge-warn">{overview.totalQuizAttempts} Quiz</span>
                <button type="button" className="btn btn-secondary btn-compact" disabled={filteredExams.length === 0} onClick={exportExamsCsv}>
                  Xuất CSV
                </button>
              </div>
            </div>

            <div className="admin-filter-row" style={{ marginBottom: 12 }}>
              <div style={{ flex: "1 1 200px", minWidth: 160 }}>
                <SearchInput value={examQuery} onChange={setExamQuery} placeholder="Lọc theo tên học viên…" ariaLabel="Tìm học viên theo kết quả thi" />
              </div>
              <select className="search-input admin-select" value={examTypeFilter} onChange={(e) => setExamTypeFilter(e.target.value)} aria-label="Loại bài test">
                <option value="">Tất cả loại bài</option>
                <option value="JLPT">Kỳ thi JLPT chuẩn</option>
                <option value="Quiz10">Kiểm tra Quiz 10</option>
              </select>
              <select className="search-input admin-select" value={examLevelFilter} onChange={(e) => setExamLevelFilter(e.target.value)} aria-label="Cấp độ JLPT">
                <option value="">Tất cả cấp N</option>
                {LEVELS.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
              </select>
              <select className="search-input admin-select" value={examPassFilter} onChange={(e) => setExamPassFilter(e.target.value)} aria-label="Kết quả">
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
                      <th>Thời lượng</th>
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
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginTop: 4 }}>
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
                                      : "Phòng thi chuẩn"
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
                            <strong style={{ fontSize: 15, color: ex.passed ? "var(--success)" : "var(--danger)", fontVariantNumeric: "tabular-nums" }}>
                              {ex.score}/{ex.maxScore}
                            </strong>
                            <span className={`badge ${ex.passed ? "badge-success" : "badge-danger"}`} style={{ fontSize: 10 }}>
                              {ex.passed ? "ĐỖ" : "CHƯA ĐẠT"}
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

          <div className="card admin-panel">
            <div className="admin-panel-head">
              <div>
                <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Phân tích lỗi sai toàn hệ thống</div>
                <h2 className="admin-panel-title">Top từ vựng &amp; kiến thức hay quên</h2>
              </div>
              <select
                className="search-input admin-select"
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
                        <td style={{ fontWeight: 800, color: "var(--danger)" }}>{w.totalWrong}</td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div className="admin-mini-meter" style={{ width: 56 }}>
                              <span style={{ width: `${w.accuracyPercent}%` }} />
                            </div>
                            <span className={`badge ${w.accuracyPercent >= 70 ? "badge-success" : w.accuracyPercent >= 40 ? "badge-warn" : "badge-danger"}`}>
                              {w.accuracyPercent}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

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
      {/* TAB 4: SYSTEM HEALTH & FILTERABLE AUDIT LOG                         */}
      {/* =================================================================== */}
      {tab === "system" && overview && (
        <div className="admin-stack">
          <div className={`card admin-status-banner ${isCloudDb ? "is-cloud" : "is-local"}`}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="admin-db-dot" aria-hidden="true" />
              <div>
                <strong>
                  {isCloudDb
                    ? `Đang đồng bộ tập trung qua ${overview.backendName} (${overview.databaseName})`
                    : `Đang chạy chế độ lưu cục bộ: ${overview.backendName}`}
                </strong>
                <div style={{ fontSize: 12.5, color: "var(--secondary)", marginTop: 2 }}>
                  {isCloudDb
                    ? "Tài khoản, tiến độ học và kết quả thi JLPT được lưu bền vững trên Cloud cho cả máy tính & điện thoại."
                    : "Nếu chạy trên Render Free, hãy cấu hình biến môi trường NIHONGO_POSTGRES_CONNECTION trỏ tới Supabase Session Pooler để tránh mất dữ liệu khi server ngủ."}
                </div>
              </div>
            </div>
          </div>

          <div className="admin-two-col">
            <div className="card admin-panel">
              <div className="eyebrow">Thông số máy chủ</div>
              <h2 className="admin-panel-title" style={{ marginBottom: 12 }}>Trạng thái vận hành</h2>
              <div className="admin-kv-list">
                <div className="admin-kv-row"><span>Cơ sở dữ liệu</span><strong>{overview.backendName} ({overview.databaseName})</strong></div>
                <div className="admin-kv-row"><span>Thời gian hoạt động</span><strong>{formatUptime(overview.uptimeSeconds)}</strong></div>
                <div className="admin-kv-row"><span>Khởi động lúc</span><strong>{formatDateTime(overview.startedAtUtc)}</strong></div>
                <div className="admin-kv-row"><span>Bộ nhớ RAM API</span><strong>{overview.memoryMb} MB</strong></div>
                <div className="admin-kv-row"><span>Phiên đăng nhập mở</span><strong>{overview.activeSessions} phiên</strong></div>
                <div className="admin-kv-row">
                  <span>Thư mục học liệu</span>
                  <code style={{ fontSize: 11.5, wordBreak: "break-all" }}>{overview.dataRoot}</code>
                </div>
              </div>
            </div>

            <div className="card admin-panel">
              <div className="eyebrow">Bảo trì &amp; Xuất báo cáo</div>
              <h2 className="admin-panel-title" style={{ marginBottom: 12 }}>Công cụ quản trị nhanh</h2>
              <div style={{ display: "grid", gap: 10 }}>
                <div className="admin-tool-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>Dọn phiên đăng nhập &amp; đề thi hết hạn</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>Xóa token quá hạn 30 ngày và phiên đề thi JLPT cũ khỏi database.</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busyId === "purge"}
                    onClick={() =>
                      runAction("purge", async () => {
                        const res = await adminApi.purgeExpiredSessions();
                        return `Đã dọn ${res.purged} phiên hết hạn khỏi hệ thống.`;
                      })
                    }
                  >
                    Dọn ngay
                  </button>
                </div>

                <div className="admin-tool-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>Xuất danh sách học viên (Excel CSV)</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>Tải bảng thống kê thời gian học, Kanji, điểm JLPT mở trực tiếp trên Excel.</div>
                  </div>
                  <button type="button" className="btn btn-secondary btn-compact" disabled={!usersData?.users.length} onClick={exportUsersCsv}>
                    Xuất CSV
                  </button>
                </div>

                <div className="admin-tool-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>Xuất báo cáo tổng hợp (.json)</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>Lưu toàn bộ thống kê người dùng, bài thi, điểm yếu &amp; nhật ký quản trị.</div>
                  </div>
                  <button type="button" className="btn btn-primary btn-compact" onClick={exportReportJson}>
                    Tải JSON
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="card admin-panel">
            <div className="admin-panel-head" style={{ marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Audit Log</div>
                <h2 className="admin-panel-title">Lịch sử thao tác quản trị ({filteredAuditLogs.length})</h2>
              </div>
              <div className="admin-filter-row">
                <input
                  type="search"
                  className="search-input"
                  style={{ width: 200, minHeight: 34 }}
                  placeholder="Tìm thao tác, đối tượng…"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                  aria-label="Tìm nhật ký quản trị"
                />
                <select
                  className="search-input admin-select"
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  aria-label="Lọc loại thao tác"
                >
                  <option value="">Tất cả thao tác</option>
                  <option value="CREATE_USER">Tạo tài khoản</option>
                  <option value="UPDATE_ROLE">Đổi quyền</option>
                  <option value="LOCK_USER">Khóa tài khoản</option>
                  <option value="UNLOCK_USER">Mở khóa</option>
                  <option value="RESET_PASSWORD">Đặt lại mật khẩu</option>
                  <option value="REVOKE_SESSIONS">Thu hồi phiên</option>
                  <option value="DELETE_USER">Xóa tài khoản</option>
                  <option value="PURGE_SESSIONS">Dọn phiên</option>
                </select>
              </div>
            </div>
            {filteredAuditLogs.length === 0 ? (
              <div className="admin-empty">Chưa có thao tác quản trị nào khớp bộ lọc.</div>
            ) : (
              <div className="admin-audit-list">
                {filteredAuditLogs.map((log) => {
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
            <div className="admin-detail-head">
              <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                <span
                  className={`admin-avatar admin-avatar--lg ${detailData?.user.role === "admin" ? "is-admin" : detailData?.user.role === "guest" ? "is-guest" : ""}`}
                  aria-hidden="true"
                >
                  {detailData ? (detailData.user.role === "guest" ? "客" : getInitials(detailData.user.displayName)) : "…"}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: 20 }}>
                      {detailData ? detailData.user.displayName : "Đang tải hồ sơ…"}
                    </h2>
                    {detailData && (
                      <>
                        <span className={`badge ${detailData.user.role === "admin" ? "badge-danger" : detailData.user.role === "guest" ? "badge-warn" : "badge-info"}`}>
                          {detailData.user.role === "admin" ? "Admin" : detailData.user.role === "guest" ? "Khách" : "Học viên"}
                        </span>
                        {detailData.user.isDisabled && <span className="badge badge-danger">Đã khóa</span>}
                      </>
                    )}
                  </div>
                  {detailData && (
                    <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                      @{detailData.user.username} · Tham gia: {formatDateTime(detailData.user.createdAtUtc)} · Hoạt động: {formatDateTime(detailData.user.lastActiveAtUtc)}
                    </div>
                  )}
                </div>
              </div>
              <button type="button" className="modal-close-btn" aria-label="Đóng" onClick={() => setDetailUserId(null)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Inline Quick Actions for Registered Users */}
            {detailData && detailData.user.role !== "guest" && (
              <div className="admin-detail-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  disabled={busyId === detailData.user.id}
                  onClick={() => {
                    setResetTarget(detailData.user);
                    setNewPassword("");
                    setResetShowPass(false);
                  }}
                >
                  Đặt lại mật khẩu
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  disabled={busyId === detailData.user.id}
                  onClick={() =>
                    runAction(
                      detailData.user.id,
                      async () => {
                        const res = await adminApi.revokeSessions(detailData.user.id);
                        return `Đã thu hồi ${res.revoked} phiên đăng nhập của @${detailData.user.username}.`;
                      },
                      detailData.user.id
                    )
                  }
                >
                  Thu hồi phiên ({detailData.user.activeSessions})
                </button>
                {detailData.user.id !== user.id && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    style={{ color: detailData.user.isDisabled ? "var(--success)" : "var(--danger)" }}
                    disabled={busyId === detailData.user.id}
                    onClick={() =>
                      runAction(
                        detailData.user.id,
                        async () => {
                          await adminApi.setDisabled(detailData.user.id, !detailData.user.isDisabled);
                          return detailData.user.isDisabled
                            ? `Đã mở khóa tài khoản @${detailData.user.username}.`
                            : `Đã khóa tài khoản @${detailData.user.username}.`;
                        },
                        detailData.user.id
                      )
                    }
                  >
                    {detailData.user.isDisabled ? "Mở khóa tài khoản" : "Khóa tài khoản"}
                  </button>
                )}
              </div>
            )}

            {detailLoading || !detailData ? (
              <div style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>Đang tổng hợp dữ liệu chi tiết…</div>
            ) : (
              <div className="admin-stack">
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
                    <span>{detailData.user.weakItemsCount} lỗi · {detailData.user.dojoXp} XP</span>
                  </div>
                </div>

                {/* 7-day Study Chart + Study by Page with Visual Ratio Bars */}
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
                      (() => {
                        const entries = Object.entries(detailData.studyByPage).sort((a, b) => b[1] - a[1]).slice(0, 6);
                        const maxPageSec = Math.max(1, entries[0]?.[1] ?? 1);
                        return (
                          <div style={{ display: "grid", gap: 8 }}>
                            {entries.map(([pg, sec]) => (
                              <div key={pg} className="admin-page-bar-row">
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                                  <span>{PAGE_LABELS[pg] ?? pg}</span>
                                  <strong>{formatStudyTime(sec)}</strong>
                                </div>
                                <div className="admin-mini-meter" style={{ width: "100%" }}>
                                  <span style={{ width: `${Math.max(6, Math.round((sec * 100) / maxPageSec))}%`, background: "var(--info)" }} />
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()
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

                {/* Weaknesses + FSRS Forgotten Cards */}
                <div className="admin-two-col">
                  <div className="admin-subcard">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      <div className="eyebrow" style={{ color: "var(--accent-text)" }}>Điểm yếu bài tập &amp; thi</div>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {Object.entries(detailData.weakByTopic).map(([tp, cnt]) => (
                          <span key={tp} className="badge badge-danger" style={{ fontSize: 10 }}>
                            {TOPIC_LABELS[tp] ?? tp}: {cnt}
                          </span>
                        ))}
                      </div>
                    </div>

                    {detailData.topWeaknesses.length === 0 ? (
                      <div className="admin-empty" style={{ padding: 14 }}>Chưa có mục nào bị trả lời sai.</div>
                    ) : (
                      <div className="admin-weak-list">
                        {detailData.topWeaknesses.slice(0, 8).map((w) => (
                          <div key={w.itemKey} className="admin-weak-row">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "baseline", gap: 5, flexWrap: "wrap" }}>
                                <span className="jp" style={{ fontSize: 15, fontWeight: 700 }}>{w.prompt}</span>
                                {w.hint && <span className="jp" style={{ fontSize: 11.5, color: "var(--muted)" }}>{w.hint}</span>}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--secondary)" }}>{w.answer}</div>
                            </div>
                            <div style={{ textAlign: "right", flexShrink: 0 }}>
                              <strong style={{ fontSize: 12, color: "var(--danger)" }}>Sai {w.wrongCount}</strong>
                              <div style={{ fontSize: 11, color: "var(--muted)" }}>{w.accuracyPercent}% đúng</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="admin-subcard">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <div className="eyebrow" style={{ color: "var(--warn)" }}>Thẻ FSRS hay quên</div>
                      <span className="badge badge-warn" style={{ fontSize: 10 }}>{detailData.fsrsTotalLapses} lượt quên</span>
                    </div>

                    {detailData.fsrsForgottenCards.length === 0 ? (
                      <div className="admin-empty" style={{ padding: 14 }}>Chưa có thẻ FSRS nào bị quên lặp lại.</div>
                    ) : (
                      <div className="admin-weak-list">
                        {detailData.fsrsForgottenCards.slice(0, 8).map((c) => (
                          <div key={c.itemKey} className="admin-weak-row">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "baseline", gap: 5, flexWrap: "wrap" }}>
                                <span className="jp" style={{ fontSize: 15, fontWeight: 700 }}>{c.prompt}</span>
                                {c.hint && <span className="jp" style={{ fontSize: 11.5, color: "var(--muted)" }}>{c.hint}</span>}
                                {c.level && <span className="badge badge-info" style={{ fontSize: 9.5 }}>{c.level}</span>}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--secondary)" }}>{c.answer}</div>
                            </div>
                            <div style={{ textAlign: "right", flexShrink: 0 }}>
                              <strong style={{ fontSize: 12, color: "var(--warn)" }}>Quên {c.wrongCount}</strong>
                              <div style={{ fontSize: 11, color: "var(--muted)" }}>{c.accuracyPercent}% nhớ</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* JLPT Exam & Quiz History */}
                <div className="admin-subcard">
                  <div className="eyebrow" style={{ color: "var(--success)", marginBottom: 8 }}>
                    Lịch sử Kỳ thi JLPT ({detailData.jlptExams.length}) &amp; Quiz 10 ({detailData.quizAttempts.length})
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

      {/* =================================================================== */}
      {/* MODAL: CREATE ACCOUNT                                               */}
      {/* =================================================================== */}
      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)} role="dialog" aria-modal="true" aria-label="Tạo tài khoản mới">
          <div className="modal-sheet auth-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div>
                <div className="eyebrow">Quản trị tài khoản</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>Tạo tài khoản mới</h2>
              </div>
              <button type="button" className="modal-close-btn" aria-label="Đóng" onClick={() => setCreateOpen(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ display: "grid", gap: 11 }}>
              <label className="auth-field">
                <span className="auth-label">Tên đăng nhập</span>
                <input
                  type="text"
                  className="search-input"
                  value={createUsername}
                  onChange={(e) => setCreateUsername(e.target.value)}
                  autoFocus
                  required
                />
              </label>

              <label className="auth-field">
                <span className="auth-label">Tên hiển thị</span>
                <input
                  type="text"
                  className="search-input"
                  value={createDisplayName}
                  onChange={(e) => setCreateDisplayName(e.target.value)}
                />
              </label>

              <label className="auth-field">
                <span className="auth-label">Mật khẩu</span>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type={createShowPass ? "text" : "password"}
                    className="search-input"
                    style={{ paddingRight: 44 }}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="auth-pass-toggle"
                    onClick={() => setCreateShowPass((v) => !v)}
                  >
                    {createShowPass ? "Ẩn" : "Hiện"}
                  </button>
                </div>
              </label>

              <label className="auth-field">
                <span className="auth-label">Vai trò</span>
                <select
                  className="search-input"
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as "user" | "admin")}
                >
                  <option value="user">Học viên</option>
                  <option value="admin">Quản trị viên (Admin)</option>
                </select>
              </label>

              {createError && <div className="auth-alert auth-alert--err">{createError}</div>}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={busyId === "create-user"}>
                  {busyId === "create-user" ? "Đang tạo…" : "Tạo tài khoản"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: RESET PASSWORD                                               */}
      {/* =================================================================== */}
      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)} role="dialog" aria-modal="true" aria-label="Đặt lại mật khẩu">
          <div className="modal-sheet auth-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Quản trị tài khoản</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 19 }}>Đặt lại mật khẩu · @{resetTarget.username}</h2>
              </div>
              <button type="button" className="modal-close-btn" aria-label="Đóng" onClick={() => setResetTarget(null)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className="page-sub" style={{ marginBottom: 12 }}>
              Sau khi đổi mật khẩu, toàn bộ phiên đăng nhập cũ của <strong>{resetTarget.displayName}</strong> sẽ tự động bị đăng xuất.
            </p>
            <form onSubmit={handleResetPasswordSubmit}>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <input
                  type={resetShowPass ? "text" : "password"}
                  className="search-input"
                  style={{ paddingRight: 44 }}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoFocus
                  required
                />
                <button
                  type="button"
                  className="auth-pass-toggle"
                  onClick={() => setResetShowPass((v) => !v)}
                >
                  {resetShowPass ? "Ẩn" : "Hiện"}
                </button>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)}>Hủy</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={newPassword.length < 6 || busyId === resetTarget.id}
                >
                  Lưu mật khẩu mới
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminTabIcon({ name }: { name: AdminTab }) {
  switch (name) {
    case "overview":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "users":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "results":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case "system":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="3" width="20" height="8" rx="2" /><rect x="2" y="13" width="20" height="8" rx="2" />
          <line x1="6" y1="7" x2="6.01" y2="7" /><line x1="6" y1="17" x2="6.01" y2="17" />
        </svg>
      );
  }
}
