import type { CSSProperties } from "react";

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/** Compact search input with inline one-click clear button. */
export function SearchInput({ value, onChange, placeholder, style, ariaLabel }: Props) {
  return (
    <div className="search-input-wrap" style={{ position: "relative", display: "inline-flex", alignItems: "center", width: "100%", ...style }}>
      <input
        className="search-input"
        style={{ minHeight: 36, paddingRight: value ? 30 : 14 }}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          title="Xóa từ khóa tìm kiếm"
          aria-label="Xóa từ khóa tìm kiếm"
          style={{
            position: "absolute",
            right: 6,
            width: 22,
            height: 22,
            borderRadius: 999,
            border: "none",
            background: "var(--page-accent)",
            color: "var(--secondary)",
            display: "inline-grid",
            placeItems: "center",
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
