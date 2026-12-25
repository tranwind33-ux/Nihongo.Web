import { getAuthToken, getJson, getOrCreateGuestId, invalidateCache, postJson, putVoid } from "./http";

export interface UserStatePayload {
  "dojo-progress"?: Record<string, unknown> | null;
  "sentences-done"?: string[] | null;
  "vocab-remembered"?: string[] | null;
  "app-settings"?: Record<string, unknown> | null;
}

export const userStateApi = {
  getUserState: () => getJson<UserStatePayload>("/api/user/state"),
  saveUserState: (key: "dojo-progress" | "sentences-done" | "vocab-remembered" | "app-settings", payload: unknown) =>
    putVoid(`/api/user/state/${encodeURIComponent(key)}`, payload),
  sendStudyHeartbeat: (seconds: number, page: string, keepalive = false, tokenOverride?: string | null) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = tokenOverride !== undefined ? tokenOverride : getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else {
      const guestId = getOrCreateGuestId();
      if (guestId) headers["X-Guest-Id"] = guestId;
    }
    return fetch("/api/user/study-heartbeat", {
      method: "POST",
      headers,
      body: JSON.stringify({ seconds, page }),
      keepalive,
    }).catch(() => {});
  },
  exportBackup: () => getJson<Record<string, unknown>>("/api/user/backup"),
  importBackup: async (payload: unknown) => {
    const res = await postJson<{ restored: number }>("/api/user/backup", payload);
    invalidateCache();
    return res;
  },
};
