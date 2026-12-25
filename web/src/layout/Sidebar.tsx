import type { PageKey } from "../app/navigation";
import { NAV_ITEMS } from "../app/navigation";
import { FuriganaIcon } from "../components/FuriganaIcon";
import { NavIcon } from "../components/NavIcons";
import type { AuthUser } from "../services";

interface Props {
  page: PageKey;
  onSelectPage: (page: PageKey) => void;
  showFurigana: boolean;
  onToggleFurigana: () => void;
  ambientActive: boolean;
  onOpenSettings: () => void;
  onExpand: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
}

export function Sidebar({
  page,
  onSelectPage,
  showFurigana,
  onToggleFurigana,
  ambientActive,
  onOpenSettings,
  onExpand,
  user,
  onOpenAuth,
}: Props) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">あ</div>
        <div>
          <div className="brand-title">Nihongo</div>
          <div className="brand-sub jp">日本語スタジオ</div>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Điều hướng chính">
        {NAV_ITEMS.map((item) => (
          <div key={item.key}>
            {item.section && <div className="nav-section">{item.section}</div>}
            <button
              className={`nav-btn ${page === item.key ? "active" : ""}`}
              onClick={() => onSelectPage(item.key)}
            >
              <NavIcon name={item.key} />
              <span>{item.label}</span>
            </button>
          </div>
        ))}
      </nav>

      {/* Account & Sync Trigger */}
      <div className="sidebar-account-wrap">
        <button
          type="button"
          className={`sidebar-account-btn ${user ? "is-signed-in" : ""}`}
          onClick={onOpenAuth}
          title={user ? `Đã đăng nhập: ${user.displayName} (@${user.username})` : "Đăng nhập / Đăng ký để đồng bộ toàn bộ tiến độ"}
        >
          <span className="account-avatar-sm" aria-hidden="true">
            {user ? (
              user.displayName.trim().slice(0, 1).toUpperCase()
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            )}
          </span>
          <span className="sidebar-account-text">
            <strong>{user ? user.displayName : "Đăng nhập / Đăng ký"}</strong>
            <small>{user ? "Đã đồng bộ" : "Đồng bộ tiến độ"}</small>
          </span>
          {user && <span className="sync-dot" aria-hidden="true" />}
        </button>
      </div>

      {/* Compact Pictographic Dock */}
      <div className="sidebar-dock" role="toolbar" aria-label="Tiện ích nhanh">
        <button
          type="button"
          className={`icon-btn ${showFurigana ? "active" : ""}`}
          title={showFurigana ? "Đang hiện phiên âm Kanji (bấm để ẩn)" : "Đang ẩn phiên âm Kanji (bấm để hiện)"}
          aria-label="Ẩn hiện phiên âm Kanji"
          aria-pressed={showFurigana}
          onClick={onToggleFurigana}
        >
          <FuriganaIcon active={showFurigana} />
        </button>

        <button
          type="button"
          className={`icon-btn ${ambientActive ? "active" : ""}`}
          title="Âm thanh nền & chủ đề"
          aria-label="Âm thanh nền"
          onClick={onOpenSettings}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Mở rộng toàn màn hình"
          aria-label="Mở rộng không gian học"
          onClick={onExpand}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
        </button>

        <button
          type="button"
          className="icon-btn"
          title="Cài đặt (Theme, Âm thanh nền, Hiển thị)"
          aria-label="Cài đặt"
          onClick={onOpenSettings}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
