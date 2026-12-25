import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface MobileTopBarContextValue {
  leftEl: HTMLDivElement | null;
  rightEl: HTMLDivElement | null;
  setLeftEl: (el: HTMLDivElement | null) => void;
  setRightEl: (el: HTMLDivElement | null) => void;
  hasCustomLeft: boolean;
  registerLeft: () => () => void;
  hideBottomNav: boolean;
  registerHideBottomNav: () => () => void;
}

const MobileTopBarContext = createContext<MobileTopBarContextValue | null>(null);

export function MobileTopBarProvider({ children }: { children: ReactNode }) {
  const [leftEl, setLeftEl] = useState<HTMLDivElement | null>(null);
  const [rightEl, setRightEl] = useState<HTMLDivElement | null>(null);
  const [leftCount, setLeftCount] = useState(0);
  const [hideCount, setHideCount] = useState(0);

  const registerLeft = useCallback(() => {
    setLeftCount((c) => c + 1);
    return () => setLeftCount((c) => Math.max(0, c - 1));
  }, []);

  const registerHideBottomNav = useCallback(() => {
    setHideCount((c) => c + 1);
    return () => setHideCount((c) => Math.max(0, c - 1));
  }, []);

  return (
    <MobileTopBarContext.Provider
      value={{
        leftEl,
        rightEl,
        setLeftEl,
        setRightEl,
        hasCustomLeft: leftCount > 0,
        registerLeft,
        hideBottomNav: hideCount > 0,
        registerHideBottomNav,
      }}
    >
      {children}
    </MobileTopBarContext.Provider>
  );
}

export function useMobileTopBarSlots() {
  const ctx = useContext(MobileTopBarContext);
  if (!ctx) throw new Error("useMobileTopBarSlots must be used inside MobileTopBarProvider");
  return ctx;
}

/** Portals page-specific mobile selector pill into the left side of MobileTopBar. */
export function MobileTopBarLeft({ children }: { children: ReactNode }) {
  const ctx = useContext(MobileTopBarContext);
  const registerLeft = ctx?.registerLeft;

  useEffect(() => {
    if (!registerLeft) return;
    return registerLeft();
  }, [registerLeft]);

  if (!ctx?.leftEl) return null;
  return createPortal(children, ctx.leftEl);
}

/** Portals page-specific mobile icon buttons into MobileTopBar right next to Furigana. */
export function MobileTopBarRight({ children }: { children: ReactNode }) {
  const ctx = useContext(MobileTopBarContext);
  if (!ctx?.rightEl) return null;
  return createPortal(children, ctx.rightEl);
}

/** Temporarily hides the Floating Washi Dock on mobile (e.g., during an active JLPT exam). */
export function useMobileHideBottomNav(hidden: boolean) {
  const ctx = useContext(MobileTopBarContext);
  const registerHideBottomNav = ctx?.registerHideBottomNav;

  useEffect(() => {
    if (!hidden || !registerHideBottomNav) return;
    return registerHideBottomNav();
  }, [hidden, registerHideBottomNav]);
}
