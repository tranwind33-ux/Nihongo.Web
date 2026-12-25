import { useEffect } from "react";
import { NAV_ITEMS, type PageKey } from "../app/navigation";
import { FuriganaIcon } from "../components/FuriganaIcon";
import { NavIcon } from "../components/NavIcons";

const BOTTOM_TABS: { key: PageKey; shortLabel: string }[] = [
  { key: "overview", shortLabel: "Tổng quan" },
  { key: "vocabulary", shortLabel: "Từ vựng" },
  { key: "kanji", shortLabel: "Kanji" },
  { key: "grammar", shortLabel: "Ngữ pháp" },
  { key: "game", shortLabel: "Trò chơi" },
];

interface MobileTopBarProps {
  page: PageKey;
  menuOpen: boolean;
  showFurigana: boolean;
  ambientActive: boolean;
  onToggleMenu: () => void;
  onToggleFurigana: () => void;
  onOpenSettings: () => void;
}

export function MobileTopBar({
  page,
  menuOpen,
  showFurigana,
  ambientActive,
  onToggleMenu,
  onToggleFurigana,
  onOpenSettings,
}: MobileTopBarProps) {
  const activeLabel = NAV_ITEMS.find((item) => item.key === page)?.label ?? "Nihongo";

  return (
    <header className="mobile-topbar">
      <div className="mobile-topbar-left">
        <button
          type="button"
          className={`icon-btn mobile-menu-btn ${menuOpen ? "active" : ""}`}
          aria-label="Mở menu điều hướng"
          aria-expanded={menuOpen}
          onClick={onToggleMenu}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <div className="mobile-topbar-brand">
          <span className="mobile-brand-mark" aria-hidden="true">あ</span>
          <span className="mobile-topbar-title">{activeLabel}</span>
        </div>
      </div>

      <div className="mobile-topbar-actions" role="toolbar" aria-label="Tiện ích nhanh">
        <button
          type="button"
          className={`icon-btn ${showFurigana ? "active" : ""}`}
          title={showFurigana ? "Ẩn phiên âm Kanji" : "Hiện phiên âm Kanji"}
          aria-label="Ẩn hiện phiên âm Kanji"
          aria-pressed={showFurigana}
          onClick={onToggleFurigana}
        >
          <FuriganaIcon active={showFurigana} />
        </button>

        <button
          type="button"
          className={`icon-btn ${ambientActive ? "active" : ""}`}
          title="Cài đặt chủ đề & âm thanh"
          aria-label="Cài đặt"
          onClick={onOpenSettings}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>
    </header>
  );
}

interface MobileDrawerProps {
  open: boolean;
  page: PageKey;
  showFurigana: boolean;
  onSelectPage: (page: PageKey) => void;
  onToggleFurigana: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function MobileDrawer({
  open,
  page,
  showFurigana,
  onSelectPage,
  onToggleFurigana,
  onOpenSettings,
  onClose,
}: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="mobile-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Menu điều hướng">
      <aside className="mobile-drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mobile-drawer-head">
          <div className="brand" style={{ padding: 0 }}>
            <div className="brand-mark" aria-hidden="true">あ</div>
            <div>
              <div className="brand-title">Nihongo</div>
              <div className="brand-sub jp">日本語スタジオ</div>
            </div>
          </div>

          <button type="button" className="modal-close-btn" aria-label="Đóng menu" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav mobile-drawer-nav" aria-label="Tất cả mục học">
          {NAV_ITEMS.map((item) => (
            <div key={item.key}>
              {item.section && <div className="nav-section">{item.section}</div>}
              <button
                type="button"
                className={`nav-btn ${page === item.key ? "active" : ""}`}
                onClick={() => {
                  onSelectPage(item.key);
                  onClose();
                }}
              >
                <NavIcon name={item.key} />
                <span>{item.label}</span>
              </button>
            </div>
          ))}
        </nav>

        <div className="mobile-drawer-footer">
          <button
            type="button"
            className={`btn btn-secondary btn-compact ${showFurigana ? "active" : ""}`}
            style={{ flex: 1, borderColor: showFurigana ? "var(--accent)" : undefined, color: showFurigana ? "var(--accent-text)" : undefined }}
            onClick={onToggleFurigana}
          >
            <FuriganaIcon active={showFurigana} />
            <span>{showFurigana ? "Phiên âm: Bật" : "Phiên âm: Tắt"}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
          >
            Cài đặt
          </button>
        </div>
      </aside>
    </div>
  );
}

interface MobileBottomNavProps {
  page: PageKey;
  onSelectPage: (page: PageKey) => void;
}

export function MobileBottomNav({ page, onSelectPage }: MobileBottomNavProps) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Điều hướng nhanh dưới màn hình">
      {BOTTOM_TABS.map((tab) => {
        const isActive = page === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            className={`mobile-bottom-btn ${isActive ? "active" : ""}`}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelectPage(tab.key)}
          >
            <span className="mobile-bottom-icon">
              <NavIcon name={tab.key} />
            </span>
            <span className="mobile-bottom-label">{tab.shortLabel}</span>
          </button>
        );
      })}
    </nav>
  );
}
