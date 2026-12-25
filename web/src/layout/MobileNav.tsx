import { useEffect, useState } from "react";
import { NAV_ITEMS, type PageKey } from "../app/navigation";
import { FuriganaIcon } from "../components/FuriganaIcon";
import { NavIcon } from "../components/NavIcons";
import { useMobileTopBarSlots } from "../contexts/MobileTopBarContext";
import type { AuthUser } from "../services";

/** 5 Core Tabs pinned to the Floating Washi Dock (Mẫu 1). */
const CORE_DOCK_TABS: { key: PageKey; shortLabel: string }[] = [
  { key: "overview", shortLabel: "Tổng quan" },
  { key: "vocabulary", shortLabel: "Từ vựng" },
  { key: "kanji", shortLabel: "Kanji" },
  { key: "grammar", shortLabel: "Ngữ pháp" },
  { key: "review", shortLabel: "Ôn & Thi" },
];

/** 5 Extended Learning Tabs inside the Auto-Close More Bottom Sheet (Admin excluded on Mobile). */
const MORE_SHEET_TABS: { key: PageKey; label: string; shortLabel: string; sub: string; fullWidth?: boolean }[] = [
  { key: "alphabet", label: "Bảng chữ cái", shortLabel: "Kana", sub: "Hiragana · Katakana" },
  { key: "lessons", label: "Bài học N3", shortLabel: "Bài N3", sub: "Khóa học 24 chương" },
  { key: "sentences", label: "Tập dịch câu", shortLabel: "Tập dịch", sub: "Luyện dịch & đọc hiểu" },
  { key: "game", label: "Trò chơi Dojo", shortLabel: "Dojo", sub: "5 chế độ phản xạ" },
  { key: "progress", label: "Tiến độ & Điểm yếu", shortLabel: "Tiến độ", sub: "Thống kê, XP & từ hay quên", fullWidth: true },
];

interface MobileTopBarProps {
  page: PageKey;
  showFurigana: boolean;
  user: AuthUser | null;
  onToggleFurigana: () => void;
  onOpenAuth: () => void;
}

export function MobileTopBar({
  page,
  showFurigana,
  user,
  onToggleFurigana,
  onOpenAuth,
}: MobileTopBarProps) {
  const { setLeftEl, setRightEl, hasCustomLeft, hideBottomNav } = useMobileTopBarSlots();
  const activeLabel = NAV_ITEMS.find((item) => item.key === page)?.label ?? "Nihongo";

  return (
    <header className="mobile-topbar">
      <div className="mobile-topbar-left">
        <div ref={setLeftEl} className="mobile-topbar-slot-left" />
        {!hasCustomLeft && (
          <div className="mobile-context-pill is-static">
            <span className="mobile-context-pill-icon" aria-hidden="true">
              <NavIcon name={page} />
            </span>
            <span className="mobile-context-pill-label">{activeLabel}</span>
          </div>
        )}
      </div>

      {!hideBottomNav && (
        <div className="mobile-topbar-actions" role="toolbar" aria-label="Tiện ích nhanh">
          <div ref={setRightEl} className="mobile-topbar-slot-right" />

          <button
            type="button"
            className={`mobile-ghost-btn ${showFurigana ? "active" : ""}`}
            title={showFurigana ? "Đang hiện phiên âm Kanji (bấm để ẩn)" : "Đang ẩn phiên âm Kanji (bấm để hiện)"}
            aria-label="Ẩn hiện phiên âm Kanji"
            aria-pressed={showFurigana}
            onClick={onToggleFurigana}
          >
            <FuriganaIcon active={showFurigana} />
          </button>

          <button
            type="button"
            className={`mobile-ghost-btn mobile-account-btn ${user ? "is-signed-in" : ""}`}
            title={user ? `Tài khoản: ${user.displayName}` : "Đăng nhập / Đăng ký"}
            aria-label={user ? `Tài khoản ${user.displayName}` : "Đăng nhập hoặc đăng ký"}
            onClick={onOpenAuth}
          >
            {user ? (
              <>
                <span style={{ fontSize: 13, fontWeight: 800, lineHeight: 1 }}>
                  {user.displayName.trim().slice(0, 1).toUpperCase()}
                </span>
                <span className="mobile-sync-dot" aria-hidden="true" />
              </>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            )}
          </button>
        </div>
      )}
    </header>
  );
}

interface MobileBottomNavProps {
  page: PageKey;
  reviewDueCount?: number;
  ambientActive: boolean;
  user: AuthUser | null;
  onSelectPage: (page: PageKey) => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function MobileBottomNav({
  page,
  reviewDueCount = 0,
  ambientActive,
  user,
  onSelectPage,
  onOpenSettings,
  onLogout,
}: MobileBottomNavProps) {
  const { hideBottomNav } = useMobileTopBarSlots();
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (!sheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen]);

  useEffect(() => {
    setSheetOpen(false);
  }, [page]);

  if (hideBottomNav) return null;

  const activeExtra = MORE_SHEET_TABS.find((t) => t.key === page);
  const isMoreActive = Boolean(activeExtra);

  return (
    <>
      <nav className="mobile-floating-dock" aria-label="Điều hướng chính">
        {CORE_DOCK_TABS.map((tab) => {
          const isActive = page === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              className={`mobile-dock-tab ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              aria-label={tab.shortLabel}
              onClick={() => {
                setSheetOpen(false);
                onSelectPage(tab.key);
              }}
            >
              <span className="mobile-dock-icon">
                <NavIcon name={tab.key} />
                {tab.key === "review" && reviewDueCount > 0 && !isActive && (
                  <span className="mobile-dock-badge" aria-hidden="true">
                    {reviewDueCount > 99 ? "99" : reviewDueCount}
                  </span>
                )}
              </span>
              {isActive && <span className="mobile-dock-label">{tab.shortLabel}</span>}
            </button>
          );
        })}

        <button
          type="button"
          className={`mobile-dock-tab ${isMoreActive || sheetOpen ? "active" : ""}`}
          aria-expanded={sheetOpen}
          aria-label="Mở thêm mục học và cài đặt"
          onClick={() => setSheetOpen((v) => !v)}
        >
          <span className="mobile-dock-icon">
            {activeExtra ? (
              <NavIcon name={activeExtra.key} />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="4" width="6" height="6" rx="1.5" />
                <rect x="14" y="4" width="6" height="6" rx="1.5" />
                <rect x="4" y="14" width="6" height="6" rx="1.5" />
                <rect x="14" y="14" width="6" height="6" rx="1.5" />
              </svg>
            )}
          </span>
          {activeExtra && <span className="mobile-dock-label">{activeExtra.shortLabel}</span>}
        </button>
      </nav>

      {sheetOpen && (
        <div
          className="mobile-more-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mục học mở rộng"
          onClick={() => setSheetOpen(false)}
        >
          <div className="mobile-more-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-more-handle" aria-hidden="true" />
            <div className="mobile-more-head">
              <strong>Mục học mở rộng</strong>
              <button type="button" className="modal-close-btn" title="Đóng" aria-label="Đóng" onClick={() => setSheetOpen(false)}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="mobile-more-grid">
              {MORE_SHEET_TABS.map((item) => {
                const isAct = page === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`mobile-more-card ${isAct ? "active" : ""} ${item.fullWidth ? "is-full" : ""}`}
                    onClick={() => {
                      setSheetOpen(false);
                      onSelectPage(item.key);
                    }}
                  >
                    <span className="mobile-more-card-icon" aria-hidden="true">
                      <NavIcon name={item.key} />
                    </span>
                    <span className="mobile-more-card-text">
                      <strong>{item.label}</strong>
                      <small>{item.sub}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mobile-more-footer">
              <button
                type="button"
                className={`icon-btn ${ambientActive ? "active" : ""}`}
                title="Cài đặt chủ đề, hiệu ứng & âm thanh"
                aria-label="Cài đặt"
                onClick={() => {
                  setSheetOpen(false);
                  onOpenSettings();
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-compact mobile-logout-btn"
                disabled={!user}
                title={user ? `Thoát tài khoản ${user.displayName}` : "Chưa đăng nhập"}
                onClick={() => {
                  setSheetOpen(false);
                  onLogout();
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Thoát tài khoản</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
