import { safeFetch } from "./verify";

/*
 * Find an app's logo from its own website, with no model involved: read the icons
 * the home page declares (apple-touch-icon, SVG or PNG icons, favicon), then keep the
 * first candidate that really loads as an image. Used for live research and by
 * scripts/logos.mts for the library.
 */

const MAX_BYTES = 400_000;

export interface Logo {
  url: string;
  contentType: string;
  bytes: ArrayBuffer;
}

export async function findLogo(website: string): Promise<Logo | null> {
  let home: URL;
  try {
    home = new URL(website);
  } catch {
    return null;
  }
  const candidates: { url: string; score: number }[] = [];
  const res = await safeFetch(home.href);
  const base = res.response?.url || home.href;
  // Given an image URL directly (the library script allows that): use it as is.
  if (res.ok && res.response && /^image\//i.test(res.response.headers.get("content-type") ?? "")) {
    return loadImage(home.href);
  }
  if (res.ok && res.response && /text\/html/i.test(res.response.headers.get("content-type") ?? "")) {
    const html = (await res.response.text()).slice(0, 400_000);
    for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
      const rel = attr(tag, "rel")?.toLowerCase() ?? "";
      const href = attr(tag, "href");
      // mask-icon is a one-colour silhouette; skip it.
      if (!href || !/\bicon\b|apple-touch-icon/.test(rel) || rel.includes("mask-icon")) continue;
      let url: string;
      try {
        url = new URL(href.replace(/&amp;/g, "&"), base).href;
      } catch {
        continue;
      }
      if (!url.startsWith("https://")) continue;
      const size = Math.max(0, ...(attr(tag, "sizes") ?? "").split(/\s+/).map((s) => parseInt(s, 10) || 0));
      const type = attr(tag, "type") ?? "";
      // Prefer big, square, full-colour icons: apple-touch-icon (180px), large PNGs, SVG.
      const score =
        (rel.includes("apple-touch-icon") ? 300 : 0) +
        (/svg/.test(type) || /\.svg(\?|$)/i.test(url) ? 250 : 0) +
        Math.min(size, 256) -
        (/\.ico(\?|$)/i.test(url) ? 100 : 0);
      candidates.push({ url, score });
    }
  }
  const origin = new URL(base).origin;
  candidates.push({ url: `${origin}/apple-touch-icon.png`, score: 50 }, { url: `${origin}/favicon.ico`, score: 0 });

  const tried = new Set<string>();
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (tried.has(c.url)) continue;
    tried.add(c.url);
    const logo = await loadImage(c.url);
    if (logo) return logo;
    if (tried.size >= 6) break;
  }
  // Some sites (LinkedIn, for one) refuse automated requests. DuckDuckGo's public icon
  // service has their favicon; it only learns the app's domain.
  return loadImage(`https://icons.duckduckgo.com/ip3/${new URL(base).hostname.replace(/^www\./, "")}.ico`);
}

async function loadImage(url: string): Promise<Logo | null> {
  const res = await safeFetch(url);
  if (!res.ok || !res.response) return null;
  const contentType = (res.response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) return null;
  const bytes = await res.response.arrayBuffer();
  if (bytes.byteLength < 100 || bytes.byteLength > MAX_BYTES) return null;
  return { url: res.response.url || url, contentType, bytes };
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
}
