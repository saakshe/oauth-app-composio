import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { hostOf } from "./llm";

/*
 * Step 3: checks our own code runs, with no model involved. A claim can only be
 * marked "tested" if one of these passed. URLs come from model output, so every
 * request is limited to public https hosts with a short timeout.
 */

export interface Check {
  url: string;
  kind: "discovery" | "page";
  ok: boolean;
  status?: number;
  detail: string;
  /** Where the URL ended up after redirects, when that's a different page. */
  finalUrl?: string;
}

const TIMEOUT_MS = 6000;
const MAX_PAGE_CHECKS = 6;

/** Find URLs in the research notes worth checking: consoles, authorize and token endpoints. */
export function pickUrls(notes: string, allowedHosts: string[]): string[] {
  const urls = [...new Set((notes.match(/https:\/\/[^\s\])"'<>`*]+/g) ?? []).map((u) => u.replace(/[.,;:]+$/, "")))];
  const allowed = (u: string) => {
    const h = hostOf(u);
    return !!h && allowedHosts.some((a) => h === a || h.endsWith(`.${a}`));
  };
  const interesting = /(oauth|authori[sz]e|token|console|developer|apps|marketplace|partner)/i;
  return urls
    .filter(allowed)
    .sort((a, b) => Number(interesting.test(b)) - Number(interesting.test(a)))
    .slice(0, MAX_PAGE_CHECKS);
}

export async function runChecks(urls: string[], hosts: string[]): Promise<Check[]> {
  const discovery = [...new Set(hosts)].flatMap((h) => [
    `https://${h}/.well-known/openid-configuration`,
    `https://${h}/.well-known/oauth-authorization-server`,
  ]);
  const results = await Promise.all([
    ...discovery.map((u) => checkDiscovery(u)),
    ...urls.map((u) => checkPage(u)),
  ]);
  // Missing discovery documents are normal; only keep the ones that exist.
  return results.filter((c) => c.kind === "page" || c.ok);
}

async function checkDiscovery(url: string): Promise<Check> {
  const res = await safeFetch(url);
  if (!res.ok || !res.response) return { url, kind: "discovery", ok: false, status: res.status, detail: res.detail };
  try {
    const doc = (await res.response.json()) as Record<string, unknown>;
    if (typeof doc.authorization_endpoint !== "string") {
      return { url, kind: "discovery", ok: false, status: res.status, detail: "No authorization_endpoint" };
    }
    const scopes = Array.isArray(doc.scopes_supported) ? `, ${doc.scopes_supported.length} scopes listed` : "";
    return {
      url,
      kind: "discovery",
      ok: true,
      status: res.status,
      detail: `Discovery document found. authorize: ${doc.authorization_endpoint}; token: ${String(doc.token_endpoint ?? "not listed")}${scopes}`,
    };
  } catch {
    return { url, kind: "discovery", ok: false, status: res.status, detail: "Not JSON" };
  }
}

/** Which of these URLs actually load (used to vet URLs Gemini suggests from memory). */
export async function checkPages(urls: string[]): Promise<Check[]> {
  return Promise.all(urls.map((u) => checkPage(u)));
}

async function checkPage(url: string): Promise<Check> {
  const res = await safeFetch(url);
  // Token endpoints only take POST: a GET gets 404/405. An empty POST answering 400/401
  // ("missing parameters", "no client") shows the endpoint exists.
  if ((res.status === 404 || res.status === 405) && /\/(oauth2?\/)?(token|access_token)\/?$/i.test(new URL(url).pathname)) {
    const post = await safeFetch(url, "POST");
    if (post.status === 400 || post.status === 401) {
      return { url, kind: "page", ok: true, status: post.status, detail: `Token endpoint responds to POST (HTTP ${post.status})` };
    }
  }
  // 401/403/405 still prove the endpoint exists (it wants a login or other method).
  const exists = res.status !== undefined && (res.status < 400 || [400, 401, 403, 405].includes(res.status));
  if (!exists) return { url, kind: "page", ok: false, status: res.status, detail: res.detail };
  const soft = res.response ? await softNotFound(url, res.response) : null;
  if (soft) return { url, kind: "page", ok: false, status: res.status, detail: soft };
  const landed = res.response?.url;
  const finalUrl = landed && normUrl(landed) !== normUrl(url) ? landed : undefined;
  return { url, kind: "page", ok: true, status: res.status, detail: `Responds (HTTP ${res.status})`, ...(finalUrl ? { finalUrl } : {}) };
}

/**
 * Some sites answer 200 for pages that don't exist: a "Page not found" page, or a
 * redirect from a deep link to the home page. Returns why, or null if the page looks real.
 */
async function softNotFound(url: string, response: Response): Promise<string | null> {
  const asked = new URL(url);
  const landed = new URL(response.url || url);
  if (asked.pathname.replace(/\/+$/, "") !== "" && landed.pathname.replace(/\/+$/, "") === "") {
    return `Redirects to the home page (${landed.host})`;
  }
  if (!/text\/html/i.test(response.headers.get("content-type") ?? "")) return null;
  const head = await readStart(response, 300_000, "</title>");
  const title = head.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim() ?? "";
  if (/(^|\b)(404|not found|page (doesn.?t|does not) exist|no longer exists)/i.test(title)) {
    return `Page not found (title: "${title.slice(0, 80)}")`;
  }
  return null;
}

/** Read a response body until `marker` appears or `max` bytes, then stop. */
async function readStart(response: Response, max: number, marker: string): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (text.length < max) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.toLowerCase().includes(marker)) break;
    }
  } catch {
    // Timed out or cut off mid-body: judge on what we have.
  } finally {
    reader.cancel().catch(() => {});
  }
  return text;
}

/** Check many links at once (deduplicated), a few at a time. Keyed by normalized URL. */
export async function checkLinks(urls: string[], concurrency = 8): Promise<Map<string, Check>> {
  const todo = [...new Map(urls.map((u) => [normUrl(u), u])).entries()];
  const out = new Map<string, Check>();
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, todo.length) }, async () => {
      while (i < todo.length) {
        const [key, url] = todo[i++];
        out.set(key, await checkPage(url));
      }
    }),
  );
  return out;
}

/** Same page, ignoring scheme, www., trailing slash, query and fragment. */
export function normUrl(u: string): string {
  try {
    const x = new URL(u);
    return (x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/+$/, "").toLowerCase();
  } catch {
    return u.trim().toLowerCase();
  }
}

export async function safeFetch(url: string, method: "GET" | "POST" = "GET"): Promise<{ ok: boolean; status?: number; detail: string; response?: Response }> {
  try {
    await assertPublicHttps(url);
    const response = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "oauth-guides-checker/0.1" },
    });
    // A redirect could land somewhere private; check where we ended up.
    await assertPublicHttps(response.url || url);
    return { ok: response.ok, status: response.status, detail: `HTTP ${response.status}`, response };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : "Request failed" };
  }
}

async function assertPublicHttps(url: string): Promise<void> {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new Error("Only https URLs are checked");
  const host = u.hostname;
  if (isIP(host) || host === "localhost" || /\.(local|internal|localhost)$/.test(host)) {
    throw new Error("Private host");
  }
  const addrs = await lookup(host, { all: true });
  if (addrs.some((a) => isPrivate(a.address))) throw new Error("Resolves to a private address");
}

function isPrivate(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  );
}

/** "developers.zoom.us" → "zoom.us"; "developer.example.co.uk" → "example.co.uk" (roughly). */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  const twoPartTld = parts.length > 2 && parts[parts.length - 1].length === 2 && parts[parts.length - 2].length <= 3;
  return parts.slice(twoPartTld ? -3 : -2).join(".");
}

const TOPIC = /(oauth|authori[sz]|\bauth\b|scope|permission|review|publish|distribut|marketplace|listing|verif|register|credential|create-?an?-?app|app-?(creation|setup|settings))/gi;
const SKIP = /\.(css|js|png|jpe?g|gif|svg|ico|webp|woff2?|pdf|zip|xml|json|md)$|\/(blog|changelog|community|pricing|careers|legal|login|signin|signup)\b/i;

/**
 * Follow links from docs pages that loaded, to find current pages about OAuth apps,
 * scopes and review. Model memory of doc URLs goes stale (Zoom moved its docs to a
 * new site); links on live pages don't. Only links on the provider's own sites.
 */
export async function discoverLinks(pages: string[], sites: string[], max = 8): Promise<string[]> {
  const allowed = new Set(sites.map(siteOf));
  const seen = new Set(pages.map(normUrl));
  const scored = new Map<string, { url: string; score: number }>();
  await Promise.all(
    pages.slice(0, 4).map(async (page) => {
      const res = await safeFetch(page);
      if (!res.ok || !res.response || !/text\/html/i.test(res.response.headers.get("content-type") ?? "")) return;
      const base = res.response.url || page;
      const html = await readStart(res.response, 1_500_000, "</html>");
      for (const m of html.matchAll(/href\s*=\s*["']([^"'#\s]+)/gi)) {
        let url: URL;
        try {
          url = new URL(m[1].replace(/&amp;/g, "&"), base);
        } catch {
          continue;
        }
        if (url.protocol !== "https:" || !allowed.has(siteOf(url.hostname)) || SKIP.test(url.pathname)) continue;
        url.search = "";
        url.hash = "";
        const key = normUrl(url.href);
        if (seen.has(key)) continue;
        const hits = url.pathname.match(TOPIC)?.length ?? 0;
        if (hits === 0) continue;
        // Prefer OAuth and review pages, and shorter (overview) paths.
        const score = hits * 10 + (/(oauth|scope|review)/i.test(url.pathname) ? 10 : 0) - url.pathname.split("/").length;
        const prev = scored.get(key);
        if (!prev || prev.score < score) scored.set(key, { url: url.href, score });
      }
    }),
  );
  return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, max).map((s) => s.url);
}
