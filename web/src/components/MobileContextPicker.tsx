import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PageKey } from "../app/navigation";
import { MobileTopBarLeft } from "../contexts/MobileTopBarContext";
import { NavIcon } from "./NavIcons";

interface MobileContextPickerProps {
  icon: PageKey;
  label: string;
  sheetTitle: string;
  sheetHint?: string;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Optional click-only pill (no dropdown sheet, e.g., single-section exam title). */
  staticOnly?: boolean;
  children?: (close: () => void) => ReactNode;
}

/**
 * Mẫu 1 Auto-Hiding Mobile Context Pill + Drop-Sheet.
 * Mounts cleanly into the MobileTopBar left slot; tapping any choice collapses the sheet immediately.
 */
export function MobileContextPicker({
  icon,
  label,
  sheetTitle,
  sheetHint = "Chọn xong tự ẩn",
  open: controlledOpen,
  onOpenChange,
  staticOnly = false,
  children,
}: MobileContextPickerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  return (
    <>
      <MobileTopBarLeft>
        {staticOnly || !children ? (
          <div className="mobile-context-pill is-static" title={label}>
            <span className="mobile-context-pill-icon" aria-hidden="true">
              <NavIcon name={icon} />
            </span>
            <span className="mobile-context-pill-label">{label}</span>
          </div>
        ) : (
          <button
            type="button"
            className={`mobile-context-pill ${isOpen ? "is-open" : ""}`}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            title={label}
            onClick={() => setOpen(!isOpen)}
          >
            <span className="mobile-context-pill-icon" aria-hidden="true">
              <NavIcon name={icon} />
            </span>
            <span className="mobile-context-pill-label">{label}</span>
            <svg
              className="mobile-context-pill-caret"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}
      </MobileTopBarLeft>

      {isOpen &&
        children &&
        createPortal(
          <div
            className="mobile-picker-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={sheetTitle}
            onClick={() => setOpen(false)}
          >
            <div className="mobile-picker-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="mobile-picker-head">
                <span className="mobile-picker-title">{sheetTitle}</span>
                <span className="mobile-picker-hint">{sheetHint} ✓</span>
              </div>
              {children(() => setOpen(false))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
