// Polite MediaWiki API client: throttle, maxlag, exponential backoff (PRD §4.1).
import { API_URL, PAGE_BASE, REQ_PER_SEC, requireUserAgent } from "./config.ts";
import type { ApiSection, RawPage } from "./types.ts";

const UA = requireUserAgent();
const MIN_INTERVAL_MS = Math.ceil(1000 / Math.max(REQ_PER_SEC, 0.1));
let lastRequestAt = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function throttle(): Promise<void> {
  const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

/** GET the API with retry/backoff on maxlag, 429 and 503. */
async function apiGet(params: Record<string, string>): Promise<any> {
  const url = new URL(API_URL);
  for (const [k, v] of Object.entries({
    format: "json",
    formatversion: "2",
    maxlag: "5",
    ...params,
  })) {
    url.searchParams.set(k, v);
  }

  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await throttle();
    let res: Response;
    try {
      res = await fetch(url, { headers: { "User-Agent": UA } });
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      await sleep(2 ** attempt * 1000);
      continue;
    }

    if (res.status === 429 || res.status === 503) {
      const retryAfter = Number(res.headers.get("retry-after")) || 2 ** attempt;
      console.warn(`  ${res.status} from API, backing off ${retryAfter}s`);
      await sleep(retryAfter * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`API ${res.status} for ${url.searchParams.get("page")}`);

    const json: any = await res.json();
    if (json.error?.code === "maxlag") {
      const retryAfter = Number(res.headers.get("retry-after")) || 2 ** attempt;
      console.warn(`  maxlag, backing off ${retryAfter}s`);
      await sleep(retryAfter * 1000);
      continue;
    }
    if (json.error) throw new Error(`API error: ${json.error.code} — ${json.error.info}`);
    return json;
  }
  throw new Error("API: exhausted retries");
}

/**
 * Fetch and parse a single page. Resolves redirects to canonical title.
 * Returns null if the page does not exist.
 */
export async function fetchPage(title: string, depth: number): Promise<RawPage | null> {
  let json: any;
  try {
    json = await apiGet({
      action: "parse",
      page: title,
      redirects: "1",
      prop: "text|sections|displaytitle|images|categories|links|revid",
    });
  } catch (err: any) {
    if (String(err.message).includes("missingtitle") || String(err.message).includes("404")) {
      return null;
    }
    throw err;
  }

  const p = json.parse;
  if (!p) return null;

  const sections: ApiSection[] = (p.sections ?? []).map((s: any) => ({
    level: Number(s.level) || 2,
    line: s.line ?? "",
    anchor: s.anchor ?? "",
  }));

  const links: string[] = (p.links ?? [])
    .filter((l: any) => l.ns === 0 && l.exists !== false)
    .map((l: any) => l.title as string);

  const categories: string[] = (p.categories ?? []).map((c: any) =>
    typeof c === "string" ? c : c.category ?? "",
  );

  return {
    title: p.title,
    pageid: p.pageid,
    revid: p.revid ?? 0,
    displaytitle: stripTags(p.displaytitle ?? p.title),
    html: typeof p.text === "string" ? p.text : (p.text?.["*"] ?? ""),
    sections,
    images: p.images ?? [],
    categories,
    links,
    depth,
    sourceUrl: PAGE_BASE + encodeURIComponent(p.title.replace(/ /g, "_")),
    fetchedAt: new Date().toISOString(),
  };
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, "").trim();
}
