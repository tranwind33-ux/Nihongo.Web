interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

export const AUTH_TOKEN_STORAGE_KEY = "nihongo.auth.token";
export const GUEST_ID_STORAGE_KEY = "nihongo.guest.id";

const MAX_CACHE_ENTRIES = 260;
const responseCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();
let cacheEpoch = 0;

export function getOrCreateGuestId(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    let id = localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (id && /^[a-zA-Z0-9_-]{8,48}$/.test(id)) return id;
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      id = crypto.randomUUID().replace(/-/g, "");
    } else {
      id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
    }
    localStorage.setItem(GUEST_ID_STORAGE_KEY, id);
    return id;
  } catch {
    return null;
  }
}

export function getAuthToken(): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (typeof localStorage === "undefined") return;
    if (token) localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildHeaders(extra?: HeadersInit, hasJsonBody = false): Headers {
  const headers = new Headers(extra);
  if (hasJsonBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  } else if (!token && !headers.has("X-Guest-Id")) {
    const guestId = getOrCreateGuestId();
    if (guestId) headers.set("X-Guest-Id", guestId);
  }
  return headers;
}

async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; detail?: string; title?: string };
    if (data?.error) return data.error;
    if (data?.detail) return data.detail;
    if (data?.title) return data.title;
  } catch {
    // ignore non-JSON body
  }
  return `HTTP ${res.status}`;
}

function putCache(url: string, data: unknown, ttlMs: number) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(url, { data, expiresAt: Date.now() + ttlMs });
}

export function invalidateCache(...prefixes: string[]) {
  if (prefixes.length === 0) {
    cacheEpoch++;
    responseCache.clear();
    inflightRequests.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      responseCache.delete(key);
    }
  }
  for (const key of inflightRequests.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      inflightRequests.delete(key);
    }
  }
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildHeaders(init?.headers, typeof init?.body === "string"),
  });
  if (!res.ok) throw new Error(await extractErrorMessage(res));
  return (await res.json()) as T;
}

/**
 * Cached GET with in-flight request deduplication.
 * When an AbortSignal is provided on an uncached request, the fetch respects cancellation.
 */
export async function getCachedJson<T>(url: string, ttlMs = 120_000, signal?: AbortSignal): Promise<T> {
  const now = Date.now();
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  if (!signal) {
    const existing = inflightRequests.get(url);
    if (existing) return existing as Promise<T>;
  }

  const reqEpoch = cacheEpoch;
  const req = getJson<T>(url, signal ? { signal } : undefined)
    .then((data) => {
      if (reqEpoch === cacheEpoch) {
        putCache(url, data, ttlMs);
      }
      return data;
    })
    .finally(() => {
      if (!signal && inflightRequests.get(url) === req) {
        inflightRequests.delete(url);
      }
    });

  if (!signal) inflightRequests.set(url, req);
  return req;
}

export async function postJson<T>(url: string, body?: unknown): Promise<T> {
  return getJson<T>(url, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function postVoid(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: buildHeaders(undefined, body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(await extractErrorMessage(res));
}

export async function putVoid(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "PUT",
    headers: buildHeaders(undefined, body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(await extractErrorMessage(res));
}

export async function deleteVoid(url: string): Promise<void> {
  const res = await fetch(url, {
    method: "DELETE",
    headers: buildHeaders(),
  });
  if (!res.ok) throw new Error(await extractErrorMessage(res));
}
