import { useRef, useState } from "react";
import { api } from "../services";
import type { AtmosphereEffect } from "./AtmosphereLayer";
import type { AmbientPreset } from "../services/ambientAudio";

export type AppTheme = "sakura" | "midnight" | "matcha" | "sky" | "momiji" | "sunset" | "cyber" | "ink" | "meadow";

export interface AppSettings {
  theme: AppTheme;
  effect: AtmosphereEffect;
  ambient: AmbientPreset;
  ambientVolume: number;
  showFurigana: boolean;
  speechRate: number;
}

interface Props {
  open: boolean;
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  onBackupRestored?: () => Promise<void> | void;
  onClose: () => void;
}

export const THEMES: { id: AppTheme; name: string; desc: string; swatch: [string, string, string] }[] = [
  { id: "sakura", name: "Sakura Washi", desc: "Giấy Nhật ấm & đỏ Torii", swatch: ["#FAF6F2", "#C94A4A", "#F29CB4"] },
  { id: "midnight", name: "Tokyo Midnight", desc: "Tối dịu mắt anime đêm", swatch: ["#131622", "#F07189", "#7CB2FF"] },
  { id: "matcha", name: "Kyoto Matcha", desc: "Trà xanh thanh tĩnh", swatch: ["#F4F7F2", "#2E7D5B", "#A7C957"] },
  { id: "sky", name: "Anime Sky", desc: "Trời xanh Shinkai", swatch: ["#F2F7FC", "#2563EB", "#60A5FA"] },
  { id: "momiji", name: "Momiji Thu", desc: "Lá phong đỏ Kyoto", swatch: ["#FCF6EE", "#C84B28", "#E9A23B"] },
  { id: "sunset", name: "Fuji Hoàng Hôn", desc: "Tím hồng chạng vạng", swatch: ["#FDF3F0", "#D94E73", "#4C4E9E"] },
  { id: "cyber", name: "Cyber Akihabara", desc: "Đêm Neon Cyan & Hồng", swatch: ["#0B0E17", "#F472B6", "#38BDF8"] },
  { id: "ink", name: "Thư Pháp Sumi", desc: "Tối giản mực tàu", swatch: ["#F6F4EF", "#1B1D1F", "#B33A3A"] },
  { id: "meadow", name: "Thảo Nguyên Thú Cưng", desc: "Shiba, mèo, thỏ nô đùa", swatch: ["#F4FAF0", "#35864D", "#D96B27"] },
];

export const EFFECTS: { id: AtmosphereEffect; label: string; desc: string }[] = [
  { id: "none", label: "Tắt", desc: "Yên tĩnh" },
  { id: "animals", label: "Thú cưng", desc: "Nô đùa vui vẻ" },
  { id: "sakura", label: "Anh đào", desc: "Cánh hoa rơi" },
  { id: "momiji", label: "Lá phong", desc: "Mùa thu đỏ" },
  { id: "snow", label: "Tuyết rơi", desc: "Hokkaido" },
  { id: "fireflies", label: "Đom đóm", desc: "Đêm hè ấm" },
  { id: "rain", label: "Mưa phùn", desc: "Mưa Kyoto" },
];

export const AMBIENTS: { id: AmbientPreset; label: string; desc: string }[] = [
  { id: "off", label: "Tắt", desc: "Yên tĩnh" },
  { id: "rain", label: "Mưa Kyoto", desc: "Mưa nhẹ" },
  { id: "wind", label: "Gió trúc", desc: "Gió thoảng" },
  { id: "koto", label: "Âm Koto", desc: "Ngũ cung" },
  { id: "lofi", label: "Lo-fi Đêm", desc: "Hòa âm êm" },
];

export function SettingsModal({ open, settings, onChange, onBackupRestored, onClose }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function handleExportBackup() {
    setBusy(true);
    setBackupMsg(null);
    try {
      const data = await api.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nihongo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupMsg({ ok: true, text: "Đã tải xuống bản sao lưu tiến độ (.json)." });
    } catch {
      setBackupMsg({ ok: false, text: "Không thể xuất sao lưu. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setBackupMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importBackup(parsed);
      await onBackupRestored?.();
      setBackupMsg({ ok: true, text: `Đã khôi phục thành công ${res.restored} nhóm dữ liệu tiến độ.` });
    } catch {
      setBackupMsg({ ok: false, text: "File sao lưu không hợp lệ hoặc bị lỗi." });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const activeTheme = THEMES.find((t) => t.id === settings.theme) ?? THEMES[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <div className="eyebrow">Cài đặt ứng dụng</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 20 }}>Chủ đề, Hiệu ứng &amp; Âm thanh</h2>
          </div>
          <button type="button" className="modal-close-btn" title="Đóng (Esc)" aria-label="Đóng" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Compact Dropdown Selectors for Theme, Effect & Ambient Sound */}
        <div className="eyebrow" style={{ marginBottom: 8 }}>Giao diện &amp; Không gian</div>
        <div className="settings-dropdown-group">
          <label className="settings-select-row">
            <div className="settings-select-meta">
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <strong>Chủ đề (Theme)</strong>
                <span style={{ display: "inline-flex", gap: 3 }}>
                  {activeTheme.swatch.map((c) => (
                    <span
                      key={c}
                      style={{ width: 11, height: 11, borderRadius: 999, background: c, border: "1px solid rgba(0,0,0,0.16)" }}
                    />
                  ))}
                </span>
              </div>
              <small>{activeTheme.desc}</small>
            </div>
            <select
              className="search-input settings-select-control"
              value={settings.theme}
              aria-label="Chọn chủ đề giao diện"
              onChange={(e) => {
                const nextTheme = e.target.value as AppTheme;
                onChange(nextTheme === "meadow" ? { theme: nextTheme, effect: "animals" } : { theme: nextTheme });
              }}
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>

          <label className="settings-select-row">
            <div className="settings-select-meta">
              <strong>Hiệu ứng nền</strong>
              <small>4 mùa Nhật Bản &amp; thú cưng</small>
            </div>
            <select
              className="search-input settings-select-control"
              value={settings.effect}
              aria-label="Chọn hiệu ứng nền"
              onChange={(e) => onChange({ effect: e.target.value as AtmosphereEffect })}
            >
              {EFFECTS.map((ef) => (
                <option key={ef.id} value={ef.id}>{ef.label} — {ef.desc}</option>
              ))}
            </select>
          </label>

          <label className="settings-select-row">
            <div className="settings-select-meta">
              <strong>Âm thanh nền</strong>
              <small>Thư giãn không cần mạng</small>
            </div>
            <select
              className="search-input settings-select-control"
              value={settings.ambient}
              aria-label="Chọn âm thanh nền"
              onChange={(e) => onChange({ ambient: e.target.value as AmbientPreset })}
            >
              {AMBIENTS.map((a) => (
                <option key={a.id} value={a.id}>{a.label} — {a.desc}</option>
              ))}
            </select>
          </label>

          {settings.ambient !== "off" && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", borderRadius: 10, background: "var(--page)" }}>
              <span style={{ fontSize: 12, color: "var(--secondary)", fontWeight: 600 }}>Âm lượng nền</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(e) => onChange({ ambientVolume: Number(e.target.value) })}
                style={{ flex: 1, accentColor: "var(--accent)" }}
              />
              <span style={{ fontSize: 12, fontWeight: 700, minWidth: 36, textAlign: "right" }}>
                {Math.round(settings.ambientVolume * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Display & Speech */}
        <div className="eyebrow" style={{ marginTop: 12, marginBottom: 8 }}>Hiển thị & Phát âm</div>
        <div style={{ display: "grid", gap: 8 }}>
          <div className="setting-row">
            <div>
              <div style={{ fontWeight: 600 }}>Phiên âm Kanji (Furigana)</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>Hiển thị Hiragana thẳng hàng trên từng chữ Kanji</div>
            </div>
            <button
              type="button"
              className={`chip ${settings.showFurigana ? "active" : ""}`}
              onClick={() => onChange({ showFurigana: !settings.showFurigana })}
            >
              {settings.showFurigana ? "Đang bật" : "Đang tắt"}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <div style={{ fontWeight: 600 }}>Tốc độ đọc tiếng Nhật</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>Áp dụng cho mọi nút loa nghe phát âm</div>
            </div>
            <div className="chip-row">
              {[0.75, 0.92, 1.1].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip ${settings.speechRate === r ? "active" : ""}`}
                  onClick={() => onChange({ speechRate: r })}
                >
                  {r === 0.75 ? "Chậm" : r === 0.92 ? "Chuẩn" : "Nhanh"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Backup & Restore */}
        <div className="eyebrow" style={{ marginTop: 14, marginBottom: 8 }}>Sao lưu & Khôi phục tiến độ</div>
        <div className="setting-row" style={{ flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 600 }}>Dữ liệu học tập cá nhân</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Xuất hoặc nhập lại Kanji đã nhớ, FSRS, XP Võ đường, bài N3 và bài dịch câu
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-compact" disabled={busy} onClick={handleExportBackup}>
              Xuất JSON
            </button>
            <button type="button" className="btn btn-secondary btn-compact" disabled={busy} onClick={() => fileRef.current?.click()}>
              Khôi phục…
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
          </div>
        </div>
        {backupMsg && (
          <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 8, color: backupMsg.ok ? "var(--success)" : "var(--accent-text)" }}>
            {backupMsg.text}
          </div>
        )}
      </div>
    </div>
  );
}
