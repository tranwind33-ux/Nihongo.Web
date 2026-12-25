import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AtmosphereEffect } from "../components/AtmosphereLayer";
import type { AppSettings, AppTheme } from "../components/SettingsModal";
import { api } from "../services";
import { ambientAudio, type AmbientPreset } from "../services/ambientAudio";
import { loadDojoProgress, mergeDojoProgress, saveDojoProgress, type DojoProgress } from "../services/gameProgression";
import { setSpeechRate } from "../services/speech";

const SENTENCES_DONE_KEY = "nihongo.sentences.done.v1";
const VOCAB_REMEMBERED_KEY = "nihongo.vocab.remembered.v1";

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

export interface AppContextValue {
  settings: AppSettings;
  patchSettings: (patch: Partial<AppSettings>) => void;
  dojo: DojoProgress;
  sentencesDone: Set<string>;
  toggleSentenceDone: (id: string) => void;
  markSentenceDone: (id: string) => void;
  vocabRemembered: Set<string>;
  toggleVocabRemembered: (id: string) => void;
  rehydrateFromServer: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [dojo, setDojo] = useState<DojoProgress>(loadDojoProgress);
  const [sentencesDone, setSentencesDone] = useState<Set<string>>(() => loadLocalStringSet(SENTENCES_DONE_KEY));
  const [vocabRemembered, setVocabRemembered] = useState<Set<string>>(() => loadLocalStringSet(VOCAB_REMEMBERED_KEY));
  const hydratedRef = useRef(false);

  const patchSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persistSettingsLocally(next);
      api.saveUserState("app-settings", next).catch(() => {});
      return next;
    });
  }, []);

  const persistSentences = useCallback((next: Set<string>) => {
    const list = [...next];
    try {
      localStorage.setItem(SENTENCES_DONE_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
    api.saveUserState("sentences-done", list).catch(() => {});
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
    const list = [...next];
    try {
      localStorage.setItem(VOCAB_REMEMBERED_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
    api.saveUserState("vocab-remembered", list).catch(() => {});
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

  const rehydrateFromServer = useCallback(async () => {
    try {
      const state = await api.getUserState();

      // 1) Merge Dojo progress monotonically (higher XP / tier / union of milestones wins)
      const localDojo = loadDojoProgress();
      const mergedDojo = mergeDojoProgress(localDojo, state["dojo-progress"] as Partial<DojoProgress> | null);
      const localChanged = JSON.stringify(mergedDojo) !== JSON.stringify(localDojo);
      const remoteNeedsPush = !state["dojo-progress"] || JSON.stringify(mergedDojo) !== JSON.stringify(state["dojo-progress"]);
      saveDojoProgress(mergedDojo, remoteNeedsPush);
      if (localChanged) setDojo(mergedDojo);

      // 2) Merge completed sentence IDs (union)
      const remoteDone = Array.isArray(state["sentences-done"])
        ? state["sentences-done"].filter((x): x is string => typeof x === "string")
        : [];
      const localDone = loadLocalStringSet(SENTENCES_DONE_KEY);
      const unionDone = new Set<string>([...localDone, ...remoteDone]);
      if (unionDone.size !== localDone.size) {
        try {
          localStorage.setItem(SENTENCES_DONE_KEY, JSON.stringify([...unionDone]));
        } catch {
          // ignore
        }
        setSentencesDone(unionDone);
      }
      if (unionDone.size > remoteDone.length) {
        api.saveUserState("sentences-done", [...unionDone]).catch(() => {});
      }

      // 2b) Merge remembered vocabulary IDs (union)
      const remoteVocab = Array.isArray(state["vocab-remembered"])
        ? state["vocab-remembered"].filter((x): x is string => typeof x === "string")
        : [];
      const localVocab = loadLocalStringSet(VOCAB_REMEMBERED_KEY);
      const unionVocab = new Set<string>([...localVocab, ...remoteVocab]);
      if (unionVocab.size !== localVocab.size) {
        try {
          localStorage.setItem(VOCAB_REMEMBERED_KEY, JSON.stringify([...unionVocab]));
        } catch {
          // ignore
        }
        setVocabRemembered(unionVocab);
      }
      if (unionVocab.size > remoteVocab.length) {
        api.saveUserState("vocab-remembered", [...unionVocab]).catch(() => {});
      }

      // 3) Hydrate settings from SQL Server if present
      const remoteSettings = state["app-settings"] as Partial<AppSettings> | null | undefined;
      if (remoteSettings && typeof remoteSettings === "object") {
        setSettings((prev) => {
          const merged: AppSettings = { ...prev, ...remoteSettings };
          persistSettingsLocally(merged);
          return merged;
        });
      }
    } catch {
      // keep local cache silently if server is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    rehydrateFromServer();
  }, [rehydrateFromServer]);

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
        settings,
        patchSettings,
        dojo,
        sentencesDone,
        toggleSentenceDone,
        markSentenceDone,
        vocabRemembered,
        toggleVocabRemembered,
        rehydrateFromServer,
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
