import { NAV_ITEMS, type PageKey } from "./navigation";

const VALID_PAGES = new Set<string>(NAV_ITEMS.map((i) => i.key));

export interface ParsedRoute {
  page: PageKey;
  param?: string;
}

/** Parses `#/kanji/水` or `#/vocabulary` into a typed page key + optional route param. */
export function parseHashRoute(hash: string, fallback: PageKey = "overview"): ParsedRoute {
  const cleaned = (hash || "").replace(/^#\/?/, "").trim();
  if (!cleaned) return { page: fallback };
  const [rawPage, ...rest] = cleaned.split("/");
  const page = VALID_PAGES.has(rawPage) ? (rawPage as PageKey) : fallback;
  const rawParam = rest.join("/");
  if (!rawParam) return { page };
  try {
    return { page, param: decodeURIComponent(rawParam) };
  } catch {
    return { page, param: rawParam };
  }
}

export function buildHashUrl(page: PageKey, param?: string): string {
  return param ? `#/${page}/${encodeURIComponent(param)}` : `#/${page}`;
}
