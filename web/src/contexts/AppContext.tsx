import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AtmosphereEffect } from "../components/AtmosphereLayer";
import type { AppSettings, AppTheme } from "../components/SettingsModal";
import { api, type AuthUser } from "../services";
import { ambientAudio, type AmbientPreset } from "../services/ambientAudio";
import {
  loadDojoProgress,
  mergeDojoProgress,
  normalizeDojoProgress,
  saveDojoProgress,
  type DojoProgress,
} from "../services/gameProgression";
import { getAuthToken, invalidateCache, setAuthToken } from "../services/http";
import { setSpeechRate } from "../services/speech";

const SENTENCES_DONE_KEY = "nihongo.sentences.done.v1";
const VOCAB_REMEMBERED_KEY = "nihongo.vocab.remembered.v1";
const CACHE_OWNER_KEY = "nihongo.cache.owner";
const JLPT_DRAFT_KEY = "nihongo.jlpt.draft.v1";

function getCacheOwner(): string {
  try {
    return localStorage.getItem(CACHE_OWNER_KEY) || "guest";
  } catch {
    return "guest";
  }
}

function setCacheOwner(owner: string) {
  try {
    localStorage.setItem(CACHE_OWNER_KEY, owner);
  } catch {
    // ignore storage errors
  }
}

function loadInitialSettings(): AppSettings {
  const savedEffect = localStorage.getItem("nihongo.effect") as AtmosphereEffect | null;
  const legacySakura = localStorage.getItem("nihongo.sakura") !== "0";
  return {
    theme: (localStorage.getItem("nihongo.theme") as AppTheme) || "sakura",
    effect: savedEffect || (legacySakura ? "sakura" : "none"),
    ambient: (localStorage.getItem("nihongo.ambient") as AmbientPreset) || "off",
    ambientVolume: Number(localStorage.getItem("nihongo.ambientVol") || "0.25"),
    showFurigana: localStorage.getItem("nihongo.furigana") !== "0",
    speechRate: Number(localStorage.getItem("nihongo.speechRate") || "0.92"),
  };
}

function persistSettingsLocally(next: AppSettings) {
  try {
    localStorage.setItem("nihongo.theme", next.theme);
    localStorage.setItem("nihongo.effect", next.effect);
    localStorage.setItem("nihongo.ambient", next.ambient);
    localStorage.setItem("nihongo.ambientVol", String(next.ambientVolume));
    localStorage.setItem("nihongo.furigana", next.showFurigana ? "1" : "0");
    localStorage.setItem("nihongo.speechRate", String(next.speechRate));
  } catch {
    // ignore storage errors
  }
}

function loadLocalStringSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalStringSet(storageKey: string, items: Set<string>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...items]));
  } catch {
    // ignore storage errors
  }
}

export interface AppContextValue {
  user: AuthUser | null;
  authChecked: boolean;
  syncVersion: number;
  lastSyncedAt: Date | null;
  syncing: boolean;
  reviewDueCount: number;
  setReviewDueCount: (count: number) => void;
  settings: AppSettings;
  patchSettings: (patch: Partial<AppSettings>) => void;
  dojo: DojoProgress;
  sentencesDone: Set<string>;
  toggleSentenceDone: (id: string) => void;
  markSentenceDone: (id: string) => void;
  vocabRemembered: Set<string>;
  toggleVocabRemembered: (id: string) => void;
  rehydrateFromServer: (mode?: "merge" | "replace") => Promise<void>;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, password: string, displayName?: string, importGuestData?: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [reviewDueCount, setReviewDueCount] = useState(0);

  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [dojo, setDojo] = useState<DojoProgress>(loadDojoProgress);
  const [sentencesDone, setSentencesDone] = useState<Set<string>>(() => loadLocalStringSet(SENTENCES_DONE_KEY));
  const [vocabRemembered, setVocabRemembered] = useState<Set<string>>(() => loadLocalStringSet(VOCAB_REMEMBERED_KEY));
  const hydratedRef = useRef(false);
  const lastFocusSyncRef = useRef(0);

  const patchSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persistSettingsLocally(next);
      api.saveUserState("app-settings", next).catch(() => {});
      return next;
    });
  }, []);

  const persistSentences = useCallback((next: Set<string>) => {
    saveLocalStringSet(SENTENCES_DONE_KEY, next);
    api.saveUserState("sentences-done", [...next]).catch(() => {});
  }, []);

  const toggleSentenceDone = useCallback((id: string) => {
    setSentencesDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persistSentences(next);
      return next;
    });
  }, [persistSentences]);

  const markSentenceDone = useCallback((id: string) => {
    setSentencesDone((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persistSentences(next);
      return next;
    });
  }, [persistSentences]);

  const persistVocabRemembered = useCallback((next: Set<string>) => {
    saveLocalStringSet(VOCAB_REMEMBERED_KEY, next);
    api.saveUserState("vocab-remembered", [...next]).catch(() => {});
  }, []);

  const toggleVocabRemembered = useCallback((id: string) => {
    setVocabRemembered((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persistVocabRemembered(next);
      return next;
    });
  }, [persistVocabRemembered]);

  const rehydrateFromServer = useCallback(async (mode: "merge" | "replace" = "merge") => {
    try {
      const state = await api.getUserState();

      // 1) Dojo progress
      const remoteDojo = state["dojo-progress"] as Partial<DojoProgress> | null | undefined;
      if (mode === "replace") {
        const nextDojo = normalizeDojoProgress(remoteDojo);
        saveDojoProgress(nextDojo, false);
        setDojo(nextDojo);
      } else {
        const localDojo = loadDojoProgress();
        const mergedDojo = mergeDojoProgress(localDojo, remoteDojo);
        const localChanged = JSON.stringify(mergedDojo) !== JSON.stringify(localDojo);
        const remoteNeedsPush = !remoteDojo || JSON.stringify(mergedDojo) !== JSON.stringify(remoteDojo);
        saveDojoProgress(mergedDojo, remoteNeedsPush);
        if (localChanged) setDojo(mergedDojo);
      }

      // 2) Completed sentence IDs
      const remoteDone = Array.isArray(state["sentences-done"])
        ? state["sentences-done"].filter((x): x is string => typeof x === "string")
        : [];
      if (mode === "replace") {
        const nextDone = new Set<string>(remoteDone);
        saveLocalStringSet(SENTENCES_DONE_KEY, nextDone);
        setSentencesDone(nextDone);
      } else {
        const localDone = loadLocalStringSet(SENTENCES_DONE_KEY);
        const unionDone = new Set<string>([...localDone, ...remoteDone]);
        if (unionDone.size !== localDone.size) {
          saveLocalStringSet(SENTENCES_DONE_KEY, unionDone);
          setSentencesDone(unionDone);
        }
        if (unionDone.size > remoteDone.length) {
          api.saveUserState("sentences-done", [...unionDone]).catch(() => {});
        }
      }

      // 3) Remembered vocabulary IDs
      const remoteVocab = Array.isArray(state["vocab-remembered"])
        ? state["vocab-remembered"].filter((x): x is string => typeof x === "string")
        : [];
      if (mode === "replace") {
        const nextVocab = new Set<string>(remoteVocab);
        saveLocalStringSet(VOCAB_REMEMBERED_KEY, nextVocab);
        setVocabRemembered(nextVocab);
      } else {
        const localVocab = loadLocalStringSet(VOCAB_REMEMBERED_KEY);
        const unionVocab = new Set<string>([...localVocab, ...remoteVocab]);
        if (unionVocab.size !== localVocab.size) {
          saveLocalStringSet(VOCAB_REMEMBERED_KEY, unionVocab);
          setVocabRemembered(unionVocab);
        }
        if (unionVocab.size > remoteVocab.length) {
          api.saveUserState("vocab-remembered", [...unionVocab]).catch(() => {});
        }
      }

      // 4) Settings
      const remoteSettings = state["app-settings"] as Partial<AppSettings> | null | undefined;
      if (remoteSettings && typeof remoteSettings === "object") {
        setSettings((prev) => {
          const merged: AppSettings = { ...prev, ...remoteSettings };
          persistSettingsLocally(merged);
          return merged;
        });
      }

      setLastSyncedAt(new Date());
      api.review().then((deck) => setReviewDueCount(deck.dueCount ?? 0)).catch(() => {});
    } catch {
      // keep local cache silently if server is temporarily unreachable
    }
  }, []);

  const resetLocalLearningCache = useCallback(() => {
    const emptyDojo = normalizeDojoProgress(null);
    saveDojoProgress(emptyDojo, false);
    setDojo(emptyDojo);

    const emptyDone = new Set<string>();
    saveLocalStringSet(SENTENCES_DONE_KEY, emptyDone);
    setSentencesDone(emptyDone);

    const emptyVocab = new Set<string>();
    saveLocalStringSet(VOCAB_REMEMBERED_KEY, emptyVocab);
    setVocabRemembered(emptyVocab);

    setReviewDueCount(0);
    try {
      localStorage.removeItem(JLPT_DRAFT_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const login = useCallback(async (username: string, password: string): Promise<AuthUser> => {
    setSyncing(true);
    try {
      const session = await api.login(username, password);
      resetLocalLearningCache();
      setAuthToken(session.token);
      setCacheOwner(session.user.id);
      setUser(session.user);
      invalidateCache();
      await rehydrateFromServer("replace");
      setSyncVersion((v) => v + 1);
      return session.user;
    } finally {
      setSyncing(false);
    }
  }, [rehydrateFromServer, resetLocalLearningCache]);

  const register = useCallback(
    async (username: string, password: string, displayName?: string, importGuestData = true): Promise<AuthUser> => {
      setSyncing(true);
      try {
        const wasGuestCache = getCacheOwner() === "guest";
        const session = await api.register(username, password, displayName, importGuestData);
        if (!importGuestData || !wasGuestCache) {
          resetLocalLearningCache();
        }
        setAuthToken(session.token);
        setCacheOwner(session.user.id);
        setUser(session.user);
        invalidateCache();
        await rehydrateFromServer(importGuestData && wasGuestCache ? "merge" : "replace");
        setSyncVersion((v) => v + 1);
        return session.user;
      } finally {
        setSyncing(false);
      }
    },
    [rehydrateFromServer, resetLocalLearningCache]
  );

  const logout = useCallback(async () => {
    setSyncing(true);
    try {
      await api.logout().catch(() => {});
      setAuthToken(null);
      setCacheOwner("guest");
      setUser(null);
      resetLocalLearningCache();
      invalidateCache();
      await rehydrateFromServer("replace");
      setSyncVersion((v) => v + 1);
    } finally {
      setSyncing(false);
    }
  }, [rehydrateFromServer, resetLocalLearningCache]);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      invalidateCache();
      await rehydrateFromServer(user ? "replace" : "merge");
      setSyncVersion((v) => v + 1);
    } finally {
      setSyncing(false);
    }
  }, [rehydrateFromServer, user]);

  // Initial startup: verify saved session token (if any) and hydrate synced state
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    (async () => {
      try {
        const me = await api.me();
        if (me.authenticated && me.user) {
          if (getCacheOwner() !== me.user.id) {
            resetLocalLearningCache();
          }
          setCacheOwner(me.user.id);
          setUser(me.user);
          await rehydrateFromServer("replace");
        } else {
          const prevOwner = getCacheOwner();
          if (getAuthToken()) setAuthToken(null);
          setUser(null);
          if (prevOwner !== "guest") {
            // Session expired or revoked: wipe previous account's local cache so it never leaks into Guest
            setCacheOwner("guest");
            resetLocalLearningCache();
            await rehydrateFromServer("replace");
          } else {
            await rehydrateFromServer("merge");
          }
        }
      } catch {
        // Server temporarily unreachable: keep existing local cache intact without pushing across profiles
      } finally {
        setAuthChecked(true);
      }
    })();
  }, [rehydrateFromServer, resetLocalLearningCache]);

  // Auto-sync when returning to the app tab (e.g. after studying on phone/PC), throttled to 30s
  useEffect(() => {
    if (!user) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 30_000) return;
      lastFocusSyncRef.current = now;
      invalidateCache();
      rehydrateFromServer("replace").catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user, rehydrateFromServer]);

  useEffect(() => {
    const onDojoUpdate = (e: Event) => {
      const detail = (e as CustomEvent<DojoProgress>).detail;
      if (detail) setDojo(detail);
    };
    window.addEventListener("nihongo:dojo-updated", onDojoUpdate);
    return () => window.removeEventListener("nihongo:dojo-updated", onDojoUpdate);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    setSpeechRate(settings.speechRate);
  }, [settings.speechRate]);

  useEffect(() => {
    ambientAudio.setPreset(settings.ambient, settings.ambientVolume);
    return () => {
      if (settings.ambient === "off") ambientAudio.stop();
    };
  }, [settings.ambient, settings.ambientVolume]);

  return (
    <AppContext.Provider
      value={{
        user,
        authChecked,
        syncVersion,
        lastSyncedAt,
        syncing,
        reviewDueCount,
        setReviewDueCount,
        settings,
        patchSettings,
        dojo,
        sentencesDone,
        toggleSentenceDone,
        markSentenceDone,
        vocabRemembered,
        toggleVocabRemembered,
        rehydrateFromServer,
        login,
        register,
        logout,
        syncNow,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
