interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 260;
const responseCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();

function putCache(url: string, data: unknown, ttlMs: number) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(url, { data, expiresAt: Date.now() + ttlMs });
}

export function invalidateCache(...prefixes: string[]) {
  if (prefixes.length === 0) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      responseCache.delete(key);
    }
  }
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

  const req = getJson<T>(url, signal ? { signal } : undefined)
    .then((data) => {
      putCache(url, data, ttlMs);
      return data;
    })
    .finally(() => {
      if (!signal) inflightRequests.delete(url);
    });

  if (!signal) inflightRequests.set(url, req);
  return req;
}

export async function postJson<T>(url: string, body?: unknown): Promise<T> {
  return getJson<T>(url, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function postVoid(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function putVoid(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "PUT",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function deleteVoid(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
