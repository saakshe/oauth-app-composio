/*
 * Always-on check of Composio's managed-auth directory, done by code (no model).
 * The docs site serves a markdown copy of the page with two tables:
 *   "## Composio-managed OAuth available (N)"  and  "## Bring your own OAuth app (N)"
 * each row being  | [Name](/toolkits/slug.md) | `SLUG` |
 */

const DIRECTORY_MD = "https://docs.composio.dev/toolkits/managed-auth.md";
export const DIRECTORY_URL = "https://docs.composio.dev/toolkits/managed-auth";

export interface ComposioResult {
  status: "managed" | "byo" | "not-listed" | "unavailable";
  /** The toolkit that matched the app, if any. */
  toolkit?: { name: string; url: string };
  /** Other toolkits from the same vendor (e.g. Zoho Books, Zoho Mail) and whether each is managed. */
  related: { name: string; managed: boolean }[];
}

interface Row {
  name: string;
  slug: string;
  managed: boolean;
}

let cache: { rows: Row[]; at: number } | null = null;

async function directory(): Promise<Row[]> {
  if (cache && Date.now() - cache.at < 6 * 3_600_000) return cache.rows;
  const res = await fetch(DIRECTORY_MD, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "oauth-guides-checker/0.1" } });
  if (!res.ok) throw new Error(`Composio directory: HTTP ${res.status}`);
  const md = await res.text();
  const rows: Row[] = [];
  let managed: boolean | null = null;
  for (const line of md.split("\n")) {
    if (line.startsWith("## ")) {
      managed = /composio-managed/i.test(line) ? true : /bring your own/i.test(line) ? false : null;
      continue;
    }
    const m = line.match(/^\|\s*\[([^\]]+)\]\(\/toolkits\/([a-z0-9_-]+)\.md\)/i);
    if (m && managed !== null) rows.push({ name: m[1], slug: m[2], managed });
  }
  if (rows.length === 0) throw new Error("Composio directory format changed");
  cache = { rows, at: Date.now() };
  return rows;
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Look up an app by its name (and the user's search text) in Composio's directory. */
export async function checkComposio(name: string, input: string): Promise<ComposioResult> {
  let rows: Row[];
  try {
    rows = await directory();
  } catch {
    return { status: "unavailable", related: [] };
  }
  const wanted = new Set([key(name), key(input.replace(/\.(com|io|us|ai|app|co|org|net|dev)$/i, ""))]);
  const hit = rows.find((r) => wanted.has(key(r.name)) || wanted.has(key(r.slug)));
  const vendor = key(name.split(/\s+/)[0]);
  const related = rows
    .filter((r) => r !== hit && vendor.length > 2 && key(r.name).startsWith(vendor))
    .slice(0, 12)
    .map((r) => ({ name: r.name, managed: r.managed }));
  if (!hit) return { status: "not-listed", related };
  return {
    status: hit.managed ? "managed" : "byo",
    toolkit: { name: hit.name, url: `https://docs.composio.dev/toolkits/${hit.slug}` },
    related,
  };
}
