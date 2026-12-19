/*
 * Web search through Exa (https://exa.ai), run by our code, not by the model. Gemini's
 * free tier has no Search grounding, so without this the agent can only read doc URLs
 * it remembers. Optional: with no EXA_API_KEY, research works as before.
 */

export const exaEnabled = () => !!process.env.EXA_API_KEY;

export interface SearchHit {
  url: string;
  title: string;
  /** The most relevant passage of the page (only when asked for). */
  excerpt?: string;
  publishedDate?: string;
}

export interface SearchResult {
  query: string;
  hits: SearchHit[];
  cost: number;
  error?: string;
}

export async function exaSearch(
  query: string,
  opts: { includeDomains?: string[]; numResults?: number; excerpts?: boolean } = {},
): Promise<SearchResult> {
  try {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "x-api-key": process.env.EXA_API_KEY ?? "", "content-type": "application/json" },
      body: JSON.stringify({
        query,
        type: "auto",
        numResults: opts.numResults ?? 5,
        ...(opts.includeDomains?.length ? { includeDomains: opts.includeDomains } : {}),
        ...(opts.excerpts ? { contents: { highlights: { maxCharacters: 700 } } } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { query, hits: [], cost: 0, error: `Exa returned HTTP ${res.status}` };
    type Raw = { url: string; title?: string; highlights?: string[]; publishedDate?: string };
    const data = (await res.json()) as { results?: Partial<Raw>[]; costDollars?: { total?: number } };
    const hits = (data.results ?? [])
      .filter((r): r is Raw => typeof r.url === "string")
      // Exa sometimes returns http:// for https sites; our page checks only fetch https.
      .map((r) => ({
        url: r.url.replace(/^http:\/\//i, "https://"),
        title: (r.title ?? "").trim(),
        excerpt: r.highlights?.join(" … ").replace(/\s+/g, " ").trim() || undefined,
        publishedDate: r.publishedDate?.slice(0, 10),
      }))
      .filter((r) => r.url.startsWith("https://"));
    return { query, hits, cost: data.costDollars?.total ?? 0 };
  } catch (err) {
    return { query, hits: [], cost: 0, error: err instanceof Error ? err.message : "Search failed" };
  }
}

/** The searches for one app: official pages about creating the app, scopes, and review. */
export function oauthQueries(name: string): string[] {
  return [
    `${name} create OAuth app developer console`,
    `${name} OAuth scopes reference`,
    `${name} app review marketplace publishing requirements`,
  ];
}

export interface PageRead {
  url: string;
  ok: boolean;
  title?: string;
  text?: string;
  /** Links found on the page, so the agent can click through to the next one. */
  links?: string[];
  error?: string;
  cost: number;
}

/**
 * Read one page through Exa: its cleaned text (cached copies older than a week are
 * fetched again) and the links on it. Works on JavaScript-heavy docs sites too.
 */
export async function exaRead(url: string, maxCharacters = 14_000): Promise<PageRead> {
  try {
    const res = await fetch("https://api.exa.ai/contents", {
      method: "POST",
      headers: { "x-api-key": process.env.EXA_API_KEY ?? "", "content-type": "application/json" },
      body: JSON.stringify({ urls: [url], text: { maxCharacters }, maxAgeHours: 168, extras: { links: 60 } }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return { url, ok: false, error: `Exa returned HTTP ${res.status}`, cost: 0 };
    const data = (await res.json()) as {
      results?: { url?: string; title?: string; text?: string; extras?: { links?: string[] } }[];
      statuses?: { status?: string; error?: { tag?: string; httpStatusCode?: number } | null }[];
      costDollars?: { total?: number };
    };
    const r = data.results?.[0];
    const status = data.statuses?.[0];
    const cost = data.costDollars?.total ?? 0;
    if (!r?.text || (status && status.status !== "success")) {
      const why = status?.error?.httpStatusCode ? `HTTP ${status.error.httpStatusCode}` : (status?.error?.tag ?? "no text");
      return { url, ok: false, error: why, cost };
    }
    return {
      url,
      ok: true,
      title: r.title?.trim(),
      text: r.text,
      links: [...new Set((r.extras?.links ?? []).filter((l) => l.startsWith("https://")).map((l) => l.split("#")[0]))],
      cost,
    };
  } catch (err) {
    return { url, ok: false, error: err instanceof Error ? err.message : "Read failed", cost: 0 };
  }
}
