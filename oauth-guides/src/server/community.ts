import { safeFetch } from "./verify";

/*
 * When a provider doesn't publish how long app review takes, look for what developers
 * report. Sources that work without an API key from a server: Hacker News (Algolia
 * search), Stack Overflow (Stack Exchange API) and the provider's own developer forum
 * when it runs on Discourse. Reddit blocks automated requests (HTTP 403), so it's not used.
 *
 * Code finds and filters the posts; a model call later only extracts durations from
 * these snippets, and every reported figure keeps the link to the post it came from.
 */

export interface Snippet {
  url: string;
  title: string;
  text: string;
  source: "Hacker News" | "Stack Overflow" | "Developer forum";
  /** When it was posted, YYYY-MM-DD, if the source says. */
  date?: string;
}

const day = (d: string | number | undefined) => {
  if (d === undefined) return undefined;
  const t = typeof d === "number" ? new Date(d * 1000) : new Date(d);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString().slice(0, 10);
};

// "review" alone matches product reviews; require app-review wording.
const REVIEW = /(app review|review process|security review|review team|approv|verification|verified app|marketplace|app directory|listing|submitted (?:our|my|the) app|submission)/i;
const DURATION = /\b(\d+\s*(?:-|–|to)?\s*\d*\s*(?:business\s+)?(?:hours?|days?|weeks?|months?)|a (?:day|week|month|few (?:days|weeks)))\b/i;

const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/\s+/g, " ")
    .trim();

async function getJson(url: string): Promise<unknown> {
  const res = await safeFetch(url);
  if (!res.ok || !res.response) return null;
  try {
    return await res.response.json();
  } catch {
    return null;
  }
}

async function hackerNews(name: string): Promise<Snippet[]> {
  const q = encodeURIComponent(`${name} app review`);
  const data = (await getJson(`https://hn.algolia.com/api/v1/search?query=${q}&tags=(story,comment)&hitsPerPage=20`)) as {
    hits?: { objectID: string; title?: string; story_title?: string; comment_text?: string; story_text?: string; created_at?: string }[];
  } | null;
  return (data?.hits ?? []).map((h) => ({
    url: `https://news.ycombinator.com/item?id=${h.objectID}`,
    title: h.title ?? h.story_title ?? "Hacker News",
    text: clean(h.comment_text ?? h.story_text ?? h.title ?? ""),
    source: "Hacker News" as const,
    date: day(h.created_at),
  }));
}

async function stackOverflow(name: string): Promise<Snippet[]> {
  const q = encodeURIComponent(`${name} app review approval`);
  const data = (await getJson(
    `https://api.stackexchange.com/2.3/search/excerpts?order=desc&sort=relevance&q=${q}&site=stackoverflow&pagesize=20`,
  )) as {
    items?: { question_id: number; answer_id?: number; item_type: string; title: string; body?: string; excerpt?: string; creation_date?: number }[];
  } | null;
  return (data?.items ?? []).map((i) => ({
    url: i.item_type === "answer" && i.answer_id ? `https://stackoverflow.com/a/${i.answer_id}` : `https://stackoverflow.com/q/${i.question_id}`,
    title: clean(i.title),
    text: clean(i.body ?? i.excerpt ?? ""),
    source: "Stack Overflow" as const,
    date: day(i.creation_date),
  }));
}

/** Discourse forums (Zoom, Atlassian, many others) answer /search.json without a key. */
async function discourse(forumUrl: string): Promise<Snippet[]> {
  let origin: string;
  try {
    origin = new URL(forumUrl).origin;
  } catch {
    return [];
  }
  const results: Snippet[] = [];
  for (const term of ["app review time", "approval how long"]) {
    const data = (await getJson(`${origin}/search.json?q=${encodeURIComponent(term)}`)) as {
      posts?: { topic_id: number; blurb: string; created_at?: string }[];
      topics?: { id: number; slug: string; title: string }[];
    } | null;
    const topics = new Map((data?.topics ?? []).map((t) => [t.id, t]));
    for (const p of data?.posts ?? []) {
      const t = topics.get(p.topic_id);
      results.push({
        url: `${origin}/t/${t?.slug ?? "topic"}/${p.topic_id}`,
        title: t?.title ?? "Forum post",
        text: clean(p.blurb),
        source: "Developer forum",
        date: day(p.created_at),
      });
    }
  }
  return results;
}

/** Posts that mention both a review/approval and a duration, most useful first. */
export async function findReports(name: string, forumUrl?: string): Promise<{ snippets: Snippet[]; searched: string[] }> {
  const searched = ["Hacker News", "Stack Overflow", ...(forumUrl ? [new URL(forumUrl).hostname] : [])];
  const all = (
    await Promise.all([hackerNews(name), stackOverflow(name), forumUrl ? discourse(forumUrl) : Promise.resolve([])])
  ).flat();
  const firstWord = name.split(/\s+/)[0].toLowerCase();
  const seen = new Set<string>();
  const snippets = all
    .filter((s) => {
      if (seen.has(s.url)) return false;
      seen.add(s.url);
      const blob = `${s.title} ${s.text}`;
      // Forum posts are already about this provider; elsewhere the name must appear.
      const aboutApp = s.source === "Developer forum" || blob.toLowerCase().includes(firstWord);
      return aboutApp && REVIEW.test(blob) && DURATION.test(blob);
    })
    .slice(0, 12)
    .map((s) => ({ ...s, text: s.text.slice(0, 1200) }));
  return { snippets, searched };
}
