import { useEffect, useState, type FormEvent } from "react";
import { useApp } from "../contexts/AppContext";

interface Props {
  open: boolean;
  onClose: () => void;
  onSynced?: () => void;
  onOpenAdmin?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "N";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AuthModal({ open, onClose, onSynced, onOpenAdmin }: Props) {
  const { user, lastSyncedAt, syncing, login, register, logout, syncNow } = useApp();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [importGuestData, setImportGuestData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const u = username.trim();
    if (u.length < 3) {
      setError("Tên đăng nhập cần tối thiểu 3 ký tự.");
      return;
    }
    if (password.length < 6) {
      setError("Mật khẩu cần tối thiểu 6 ký tự.");
      return;
    }

    if (tab === "register") {
      if (password !== confirmPassword) {
        setError("Mật khẩu nhập lại chưa khớp.");
        return;
      }
      try {
        const createdUser = await register(u, password, displayName.trim() || u, importGuestData);
        setPassword("");
        setConfirmPassword("");
        onSynced?.();
        if (createdUser.role === "admin" && onOpenAdmin) {
          onOpenAdmin();
          return;
        }
        setNotice("Đã tạo tài khoản và đồng bộ toàn bộ tiến độ học!");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Đăng ký thất bại.");
      }
      return;
    }

    try {
      const signedIn = await login(u, password);
      setPassword("");
      onSynced?.();
      if (signedIn.role === "admin" && onOpenAdmin) {
        onOpenAdmin();
        return;
      }
      setNotice("Đăng nhập thành công! Toàn bộ dữ liệu học đã đồng bộ.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại.");
    }
  }

  async function handleSyncNow() {
    setError(null);
    setNotice(null);
    await syncNow();
    onSynced?.();
    setNotice("Đã đồng bộ dữ liệu mới nhất với máy chủ.");
  }

  async function handleLogout() {
    setError(null);
    setNotice(null);
    await logout();
    onSynced?.();
    setNotice("Đã đăng xuất khỏi tài khoản.");
  }

  const syncedTime = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Tài khoản & Đồng bộ">
      <div className="modal-sheet auth-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <div className="eyebrow">Tài khoản &amp; Đồng bộ</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 20 }}>
              {user ? "Hồ sơ đang đồng bộ" : tab === "login" ? "Đăng nhập Nihongo" : "Tạo tài khoản mới"}
            </h2>
          </div>
          <button type="button" className="modal-close-btn" title="Đóng (Esc)" aria-label="Đóng" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {user ? (
          <div style={{ display: "grid", gap: 14 }}>
            <div className="auth-profile-card">
              <div className="auth-avatar-lg" aria-hidden="true">{getInitials(user.displayName)}</div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.25 }}>{user.displayName}</span>
                  {user.role === "admin" && <span className="badge badge-danger" style={{ fontSize: 10.5 }}>Quản trị viên</span>}
                </div>
                <div style={{ fontSize: 12.5, color: "var(--muted)" }}>@{user.username}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                  <span className="badge badge-success">● Đang đồng bộ toàn chương trình</span>
                  {syncedTime && <span style={{ fontSize: 11.5, color: "var(--muted)" }}>Lúc {syncedTime}</span>}
                </div>
              </div>
            </div>

            <div className="auth-sync-scope">
              <div className="eyebrow" style={{ marginBottom: 8 }}>Dữ liệu tự động đồng bộ giữa máy tính &amp; điện thoại</div>
              <div className="auth-sync-chips">
                <span>✓ Kanji &amp; Kana đã nhớ</span>
                <span>✓ Từ vựng đã nhớ</span>
                <span>✓ Thẻ ôn tập FSRS</span>
                <span>✓ Tiến độ Bài học N3</span>
                <span>✓ Bài dịch câu</span>
                <span>✓ XP Võ đường &amp; Điểm yếu</span>
                <span>✓ Giao diện &amp; Phiên âm</span>
              </div>
            </div>

            {notice && <div className="auth-alert auth-alert--ok">{notice}</div>}
            {error && <div className="auth-alert auth-alert--err">{error}</div>}

            {user.role === "admin" && onOpenAdmin && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%" }}
                onClick={onOpenAdmin}
              >
                Mở trang Quản trị hệ thống →
              </button>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={user.role === "admin" && onOpenAdmin ? "btn btn-secondary" : "btn btn-primary"}
                style={{ flex: 1 }}
                disabled={syncing}
                onClick={handleSyncNow}
              >
                {syncing ? "Đang đồng bộ…" : "Đồng bộ ngay ↻"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={syncing}
                onClick={handleLogout}
              >
                Đăng xuất
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "login"}
                className={`auth-tab-btn ${tab === "login" ? "active" : ""}`}
                onClick={() => { setTab("login"); setError(null); setNotice(null); }}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "register"}
                className={`auth-tab-btn ${tab === "register" ? "active" : ""}`}
                onClick={() => { setTab("register"); setError(null); setNotice(null); }}
              >
                Đăng ký mới
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: "grid", gap: 11, marginTop: 14 }}>
              <label className="auth-field">
                <span className="auth-label">Tên đăng nhập hoặc email</span>
                <input
                  type="text"
                  className="search-input"
                  autoComplete="username"
                  placeholder="vd: phong_n3"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </label>

              {tab === "register" && (
                <label className="auth-field">
                  <span className="auth-label">Tên hiển thị</span>
                  <input
                    type="text"
                    className="search-input"
                    autoComplete="name"
                    placeholder="vd: Phong"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>
              )}

              <label className="auth-field">
                <span className="auth-label">Mật khẩu</span>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type={showPass ? "text" : "password"}
                    className="search-input"
                    style={{ paddingRight: 42 }}
                    autoComplete={tab === "login" ? "current-password" : "new-password"}
                    placeholder="Tối thiểu 6 ký tự"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="auth-pass-toggle"
                    aria-label={showPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    onClick={() => setShowPass((v) => !v)}
                  >
                    {showPass ? "Ẩn" : "Hiện"}
                  </button>
                </div>
              </label>

              {tab === "register" && (
                <>
                  <label className="auth-field">
                    <span className="auth-label">Nhập lại mật khẩu</span>
                    <input
                      type={showPass ? "text" : "password"}
                      className="search-input"
                      autoComplete="new-password"
                      placeholder="Nhập lại mật khẩu"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </label>

                  <label className="auth-checkbox-row">
                    <input
                      type="checkbox"
                      checked={importGuestData}
                      onChange={(e) => setImportGuestData(e.target.checked)}
                    />
                    <span>Giữ lại toàn bộ tiến độ đang học trên thiết bị này vào tài khoản mới</span>
                  </label>
                </>
              )}

              {error && <div className="auth-alert auth-alert--err">{error}</div>}
              {notice && <div className="auth-alert auth-alert--ok">{notice}</div>}

              <button type="submit" className="btn btn-primary" disabled={syncing} style={{ width: "100%", marginTop: 4 }}>
                {syncing
                  ? "Đang xử lý & đồng bộ…"
                  : tab === "login"
                    ? "Đăng nhập & Đồng bộ ngay"
                    : "Tạo tài khoản & Đồng bộ"}
              </button>
            </form>

            <p style={{ fontSize: 12, color: "var(--muted)", margin: "12px 0 0", textAlign: "center", lineHeight: 1.5 }}>
              Đăng nhập cùng một tài khoản trên máy tính và điện thoại để đồng bộ Kanji, từ vựng, FSRS, bài học N3 và XP Võ đường.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
