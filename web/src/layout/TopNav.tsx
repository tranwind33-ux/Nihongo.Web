import { useEffect, useRef, useState } from "react";
import type { PageKey } from "../app/navigation";
import { FuriganaIcon } from "../components/FuriganaIcon";
import { NavIcon } from "../components/NavIcons";
import { AMBIENTS, EFFECTS, THEMES, type AppSettings } from "../components/SettingsModal";
import type { AuthUser } from "../services";

const PRIMARY_TABS: { key: PageKey; label: string }[] = [
  { key: "overview", label: "Tổng quan" },
  { key: "vocabulary", label: "Từ vựng" },
  { key: "kanji", label: "Kanji" },
  { key: "grammar", label: "Ngữ pháp" },
  { key: "review", label: "Ôn tập" },
];

const MORE_GROUPS: { section: string; items: { key: PageKey; label: string }[] }[] = [
  {
    section: "HỌC",
    items: [
      { key: "alphabet", label: "Bảng chữ cái" },
      { key: "lessons", label: "Bài học N3" },
      { key: "sentences", label: "Tập dịch câu" },
    ],
  },
  {
    section: "LUYỆN",
    items: [{ key: "game", label: "Trò chơi" }],
  },
  {
    section: "THEO DÕI",
    items: [{ key: "progress", label: "Tiến độ & Điểm yếu" }],
  },
];

const MORE_PAGE_KEYS = new Set<PageKey>([...MORE_GROUPS.flatMap((g) => g.items.map((i) => i.key)), "admin"]);

interface Props {
  page: PageKey;
  reviewDueCount: number;
  onSelectPage: (page: PageKey) => void;
  settings: AppSettings;
  onPatchSettings: (patch: Partial<AppSettings>) => void;
  onOpenSettings: () => void;
  onExpand: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
}

/**
 * Unified single-row Desktop Top Navigation:
 * [あ Nihongo]  Tổng quan  Từ vựng  Kanji  Ngữ pháp  Ôn tập (9)  Thêm ▾    [ふ] [Theme] [Đăng nhập] [⤢]
 * Fixed button widths & labels ensure 0px horizontal jitter across all 10 routes.
 */
export function TopNav({
  page,
  reviewDueCount,
  onSelectPage,
  settings,
  onPatchSettings,
  onOpenSettings,
  onExpand,
  user,
  onOpenAuth,
}: Props) {
  const [openMenu, setOpenMenu] = useState<"more" | "theme" | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const isMoreActive = MORE_PAGE_KEYS.has(page);
  const activeTheme = THEMES.find((t) => t.id === settings.theme) ?? THEMES[0];
  const activeAmbient = AMBIENTS.find((a) => a.id === settings.ambient) ?? AMBIENTS[0];

  return (
    <header ref={headerRef} className="desktop-topnav">
      <div className="desktop-topnav-inner">
        {/* Left: Brand */}
        <button
          type="button"
          className="topnav-brand"
          onClick={() => {
            onSelectPage("overview");
            setOpenMenu(null);
          }}
          title="Về trang Tổng quan"
        >
          <span className="topnav-brand-mark" aria-hidden="true">あ</span>
          <span className="topnav-brand-title">Nihongo</span>
        </button>

        {/* Center: 5 Core Tabs + Fixed-Label Thêm ▾ Dropdown */}
        <nav className="topnav-links" aria-label="Điều hướng chính">
          {PRIMARY_TABS.map((item) => {
            const isActive = page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`topnav-tab ${isActive ? "active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => {
                  onSelectPage(item.key);
                  setOpenMenu(null);
                }}
              >
                <span>{item.label}</span>
                {item.key === "review" && reviewDueCount > 0 && (
                  <span className="topnav-due-badge" aria-label={`${reviewDueCount} thẻ đến hạn`}>
                    {reviewDueCount}
                  </span>
                )}
              </button>
            );
          })}

          <div className="topnav-dropdown-wrap">
            <button
              type="button"
              className={`topnav-tab topnav-dropdown-trigger ${isMoreActive || openMenu === "more" ? "active" : ""}`}
              aria-expanded={openMenu === "more"}
              aria-haspopup="menu"
              onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
            >
              <span>Thêm</span>
              {isMoreActive && <span className="topnav-more-dot" aria-hidden="true" />}
              <svg
                className={`topnav-chevron ${openMenu === "more" ? "is-open" : ""}`}
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {openMenu === "more" && (
              <div className="topnav-popover topnav-popover--nav" role="menu" aria-label="Thêm mục học và luyện tập">
                {MORE_GROUPS.map((group) => (
                  <div key={group.section}>
                    <div className="topnav-menu-section">{group.section}</div>
                    {group.items.map((item) => {
                      const isActive = page === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="menuitem"
                          className={`topnav-menu-item ${isActive ? "active" : ""}`}
                          onClick={() => {
                            onSelectPage(item.key);
                            setOpenMenu(null);
                          }}
                        >
                          <NavIcon name={item.key} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}

                {user?.role === "admin" && (
                  <div>
                    <div className="topnav-menu-section">QUẢN TRỊ</div>
                    <button
                      type="button"
                      role="menuitem"
                      className={`topnav-menu-item ${page === "admin" ? "active" : ""}`}
                      onClick={() => {
                        onSelectPage("admin");
                        setOpenMenu(null);
                      }}
                    >
                      <NavIcon name="admin" />
                      <span>Quản trị hệ thống</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Right: [ふ] [Theme] [Đăng nhập] [⤢] */}
        <div className="topnav-right" role="toolbar" aria-label="Tiện ích nhanh">
          <button
            type="button"
            className={`icon-btn topnav-icon-btn ${settings.showFurigana ? "active" : ""}`}
            title={settings.showFurigana ? "Đang hiện phiên âm Kanji (bấm để ẩn)" : "Đang ẩn phiên âm Kanji (bấm để hiện)"}
            aria-label="Ẩn hiện phiên âm Kanji"
            aria-pressed={settings.showFurigana}
            onClick={() => onPatchSettings({ showFurigana: !settings.showFurigana })}
          >
            <FuriganaIcon active={settings.showFurigana} />
          </button>

          <div className="topnav-dropdown-wrap">
            <button
              type="button"
              className={`topnav-pill-btn ${openMenu === "theme" || settings.ambient !== "off" ? "active" : ""}`}
              aria-expanded={openMenu === "theme"}
              aria-haspopup="dialog"
              aria-label="Chọn giao diện và âm thanh nền"
              title={`Giao diện: ${activeTheme.name} · Nhạc nền: ${activeAmbient.label}`}
              onClick={() => setOpenMenu((m) => (m === "theme" ? null : "theme"))}
            >
              <span
                className="topnav-theme-dot"
                style={{ background: activeTheme.swatch[1] }}
                aria-hidden="true"
              />
              <span className="topnav-pill-label">Theme</span>
              <svg
                className={`topnav-chevron ${openMenu === "theme" ? "is-open" : ""}`}
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {openMenu === "theme" && (
              <div className="topnav-popover topnav-popover--theme" role="dialog" aria-label="Chọn theme, hiệu ứng và nhạc nền">
                <div className="eyebrow" style={{ marginBottom: 6 }}>Chủ đề ({THEMES.length})</div>
                <div className="topnav-theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`topnav-theme-chip ${settings.theme === t.id ? "active" : ""}`}
                      onClick={() => onPatchSettings(t.id === "meadow" ? { theme: t.id, effect: "animals" } : { theme: t.id })}
                    >
                      <span className="topnav-swatch-pair" aria-hidden="true">
                        <span style={{ background: t.swatch[0] }} />
                        <span style={{ background: t.swatch[1] }} />
                      </span>
                      <span className="topnav-theme-name">{t.name}</span>
                    </button>
                  ))}
                </div>

                <div className="eyebrow" style={{ marginTop: 11, marginBottom: 6 }}>Hiệu ứng</div>
                <div className="topnav-mini-pills">
                  {EFFECTS.map((ef) => (
                    <button
                      key={ef.id}
                      type="button"
                      className={`topnav-mini-pill ${settings.effect === ef.id ? "active" : ""}`}
                      onClick={() => onPatchSettings({ effect: ef.id })}
                    >
                      {ef.label}
                    </button>
                  ))}
                </div>

                <div className="eyebrow" style={{ marginTop: 11, marginBottom: 6 }}>Nhạc nền thư giãn</div>
                <div className="topnav-mini-pills">
                  {AMBIENTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`topnav-mini-pill ${settings.ambient === a.id ? "active" : ""}`}
                      onClick={() => onPatchSettings({ ambient: a.id })}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>

                {settings.ambient !== "off" && (
                  <div className="topnav-volume-row">
                    <span>Âm lượng</span>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={settings.ambientVolume}
                      onChange={(e) => onPatchSettings({ ambientVolume: Number(e.target.value) })}
                      aria-label="Âm lượng nhạc nền"
                    />
                    <strong>{Math.round(settings.ambientVolume * 100)}%</strong>
                  </div>
                )}

                <div className="topnav-popover-footer">
                  <button
                    type="button"
                    className="btn-link"
                    style={{ width: "100%", textAlign: "center", padding: "6px 8px" }}
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSettings();
                    }}
                  >
                    Cài đặt đầy đủ (Giọng đọc &amp; Sao lưu) →
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`topnav-account-pill ${user ? "is-signed-in" : ""}`}
            onClick={() => {
              setOpenMenu(null);
              onOpenAuth();
            }}
            title={user ? `Đã đồng bộ: ${user.displayName} (@${user.username})` : "Đăng nhập / Đăng ký để đồng bộ tiến độ"}
          >
            <span className="topnav-avatar" aria-hidden="true">
              {user ? (
                user.displayName.trim().slice(0, 1).toUpperCase()
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              )}
            </span>
            <span className="topnav-account-name">{user ? user.displayName : "Đăng nhập"}</span>
            {user && <span className="sync-dot" aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="icon-btn topnav-icon-btn"
            title="Thu gọn thanh điều hướng (toàn màn hình)"
            aria-label="Mở rộng không gian học"
            onClick={() => {
              setOpenMenu(null);
              onExpand();
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
