import { z } from "zod";
import type { AgentEvent } from "@/lib/agent-events";
import type { Evidence, Fact, Guide } from "@/lib/types";
import { generateJson, generateWithWeb, hostOf, runTools, type Tool } from "./llm";
import { SYSTEM, factsPrompt, identifyPrompt, researchAgentPrompt, researchPrompt, verifyPrompt, writePrompt } from "./prompts";
import { findReports } from "./community";
import { checkComposio, DIRECTORY_URL } from "./composio";
import { communityPrompt } from "./prompts";
import { CommunitySchema, FACT_TOPICS, FactsSchema, GuideDraftSchema, IdentitySchema, VerdictsSchema, type GuideDraft, type Identity } from "./schema";
import { findLogo } from "./logo";
import { checkLinks, checkPages, discoverLinks, normUrl, pickUrls, runChecks, siteOf, type Check } from "./verify";
import { exaEnabled, exaRead, exaSearch, oauthQueries, type PageRead } from "./search";

/*
 * A research run as a fixed pipeline of short steps. The whole state of a run is
 * the Run object below: the server keeps nothing between requests. The browser
 * holds the run and sends it back with each step, so each request stays short
 * and no database is needed.
 */

export const IntakeSchema = z.object({
  use: z.enum(["read", "write", "both"]),
  storesData: z.boolean(),
});
export type Intake = z.infer<typeof IntakeSchema>;

const CheckSchema = z.object({
  url: z.string(),
  kind: z.enum(["discovery", "page"]),
  ok: z.boolean(),
  status: z.number().optional(),
  detail: z.string(),
  finalUrl: z.string().optional(),
});

const FactRunSchema = z.object({
  topic: z.enum(FACT_TOPICS),
  text: z.string().max(1500),
  sourceUrl: z.string().optional(),
  date: z.string().optional(),
  /** Terms from the fact that aren't on the cited page (set by code). Such a fact isn't "sourced". */
  missing: z.array(z.string().max(200)).max(20).optional(),
  /** The meaning check: "no" or "partly", with what the page actually says (set by code). */
  verdict: z.enum(["partly", "no"]).optional(),
  unsupported: z.string().max(500).optional(),
});

export const RunSchema = z.object({
  input: z.string().min(1).max(200),
  step: z.enum(["identify", "research", "verify", "community", "write", "done", "error"]),
  intake: IntakeSchema.optional(),
  question: IdentitySchema.shape.question,
  answer: z.string().max(500).optional(),
  identity: IdentitySchema.optional(),
  notes: z.string().max(60_000).optional(),
  sourceHosts: z.array(z.string()).max(200).optional(),
  /** Exact pages the model read in research. Only these can back an "Official docs" label. */
  readUrls: z.array(z.string()).max(100).optional(),
  /** Every fact research found, kept whole into the guide. */
  facts: z.array(FactRunSchema).max(150).optional(),
  /** Forum posts found (research and the review-time search); the guide shows the best 2. */
  forumPosts: z
    .array(z.object({ url: z.string(), title: z.string(), date: z.string().optional(), readByAgent: z.boolean().optional() }))
    .max(20)
    .optional(),
  /** Pages research read, with their titles. */
  sources: z.array(z.object({ url: z.string(), title: z.string().optional() })).max(50).optional(),
  checks: z.array(CheckSchema).max(30).optional(),
  composio: z
    .object({
      status: z.enum(["managed", "byo", "not-listed", "unavailable"]),
      toolkit: z.object({ name: z.string(), url: z.string() }).optional(),
      related: z.array(z.object({ name: z.string(), managed: z.boolean() })).max(20),
    })
    .optional(),
  community: z
    .object({
      label: z.string().optional(),
      sources: z.array(z.object({ url: z.string(), title: z.string() })).max(12),
      searched: z.array(z.string()).max(5),
    })
    .optional(),
  error: z.string().optional(),
});
export type Run = z.infer<typeof RunSchema>;

export { usage } from "./llm";

export function newRun(input: string, intake?: Intake): Run {
  return { input: input.trim(), step: "identify", intake };
}

/** True when the run is paused on a question the user hasn't answered yet. */
export function isWaiting(run: Run): boolean {
  return !!run.question && !run.answer;
}

export interface StepResult {
  run: Run;
  events: AgentEvent[];
  guide?: Guide;
}

/** Do the next step of the run. Each call is a few seconds to a minute. */
export async function advance(run: Run): Promise<StepResult> {
  if (isWaiting(run) || run.step === "done" || run.step === "error") return { run, events: [] };
  try {
    switch (run.step) {
      case "identify":
        return await identify(run);
      case "research":
        return await research(run);
      case "verify":
        return await verify(run);
      case "community":
        return await community(run);
      case "write":
        return await write(run);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong";
    return { run: { ...run, step: "error", error: message }, events: [{ type: "error", message }] };
  }
}

async function identify(run: Run): Promise<StepResult> {
  const events: AgentEvent[] = [{ type: "phase", id: "identify", label: `Finding out what “${run.input}” is and how its API signs in` }];
  const identity = await generateJson(SYSTEM, identifyPrompt(run.input), IdentitySchema);

  events.push({ type: "log", phaseId: "identify", text: `${identity.name}: ${identity.summary}`, url: identity.docsUrl });
  if (identity.authType !== "oauth2") {
    events.push({
      type: "finding",
      phaseId: "identify",
      kind: "warning",
      text: identity.authType === "api-key" ? "No OAuth flow for third-party apps: it uses API keys." : "No public API found.",
    });
  }

  const next: Run = {
    ...run,
    identity,
    notes: `## What the app is\n${identity.summary}`,
    // API-key apps skip the OAuth research and checks: there is nothing to register.
    step: identity.authType === "oauth2" ? "research" : "write",
  };
  if (identity.question && identity.question.options.length > 1) {
    next.question = identity.question;
    events.push({ type: "question", ...identity.question });
  }
  return { run: next, events };
}

/**
 * Search the web (Exa) for the app's official pages on creating an OAuth app, scopes and
 * review, limited to the app's own sites. If that finds little (a niche app, or the
 * website guess was wrong), one open search for its developer docs. Returns pages that load.
 */
export async function searchOfficialPages(id: Identity, events: AgentEvent[]): Promise<string[]> {
  if (!exaEnabled()) return [];
  const domains = unique([hostOf(id.website), hostOf(id.docsUrl)].map((h) => (h ? siteOf(h) : null)));
  // Forums are on the provider's domain but hold user posts, not docs (step 4 reads those).
  const isForum = (u: string) => /(^|\.)(community|devcommunity|devforum|forum|forums|discuss|support-community)\./i.test(hostOf(u) ?? "") || /\/(community|forum|forums|t)\//i.test(new URL(u).pathname);
  const loads = async (urls: string[]) =>
    [...(await checkLinks(unique(urls).filter((u) => !isForum(u)).slice(0, 12))).values()].filter((c) => c.ok).map((c) => c.url);

  const results = await Promise.all(oauthQueries(id.name).map((q) => exaSearch(q, { includeDomains: domains, numResults: 5 })));
  let ok = await loads(results.flatMap((r) => r.hits.slice(0, 4).map((h) => h.url)));
  if (ok.length < 2) {
    // Little found on the sites we guessed (a niche app, or a wrong website guess): one open
    // search for its developer docs, keeping results on its sites or naming it in the host.
    // Words of the name that could appear in a hostname ("Attio CRM" → attio).
    const words = id.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !["crm", "app", "apps", "cloud", "online"].includes(w));
    const open = await exaSearch(`${id.name} developer API OAuth documentation`, { numResults: 8 });
    results.push(open);
    const mine = open.hits
      .map((h) => h.url)
      .filter((u) => {
        const host = hostOf(u) ?? "";
        return domains.includes(siteOf(host)) || words.some((w) => host.includes(w));
      });
    ok = unique([...ok, ...(await loads(mine))]);
  }
  for (const r of results) {
    events.push({
      type: r.error ? "finding" : "log",
      phaseId: "research",
      ...(r.error
        ? { kind: "uncertain" as const, text: `Web search failed for “${r.query}”: ${r.error}` }
        : { text: `Searched the web: “${r.query}” → ${r.hits.length} result(s)` }),
    } as AgentEvent);
  }
  const cost = results.reduce((sum, r) => sum + r.cost, 0);
  events.push({ type: "log", phaseId: "research", text: `Web search found ${ok.length} official page(s) that load (Exa, $${cost.toFixed(3)})` });
  return ok;
}

const isForumHost = (h: string) =>
  /(^|\.)(community|devcommunity|devforum|forum|forums|discuss)\./i.test(h) || /stackoverflow|reddit|news\.ycombinator/i.test(h);
const isForumUrl = (u: string) => isForumHost(hostOf(u) ?? "") || /\/(community|forum|forums)\//i.test(u);

/** A post's date from its text: Discourse pages start "name October 27, 2026, 4:46pm". */
function dateInText(text: string | undefined): string | undefined {
  const m = text?.slice(0, 3000).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\b/);
  if (!m) return undefined;
  const d = new Date(`${m[1]} ${m[2]}, ${m[3]} UTC`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

const REVIEW_PAGE = /review|submission|submit|checklist|guideline|publish|listing|distribut|go[- ]live|launch/i;

/**
 * A fixed step, not left to the model: find and read the app's review guidelines and
 * submission checklist. They hold the official review time and most of what fails review,
 * and the agent didn't always find them on its own. They can live off the docs domain
 * (Canva's are on public.canva.site), so one search is open, keeping hosts that name the app.
 */
async function readReviewPages(id: Identity, events: AgentEvent[]): Promise<{ pages: PageRead[]; cost: number }> {
  const domains = unique([hostOf(id.website), hostOf(id.docsUrl)].map((h) => (h ? siteOf(h) : null)));
  const results = await Promise.all([
    exaSearch(`${id.name} app review guidelines`, { includeDomains: domains, numResults: 5 }),
    exaSearch(`${id.name} app submission checklist requirements before review`, { includeDomains: domains, numResults: 5 }),
    exaSearch(`${id.name} app review guidelines how long review takes`, { numResults: 8 }),
  ]);
  let cost = results.reduce((n, r) => n + r.cost, 0);
  // Rank: review guidelines and submission checklists first; design or brand guidelines
  // (about how an app looks, not how it's reviewed) last.
  const score = (h: { url: string; title: string }) => {
    const t = `${h.url} ${h.title}`.toLowerCase();
    return (
      (/review[- ]guideline|submission[- ]checklist|review[- ]process|app[- ]review|submitting|listing/.test(t) ? 3 : 0) +
      (REVIEW_PAGE.test(t) ? 1 : 0) -
      (/design[- ]guideline|brand|ui kit|style/.test(t) ? 3 : 0)
    );
  };
  const candidates = new Map<string, { url: string; title: string; s: number }>();
  for (const h of results.flatMap((r) => r.hits)) {
    if (!isOfficialUrl(h.url, id) || isForumUrl(h.url)) continue;
    const s = score(h);
    if (s > 0 && !candidates.has(normUrl(h.url))) candidates.set(normUrl(h.url), { ...h, s });
  }
  const picks = [...candidates.values()].sort((a, b) => b.s - a.s).slice(0, 4).map((c) => c.url);
  const pages = (await Promise.all(picks.map((u) => exaRead(u, 12_000)))).filter((p) => {
    cost += p.cost;
    return p.ok;
  });
  for (const p of pages) events.push({ type: "log", phaseId: "research", text: `Read review page “${p.title ?? p.url}”`, url: p.url });
  if (pages.length === 0) events.push({ type: "finding", phaseId: "research", kind: "uncertain", text: "Couldn't find review guidelines or a submission checklist; the agent will search for them" });
  return { pages, cost };
}

/** Budgets for one research step: it must fit in one request (maxDuration 300 s). */
const AGENT = { maxTurns: 18, maxSearches: 12, maxReads: 18, seconds: 200 };

/**
 * Step 2 with web search: Gemini researches like a developer would, with two tools
 * backed by Exa (web_search, read_page). It searches, reads, follows links and searches
 * again until the checklist in its brief is covered. Only pages it read can be cited.
 */
async function research(run: Run): Promise<StepResult> {
  if (!exaEnabled()) return researchWithoutSearch(run);
  const id = run.identity!;
  const events: AgentEvent[] = [{ type: "phase", id: "research", label: "Researching the docs and forums: console, PKCE, scopes, review" }];
  const [startUrls, review] = await Promise.all([searchOfficialPages(id, events), readReviewPages(id, events)]);

  const reads = new Map<string, PageRead>();
  let searches = 0;
  let cost = 0;
  let forumSearched = false;
  let pushBacks = 0;
  /** Search results it saw, in order: what to point it at if it stops too early. */
  const seen = new Map<string, { url: string; title: string; date?: string }>();
  const forumRead = () => [...reads.values()].some((p) => isForumUrl(p.url));
  // Flash models like to stop early, or keep searching without opening anything. Send it
  // back (at most 3 times), naming the pages it found but didn't read.
  const beforeFinish = () => {
    if (pushBacks >= 3) return null;
    const unread = [...seen.values()].filter((h) => !reads.has(normUrl(h.url)));
    const official = unread.filter((h) => isOfficialUrl(h.url, id) && !isForumUrl(h.url)).slice(0, 4);
    const forum = unread.filter((h) => isForumUrl(h.url)).slice(0, 2);
    const asks: string[] = [];
    const own = reads.size - review.pages.length;
    const setupRead = [...reads.values()].some((p) => /quick ?start|getting[- ]started|creat|set ?up|build|register|integrat/i.test(`${p.url} ${p.title ?? ""}`) && !REVIEW_PAGE.test(p.url));
    if (!setupRead) {
      asks.push(`You haven't read the page that walks through creating the app in ${id.name}'s developer console (often a quickstart or "create an app" guide). Find and read it: the guide needs every click, in order.`);
    }
    if (own < 4 && official.length) {
      asks.push(`You've read only ${own} page(s) yourself. Search passages are previews, not sources. Read these official pages you found:\n${official.map((h) => `  - ${h.url}${h.title ? ` (${h.title})` : ""}`).join("\n")}`);
    }
    if (!forumRead()) {
      asks.push(
        forum.length
          ? `Read these forum posts about review times:\n${forum.map((h) => `  - ${h.url}${h.title ? ` (${h.title})` : ""}${h.date ? `, ${h.date}` : ""}`).join("\n")}`
          : !forumSearched
            ? `Search ${id.name}'s developer forum or community for recent posts about app review times (set site to its domain${id.forumUrl ? `, e.g. ${hostOf(id.forumUrl)}` : ""}), and read the most relevant recent ones.`
            : "",
      );
    }
    const reviewRead = [...reads.values()].some((p) => /review|submission|checklist|guideline|publish|distribut|marketplace|listing/i.test(`${p.url} ${p.title ?? ""}`));
    if (!reviewRead) {
      asks.push(`You haven't read ${id.name}'s app review guidelines or submission checklist. Search for them (they can be on another domain, so try once without site) and read them: they often state the review time and what fails review.`);
    }
    const list = asks.filter(Boolean);
    if (list.length === 0) return null;
    pushBacks++;
    return `Not done yet.\n- ${list.join("\n- ")}\nThen write the full report under the 7 headings.`;
  };
  const tools: Tool[] = [
    {
      name: "web_search",
      description:
        "Search the web. Returns up to 6 results, each with its URL, title, publish date if known, and the most relevant passage. Set `site` to search one domain only, e.g. a provider's docs site or its developer forum.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "What to search for, in plain words" },
          site: { type: "string", description: "Optional domain to limit results to, e.g. developer.example.com" },
        },
        required: ["query"],
      },
      run: async (args) => {
        // Models often write "site:example.com" into the query; Exa wants it as a filter.
        let query = String(args.query ?? "").slice(0, 300);
        let site = typeof args.site === "string" && args.site ? args.site : undefined;
        const inline = query.match(/\bsite:(\S+)/i);
        if (inline) {
          site ??= inline[1];
          query = query.replace(inline[0], "").trim();
        }
        site = site?.replace(/^https?:\/\//, "").split("/")[0];
        if (site) forumSearched ||= isForumHost(site);
        if (++searches > AGENT.maxSearches) return { error: "Search budget used up. Read pages you found, or write your report." };
        const r = await exaSearch(query, { numResults: 6, excerpts: true, ...(site ? { includeDomains: [site] } : {}) });
        cost += r.cost;
        events.push(
          r.error
            ? { type: "finding", phaseId: "research", kind: "uncertain", text: `Search failed for “${query}”: ${r.error}` }
            : { type: "log", phaseId: "research", text: `Searched “${query}”${site ? ` on ${site}` : ""} → ${r.hits.length} result(s)` },
        );
        if (r.error) return { error: r.error };
        for (const h of r.hits) if (!seen.has(normUrl(h.url))) seen.set(normUrl(h.url), { url: h.url, title: h.title, date: h.publishedDate });
        return r.hits.map((h) => ({ url: h.url, title: h.title, date: h.publishedDate, passage: h.excerpt?.slice(0, 900) }));
      },
    },
    {
      name: "read_page",
      description: "Read one web page. Returns its text (cut at about 14,000 characters) and the links on it, so you can follow them.",
      parameters: { type: "object", properties: { url: { type: "string", description: "Full https URL" } }, required: ["url"] },
      run: async (args) => {
        const url = String(args.url ?? "").trim();
        if (!/^https:\/\/[^/\s]+\.[^/\s]+/.test(url)) return { error: "Give a full https:// URL." };
        const done = reads.get(normUrl(url));
        if (done) return { note: "Already read this page; its text is above." };
        if (reads.size >= AGENT.maxReads) return { error: "Reading budget used up. Write your report from what you've read." };
        const page = await exaRead(url);
        cost += page.cost;
        if (!page.ok) {
          events.push({ type: "finding", phaseId: "research", kind: "uncertain", text: `Couldn't read ${url} (${page.error})` });
          return { error: `Couldn't read the page: ${page.error}` };
        }
        reads.set(normUrl(url), { ...page, url });
        events.push({ type: "log", phaseId: "research", text: `Read ${page.title ? `“${page.title}”` : url}`, url });
        // Links on the same site (or the provider's), so the agent can click through.
        const site = siteOf(hostOf(url) ?? "");
        const links = (page.links ?? []).filter((l) => siteOf(hostOf(l) ?? "") === site || isOfficialUrl(l, id)).slice(0, 50);
        return { title: page.title, text: page.text, links };
      },
    },
  ];

  for (const url of startUrls) seen.set(normUrl(url), { url, title: "" });
  for (const p of review.pages) reads.set(normUrl(p.url), p);
  cost += review.cost;
  const context = run.answer ? `\nThe user clarified: ${run.question?.text} → ${run.answer}\n` : "";
  const result = await runTools({
    system: SYSTEM,
    prompt: researchAgentPrompt({
      name: id.name,
      website: id.website,
      forumUrl: id.forumUrl,
      startPages: startUrls.filter((u) => !reads.has(normUrl(u))).map((url) => ({ url, title: "" })),
      preRead: review.pages.map((p) => ({ url: p.url, title: p.title ?? "", text: p.text ?? "" })),
      context,
      today: new Date().toISOString().slice(0, 10),
    }),
    tools,
    maxTurns: AGENT.maxTurns,
    deadline: Date.now() + AGENT.seconds * 1000,
    beforeFinish,
  });
  if (!result.text.trim()) throw new Error("The research step came back empty. Try again in a minute.");
  const readList = [...reads.values()];
  // The same page often has two URLs (old docs paths redirect to new ones). Record where
  // each read page ends up, so a citation of either URL counts as read.
  const resolved = await checkLinks(readList.map((p) => p.url));
  const readUrls = unique(readList.flatMap((p) => [p.url, resolved.get(normUrl(p.url))?.finalUrl]));

  // Turn the notes into a flat list of facts. It is kept whole in the guide, so the
  // writing step can't lose anything.
  const texts = pageTexts(readList, resolved);
  const facts = await verifyFacts(checkFactsOnPages(await extractFacts(id.name, result.text), texts), texts);
  const off = facts.filter((f) => f.missing?.length || f.verdict === "no").length;
  const partly = facts.filter((f) => f.verdict === "partly" && !f.missing?.length).length;
  events.push({
    type: "log",
    phaseId: "research",
    text: `Recorded ${facts.length} fact(s) from ${readList.length} page(s), each checked against its page: ${off} not supported (marked Estimate)${partly ? `, ${partly} only partly` : ""}`,
  });
  events.push({
    type: "log",
    phaseId: "research",
    text: `Read ${readList.length} page(s) in ${result.turns} turn(s)${result.cutShort ? ", stopped at the time limit" : ""} (Exa $${cost.toFixed(3)})`,
  });
  if (readList.length === 0) throw new Error(`Couldn't read any pages about ${id.name}. Try the app's website domain instead.`);
  return {
    run: {
      ...run,
      step: "verify",
      notes: `${run.notes ?? ""}\n\n## OAuth app setup research\n${result.text}`,
      sourceHosts: unique([...readUrls.map(hostOf), hostOf(id.website), hostOf(id.docsUrl)]),
      readUrls: readUrls.slice(0, 100),
      facts,
      // Forum posts the agent chose to read rank first: they're usually staff announcements.
      forumPosts: readList
        .filter((p) => isForumUrl(p.url))
        .map((p) => ({
          url: p.url,
          title: (p.title ?? p.url).replace(/\s+-\s+[^-]+-\s+[^-]+$/, "").slice(0, 200),
          ...((seen.get(normUrl(p.url))?.date ?? dateInText(p.text)) ? { date: seen.get(normUrl(p.url))?.date ?? dateInText(p.text) } : {}),
          readByAgent: true,
        }))
        .slice(0, 10),
      sources: readList.slice(0, 50).map((p) => ({ url: p.url, ...(p.title ? { title: p.title.slice(0, 200) } : {}) })),
    },
    events,
  };
}

/**
 * Does the cited page actually say it? The distinctive terms of a fact (quoted names,
 * Title Case labels like "Outside Canva", values like S256 or asset:read, numbers, URLs)
 * must appear in the page's text. If fewer than half do, the fact is flagged. Facts citing
 * a page we didn't read, or with no distinctive terms, are left to the other checks.
 */
const flat = (t: string) => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");

/** Each read page's text (flattened), by its URL and by where it redirects. */
function pageTexts(pages: PageRead[], resolved: Map<string, Check>): Map<string, string> {
  const textOf = new Map<string, string>();
  for (const p of pages) {
    const t = flat(`${p.title ?? ""} ${p.text ?? ""}`);
    textOf.set(normUrl(p.url), t);
    const final = resolved.get(normUrl(p.url))?.finalUrl;
    if (final) textOf.set(normUrl(final), t);
  }
  return textOf;
}

const STOP = new Set("the and for with that this from your must have will when then they them their into only also more than each which what about after before using used apps app page".split(" "));

/** The 2 passages of a page that share the most words with a fact. */
function passagesFor(fact: string, page: string): string[] {
  const words = [...new Set(flat(fact).match(/[a-z0-9_:.-]{4,}/g) ?? [])].filter((w) => !STOP.has(w));
  if (words.length === 0) return [];
  const windows: { at: number; hits: number }[] = [];
  for (let at = 0; at < page.length; at += 250) {
    const w = page.slice(at, at + 700);
    windows.push({ at, hits: words.filter((x) => w.includes(x)).length });
  }
  const best = windows.sort((a, b) => b.hits - a.hits).filter((w) => w.hits > 0);
  const out: { at: number }[] = [];
  for (const w of best) {
    if (out.length === 2) break;
    if (out.every((o) => Math.abs(o.at - w.at) >= 700)) out.push(w);
  }
  return out.map((w) => page.slice(w.at, w.at + 700));
}

/**
 * The meaning check: one Gemini call reads each fact next to the passages of its cited page
 * that match it best, and says whether they support it. Catches misreadings the term check
 * can't (all the words are on the page, but the page says something else). On failure,
 * facts pass through unchanged.
 */
async function verifyFacts(facts: z.infer<typeof FactRunSchema>[], textOf: Map<string, string>): Promise<z.infer<typeof FactRunSchema>[]> {
  const items = facts
    .map((f, i) => {
      const page = f.sourceUrl ? textOf.get(normUrl(f.sourceUrl)) : undefined;
      return page ? { n: i + 1, fact: f.text, passages: passagesFor(f.text, page) } : null;
    })
    .filter((x): x is { n: number; fact: string; passages: string[] } => !!x);
  if (items.length === 0) return facts;
  try {
    const { verdicts } = await generateJson(SYSTEM, verifyPrompt(items), VerdictsSchema);
    const byN = new Map(verdicts.map((v) => [v.n, v]));
    return facts.map((f, i) => {
      const v = byN.get(i + 1);
      if (!v || v.supported === "yes") return f;
      return { ...f, verdict: v.supported, unsupported: (v.why ?? "The cited page doesn't say this.").slice(0, 500) };
    });
  } catch {
    return facts;
  }
}

function checkFactsOnPages(facts: z.infer<typeof FactRunSchema>[], textOf: Map<string, string>): z.infer<typeof FactRunSchema>[] {
  return facts.map((f) => {
    const page = f.sourceUrl ? textOf.get(normUrl(f.sourceUrl)) : undefined;
    if (!page) return f;
    const terms = distinctiveTerms(f.text);
    if (terms.length === 0) return f;
    const missing = terms.filter((t) => !page.includes(flat(t)));
    return missing.length * 2 > terms.length ? { ...f, missing: missing.slice(0, 20) } : f;
  });
}

const COMMON = new Set(["The", "This", "That", "When", "If", "To", "In", "On", "For", "Apps", "App", "OAuth", "API", "APIs", "REST", "HTTPS", "URL", "URLs", "Review", "Client", "ID"]);

function distinctiveTerms(text: string): string[] {
  const out = new Set<string>();
  const t = text.replace(/https:\/\/\S+/g, (u) => (out.add(u.replace(/[.,;)]+$/, "")), " "));
  for (const m of t.matchAll(/['‘“"]([^'’”"]{3,60})['’”"]/g)) out.add(m[1].trim());
  for (const m of t.matchAll(/\b[\w-]+:[\w:-]+\b|\b[a-z]+_[a-z_]+\b|\bS256\b/g)) out.add(m[0]);
  // Words that often decide whether a claim is true, so worth finding on the page.
  for (const m of t.matchAll(/\b(localhost|127\.0\.0\.1|draft|sandbox|beta|enterprise|PKCE|CORS|refresh token|basic auth\w*|allow ?list|test users?)\b/gi)) out.add(m[0]);
  for (const m of t.matchAll(/\b\d+(?:[.,]\d+)?\s+(?:business days|days|weeks|hours|characters|minutes|users)\b/gi)) out.add(m[0]);
  for (const m of t.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g)) {
    const words = m[0].split(/\s+/).filter((w) => !COMMON.has(w));
    if (words.length >= 2) out.add(words.join(" "));
  }
  return [...out];
}

/** The research notes as a list of facts (one Gemini call). On failure, an empty list: the guide still gets written. */
async function extractFacts(name: string, notes: string): Promise<z.infer<typeof FactRunSchema>[]> {
  try {
    const { facts } = await generateJson(SYSTEM, factsPrompt(name, notes), FactsSchema);
    return facts
      .filter((f) => f.text.trim())
      .slice(0, 150)
      .map((f) => ({ ...f, text: f.text.slice(0, 1500), sourceUrl: f.sourceUrl?.replace(/[\]).,;]+$/, "") }));
  } catch {
    return [];
  }
}

/** Step 2 without web search (no EXA_API_KEY): Gemini reads pages it remembers, checked to load. */
async function researchWithoutSearch(run: Run): Promise<StepResult> {
  const id = run.identity!;
  const events: AgentEvent[] = [{ type: "phase", id: "research", label: "Reading the official docs: console, scopes, review rules" }];

  // Gemini suggested these from memory; only pages that really load get read.
  // In parallel, search the web for the current official pages (if EXA_API_KEY is set).
  const candidates = unique([id.docsUrl, ...id.candidateUrls]).filter((u) => u.startsWith("https://")).slice(0, 12);
  const [checked, searched] = await Promise.all([checkPages(candidates), searchOfficialPages(id, events)]);
  const live = checked.filter((c) => c.ok).map((c) => c.url);
  for (const c of checked.filter((c) => !c.ok)) {
    events.push({ type: "finding", phaseId: "research", kind: "uncertain", text: `Suggested page didn't load, skipped: ${c.url} (${c.detail})` });
  }

  // Gemini's memory of doc URLs goes stale, so also follow links from the pages that loaded
  // (and from the docs and website home pages) to find the current OAuth and review pages.
  const sites = unique([hostOf(id.website), hostOf(id.docsUrl), ...live.map(hostOf), ...searched.map(hostOf)]);
  const starts = unique([id.docsUrl, ...searched.slice(0, 2), ...live, id.website]).filter((u) => u.startsWith("https://"));
  const found = await discoverLinks(starts, sites);
  const foundLive = [...(await checkLinks(found)).values()].filter((c) => c.ok).map((c) => c.url);
  if (foundLive.length > 0) {
    events.push({ type: "log", phaseId: "research", text: `Found ${foundLive.length} more page(s) by following links on the official docs` });
  }
  // Search results first: they're current. Then Gemini's suggestions, then followed links.
  const toRead = unique([...searched, ...live, ...foundLive]).slice(0, 16);
  if (toRead.length === 0) throw new Error(`Couldn't find official docs for ${id.name} that load. Try the app's website domain instead.`);

  const context = run.answer ? `\nThe user clarified: ${run.question?.text} → ${run.answer}\n` : "";
  const web = await generateWithWeb(SYSTEM, researchPrompt(id.name, toRead, context));
  for (const q of web.queries.slice(0, 6)) events.push({ type: "log", phaseId: "research", text: `Searched “${q}”` });
  for (const u of unique(web.readUrls)) events.push({ type: "log", phaseId: "research", text: `Read ${u}`, url: u });
  if (!web.text.trim()) throw new Error("The research step came back empty. Try again in a minute.");
  return {
    run: {
      ...run,
      step: "verify",
      notes: `${run.notes ?? ""}\n\n## OAuth app setup research\n${web.text}`,
      sourceHosts: unique([...web.sourceHosts, hostOf(id.website), hostOf(id.docsUrl)]),
      // If Gemini doesn't report what it read, fall back to the pages we gave it (all checked to load).
      readUrls: unique(web.readUrls.length ? web.readUrls : toRead).slice(0, 50),
    },
    events,
  };
}

async function verify(run: Run): Promise<StepResult> {
  const events: AgentEvent[] = [{ type: "phase", id: "verify", label: "Testing what we can: endpoints, discovery document, Composio" }];
  const hosts = run.sourceHosts ?? [];
  const urls = pickUrls(run.notes ?? "", hosts);
  // Discovery documents only on hosts that serve OAuth endpoints, not on docs sites
  // (a docs portal's own login document would be misleading).
  const authHosts = unique([hostOf(run.identity?.website), ...urls.filter((u) => /oauth|authori[sz]e|\/token/i.test(u)).map(hostOf)]).slice(0, 3);
  const [checks, composio] = await Promise.all([runChecks(urls, authHosts), checkComposio(run.identity?.name ?? run.input, run.input)]);
  for (const c of checks) {
    events.push({
      type: c.ok ? "log" : "finding",
      phaseId: "verify",
      ...(c.ok ? { text: `✓ ${c.url}: ${c.detail}`, url: c.url } : { kind: "uncertain" as const, text: `${c.url}: ${c.detail}` }),
    } as AgentEvent);
  }
  if (checks.length === 0) events.push({ type: "log", phaseId: "verify", text: "No endpoints could be checked automatically" });
  events.push({
    type: "log",
    phaseId: "verify",
    url: composio.toolkit?.url ?? DIRECTORY_URL,
    text:
      composio.status === "managed"
        ? `Composio has a managed OAuth app for ${composio.toolkit!.name}`
        : composio.status === "byo"
          ? `Composio supports ${composio.toolkit!.name} but you bring your own OAuth app`
          : composio.status === "not-listed"
            ? "Not in Composio's managed-auth directory"
            : "Couldn't load Composio's directory",
  });
  return { run: { ...run, step: "community", checks, composio }, events };
}

/** Step 4: what developers report about review time, for when the provider publishes none. */
async function community(run: Run): Promise<StepResult> {
  const id = run.identity!;
  const events: AgentEvent[] = [{ type: "phase", id: "community", label: "Checking what developers report about review time" }];
  const { snippets, searched } = await findReports(id.name, id.forumUrl);
  events.push({
    type: "log",
    phaseId: "community",
    text: `Searched ${searched.join(", ")}: ${snippets.length} post(s) mention review and a duration`,
  });
  if (snippets.length === 0) {
    return { run: { ...run, step: "write", community: { sources: [], searched } }, events };
  }
  const found = await generateJson(SYSTEM, communityPrompt(id.name, snippets), CommunitySchema);
  // Keep only reports that point at posts we actually gave it.
  const byUrl = new Map(snippets.map((s) => [s.url, s]));
  const sources = found.reports
    .filter((r) => byUrl.has(r.url))
    .map((r) => ({ url: r.url, title: `${byUrl.get(r.url)!.source}: “${r.quote.slice(0, 140)}”` }));
  const label = sources.length > 0 ? found.label : undefined;
  for (const s of sources) events.push({ type: "log", phaseId: "community", text: s.title, url: s.url });
  if (label) events.push({ type: "finding", phaseId: "community", kind: "uncertain", text: `Developers report review taking ${label}` });
  // The posts themselves (as links), not quotes: the guide shows the 2 most relevant.
  const posts = sources.map((src) => ({ url: src.url, title: byUrl.get(src.url)!.title.slice(0, 200), ...(byUrl.get(src.url)!.date ? { date: byUrl.get(src.url)!.date } : {}) }));
  return {
    run: { ...run, step: "write", community: { label, sources, searched }, forumPosts: [...(run.forumPosts ?? []), ...posts].slice(0, 20) },
    events,
  };
}

async function write(run: Run): Promise<StepResult> {
  const id = run.identity!;
  const events: AgentEvent[] = [{ type: "phase", id: "write", label: "Writing the guide: paths, steps, who does each, time to launch" }];
  const intake = run.intake
    ? `Use: ${run.intake.use === "both" ? "read and write" : run.intake.use === "read" ? "read data only" : "write or post"}. Stores fetched data on their servers: ${run.intake.storesData ? "yes" : "no"}.`
    : "Not given. Cover both read-only and write use.";
  const checks =
    [
      ...(run.checks ?? []).map((c) => `- ${c.ok ? "PASSED" : "FAILED"} ${c.url}: ${c.detail}`),
      run.community?.label ? `- Developers report (not official): review takes ${run.community.label}` : "",
    ]
      .filter(Boolean)
      .join("\n") || "None.";
  // Forum posts: only the 2 most relevant, as links. Forum facts from other posts are dropped.
  const forumPosts = pickForumPosts(run.forumPosts ?? []);
  const keptPosts = new Set(forumPosts.map((p) => normUrl(p.url)));
  const keptFacts = (run.facts ?? []).filter((f) => !f.sourceUrl || !isForumUrl(f.sourceUrl) || keptPosts.has(normUrl(f.sourceUrl)));
  // The writer never sees facts the cited page contradicts, so it can't repeat them.
  const writerFacts = keptFacts.filter((f) => f.verdict !== "no");
  const prompt = writePrompt({
      // Leave out the URLs Gemini suggested from memory: some are stale, and the writer
      // would cite them. It gets the list of pages that were actually read instead.
      identity: JSON.stringify({ ...id, question: undefined, candidateUrls: undefined, docsUrl: undefined, forumUrl: undefined }),
      citable: unique([...(run.readUrls ?? []), ...(run.checks ?? []).filter((c) => c.ok).map((c) => c.url), ...(run.facts ?? []).map((f) => f.sourceUrl)]),
      intake: run.answer ? `${intake}\nClarified: ${run.question?.text} → ${run.answer}` : intake,
      notes: run.notes ?? "",
      facts: writerFacts,
      checks,
      apiKeyOnly: id.authType !== "oauth2",
  });
  let draft = await generateJson(SYSTEM, prompt, GuideDraftSchema, "medium");
  // Flash models sometimes skip the required steps; one retry with the count named.
  const thin = id.authType === "oauth2" ? draft.paths.find((p) => p.steps.length < 7) : undefined;
  if (thin) {
    events.push({ type: "log", phaseId: "write", text: `First draft had only ${thin.steps.length} steps; asking for the full list` });
    draft = await generateJson(
      SYSTEM,
      `${prompt}\n\n## Fix this\nA previous draft had only ${thin.steps.length} steps in a path. Include every step listed under "Every OAuth path includes these steps", each with its exact console menu path or command from the notes.`,
      GuideDraftSchema,
      "medium",
    );
  }

  // Gemini writes the guide without web access, so some links come from memory.
  // Fetch every one: dead links are removed, and claims resting on them are downgraded.
  // The facts go into the guide whole, with evidence labels checked like everything else.
  const facts: Fact[] = keptFacts.map((f) => ({
    topic: f.topic,
    text: f.text,
    ...(f.date ? { date: f.date } : {}),
    evidence: !f.sourceUrl
      ? { kind: "uncertain", note: "The research notes give no source for this." }
      : f.missing?.length
        ? { kind: "uncertain", sourceUrl: f.sourceUrl, note: `Not found on the cited page: ${f.missing.slice(0, 4).map((m) => `“${m}”`).join(", ")}.` }
        : f.verdict === "no"
          ? { kind: "uncertain", sourceUrl: f.sourceUrl, note: `The cited page doesn't support this. It says: ${f.unsupported}` }
          : f.verdict === "partly"
            ? { kind: "sourced", sourceUrl: f.sourceUrl, note: `Only partly supported. The page says: ${f.unsupported}` }
            : { kind: "sourced", sourceUrl: f.sourceUrl },
  }));
  const [linkChecks, logo] = await Promise.all([
    checkLinks(unique([...collectLinks(draft), ...facts.map((f) => f.evidence.sourceUrl)]).slice(0, MAX_LINKS)),
    // The app's own icon, found by code (not the model). Shown as the guide's logo.
    findLogo(id.website).catch(() => null),
  ]);
  events.push({ type: "log", phaseId: "write", text: logo ? `Found the logo: ${logo.url}` : "No logo found; using initials", url: logo?.url });
  const dead = removeDeadLinks({ draft, facts }, linkChecks);
  const deadMentions = flagDeadMentions(draft, linkChecks);
  events.push({ type: "log", phaseId: "write", text: `Checked ${linkChecks.size} link(s) in the guide: ${dead.length} didn't load` });
  for (const d of dead.slice(0, 8)) {
    events.push({ type: "finding", phaseId: "write", kind: "uncertain", text: `Removed dead link ${d.url} (${d.detail})` });
  }
  for (const u of deadMentions.slice(0, 8)) {
    events.push({ type: "finding", phaseId: "write", kind: "uncertain", text: `A claim mentions ${u}, which didn't respond: marked Estimate` });
  }

  const unsupported = flagUnsupported(draft, run.facts ?? []);
  if (unsupported > 0) {
    events.push({ type: "finding", phaseId: "write", kind: "uncertain", text: `${unsupported} claim(s) repeat something not found on its cited page: marked Estimate` });
  }
  const downgraded = enforceEvidence(draft, run, linkChecks);
  enforceEvidence(facts, run, linkChecks);
  if (downgraded > 0) {
    events.push({ type: "finding", phaseId: "write", kind: "uncertain", text: `${downgraded} claim(s) had no checked source and were marked Uncertain` });
  }
  const slug = slugify(draft.name || run.input);
  applyComposio(draft, run);
  applyReports(draft, run, forumPosts);
  const guide: Guide = {
    ...draft,
    slug,
    mark: draft.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "??",
    color: colorFor(slug),
    lastChecked: new Date().toISOString().slice(0, 10),
    generatedBy: "agent",
    logo: logo?.url,
    ...(facts.length ? { facts } : {}),
    ...(forumPosts.length ? { forumPosts } : {}),
    ...(run.sources?.length ? { sources: run.sources } : {}),
  };
  events.push({ type: "done", guide });
  return { run: { ...run, step: "done" }, events, guide };
}

/**
 * Research flags facts whose key terms aren't on the page they cite. The writer may still
 * repeat them in a step or a requirement; such a claim can't stay "sourced" either. A term
 * only counts as unsupported if no fact that passed the check mentions it (so a true
 * thing cited to the wrong page, found elsewhere, isn't flagged). Returns how many changed.
 */
function flagUnsupported(draft: unknown, facts: z.infer<typeof FactRunSchema>[]): number {
  const supported = facts.filter((f) => f.sourceUrl && !f.missing?.length).map((f) => f.text.toLowerCase());
  const bad = unique(facts.flatMap((f) => f.missing ?? []).map((t) => t.toLowerCase())).filter((t) => !supported.some((s) => s.includes(t)));
  if (bad.length === 0) return 0;
  let changed = 0;
  eachObject(draft, (o) => {
    const e = o.evidence as Evidence | undefined;
    if (!e || typeof e !== "object" || (e.kind !== "sourced" && e.kind !== "tested")) return;
    const text = TEXT_KEYS.map((k) => (typeof o[k] === "string" ? (o[k] as string) : "")).join(" ").toLowerCase();
    const hits = bad.filter((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text));
    if (hits.length === 0) return;
    e.kind = "uncertain";
    e.note = [e.note, `Research couldn't find ${hits.slice(0, 3).map((h) => `“${h}”`).join(", ")} on the cited page.`].filter(Boolean).join(" ");
    changed++;
  });
  return changed;
}

/** Composio's answer comes from its directory, not from the model. */
function applyComposio(draft: GuideDraft, run: Run) {
  const c = run.composio;
  if (!c || c.status === "unavailable") return;
  const others = c.related.filter((r) => r.managed).map((r) => r.name);
  const also = others.length ? ` Composio also manages: ${others.slice(0, 5).join(", ")}${others.length > 5 ? "…" : ""}.` : "";
  if (c.status === "managed") {
    draft.composioManaged = "yes";
    draft.composioNote = `Composio has a managed OAuth app for ${c.toolkit!.name}, so you can connect users without registering your own. Register your own for your brand on the consent screen, custom scopes, or separate rate limits.`;
  } else {
    draft.composioManaged = "no";
    draft.composioNote =
      (c.status === "byo"
        ? `Composio supports ${c.toolkit!.name}, but you bring your own OAuth app.`
        : `${draft.name} isn't in Composio's managed-auth directory, so you need your own OAuth app.`) + also;
  }
}

/** If the provider publishes no review time, attach what developers report (with links). */
/**
 * The 2 forum posts worth showing: posts the research agent chose to read come first
 * (usually staff announcements about review times), then the newest. Undated posts last.
 */
function pickForumPosts(posts: NonNullable<Run["forumPosts"]>, max = 2): { url: string; title: string; date?: string }[] {
  const seen = new Set<string>();
  return [...posts]
    .filter((p) => {
      const k = normUrl(p.url);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => Number(!!b.readByAgent) - Number(!!a.readByAgent) || (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, max)
    .map(({ url, title, date }) => ({ url, title, ...(date ? { date } : {}) }));
}

function applyReports(draft: GuideDraft, run: Run, posts: { url: string; title: string; date?: string }[]) {
  const c = run.community;
  // Only code sets this, from posts it found; drop anything the model put there.
  for (const p of draft.paths) {
    delete p.approvalWait.reported;
    delete p.handsOnTime.reported;
  }
  if (!c?.label || posts.length === 0) return;
  for (const p of draft.paths) {
    if (p.needsReview && /not published|unknown|varies/i.test(p.approvalWait.label)) {
      p.approvalWait.reported = { label: c.label, sources: posts };
    }
  }
}

const MAX_LINKS = 60;
const LINK_KEYS = new Set(["sourceUrl", "link", "consoleUrl", "docsUrl"]);

/** Visit every object in the draft (steps, evidence, the guide itself). */
function eachObject(v: unknown, fn: (o: Record<string, unknown>) => void) {
  if (Array.isArray(v)) v.forEach((x) => eachObject(x, fn));
  else if (v && typeof v === "object") {
    fn(v as Record<string, unknown>);
    Object.values(v).forEach((x) => eachObject(x, fn));
  }
}

const TEXT_KEYS = ["title", "detail", "text", "whatHappens", "workaround", "summary", "tldr", "handoffReason"];
const urlsIn = (text: string) => (text.match(/https:\/\/[^\s)\]"'<>`,;]+/g) ?? []).map((u) => u.replace(/[.:]+$/, ""));

/** Every link the guide will show (sources, step links, console, docs), and URLs written in its text. */
function collectLinks(draft: GuideDraft): string[] {
  const out: string[] = [];
  eachObject(draft, (o) => {
    for (const k of LINK_KEYS) if (typeof o[k] === "string") out.push(o[k] as string);
    for (const k of TEXT_KEYS) if (typeof o[k] === "string") out.push(...urlsIn(o[k] as string));
  });
  return unique(out);
}

/**
 * A claim whose text names a URL that doesn't load (say, a wrong endpoint) can't stay
 * "tested" or "sourced": it becomes "uncertain" and says which URL failed.
 */
function flagDeadMentions(draft: GuideDraft, checks: Map<string, Check>): string[] {
  const flagged: string[] = [];
  eachObject(draft, (o) => {
    const e = o.evidence as Evidence | undefined;
    if (!e || typeof e !== "object") return;
    const dead = TEXT_KEYS.flatMap((k) => (typeof o[k] === "string" ? urlsIn(o[k] as string) : [])).filter((u) => {
      const c = checks.get(normUrl(u));
      return c && !c.ok;
    });
    if (dead.length === 0) return;
    e.kind = "uncertain";
    e.note = [e.note, `Mentions ${dead.join(", ")}, which didn't respond when checked.`].filter(Boolean).join(" ");
    flagged.push(...dead);
  });
  return unique(flagged);
}

/**
 * Drop every link that failed its check, or wasn't checked. An evidence object that
 * loses its source becomes "uncertain" and says why. Returns the dead links.
 */
function removeDeadLinks(draft: unknown, checks: Map<string, Check>): Check[] {
  const dead = new Map<string, Check>();
  eachObject(draft, (o) => {
    for (const k of LINK_KEYS) {
      const url = o[k];
      if (typeof url !== "string") continue;
      const check = checks.get(normUrl(url));
      if (check?.ok) continue;
      const why = check ? check.detail : "not checked";
      if (check) dead.set(check.url, check);
      delete o[k];
      if (k === "sourceUrl" && typeof o.kind === "string") {
        o.kind = "uncertain";
        o.note = [o.note, `The cited page (${url}) didn't load: ${why}.`].filter(Boolean).join(" ");
      }
    }
  });
  return [...dead.values()];
}

/**
 * Is this page the provider's own? On the app's website or docs site, or a host that
 * names the app (docs are often hosted elsewhere, e.g. attio.readme.io).
 */
export function isOfficialUrl(url: string | undefined, id: Pick<Identity, "name" | "website" | "docsUrl"> | undefined): boolean {
  const host = hostOf(url);
  if (!host || !id) return false;
  const sites = unique([hostOf(id.website), hostOf(id.docsUrl)].map((h) => (h ? siteOf(h) : null)));
  const words = id.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  return sites.includes(siteOf(host)) || words.some((w) => host.includes(w));
}

/**
 * The labels are enforced in code, not just requested in the prompt:
 * - "tested" only if a check for that exact URL passed;
 * - "sourced" (official docs) only if that exact page was read and is the provider's own;
 * - "other" if that page was read but is someone else's (a vendor guide, a blog);
 * anything else becomes "uncertain". Returns how many were changed.
 */
function enforceEvidence(draft: unknown, run: Run, links?: Map<string, Check>): number {
  const passedChecks = new Map((run.checks ?? []).filter((c) => c.ok).map((c) => [normUrl(c.url), c]));
  const passed = new Set(passedChecks.keys());
  const read = new Set((run.readUrls ?? []).map(normUrl));
  // A cited URL counts as read if it, or the page it redirects to, was read.
  const wasRead = (url?: string) => {
    if (!url) return false;
    if (read.has(normUrl(url))) return true;
    const final = links?.get(normUrl(url))?.finalUrl;
    return !!final && read.has(normUrl(final));
  };
  const official = (url?: string) => isOfficialUrl(url, run.identity);
  let changed = 0;
  const fix = (e: Evidence) => {
    const before = e.kind;
    if (e.kind === "tested" && !(e.sourceUrl && passed.has(normUrl(e.sourceUrl)))) {
      e.kind = wasRead(e.sourceUrl) ? "sourced" : "uncertain";
    }
    if (e.kind === "sourced" || e.kind === "other") {
      if (!wasRead(e.sourceUrl)) {
        e.kind = "uncertain";
        e.note = [e.note, "The agent didn't read this page during research."].filter(Boolean).join(" ");
      } else {
        e.kind = official(e.sourceUrl) ? "sourced" : "other";
      }
    }
    if (e.kind !== before) changed++;
  };
  eachObject(draft, (o) => {
    const e = o.evidence as Evidence | undefined;
    if (!e || typeof e !== "object") return;
    // "Tested" against a discovery document only holds if every endpoint URL the claim
    // names is one the document lists (a guide once cited it for a different token URL).
    const check = e.kind === "tested" && e.sourceUrl ? passedChecks.get(normUrl(e.sourceUrl)) : undefined;
    if (check?.kind === "discovery") {
      const named = TEXT_KEYS.flatMap((k) => (typeof o[k] === "string" ? urlsIn(o[k] as string) : [])).filter((u) => /oauth|token|authori[sz]e/i.test(u));
      const differs = named.filter((u) => !check.detail.includes(u.replace(/\/+$/, "")));
      if (differs.length) {
        e.kind = "uncertain";
        e.note = [e.note, `The discovery document lists different endpoints (${check.detail.replace(/^Discovery document found\. /, "")}), not ${differs.join(", ")}.`]
          .filter(Boolean)
          .join(" ");
        changed++;
        return;
      }
    }
    fix(e);
  });
  return changed;
}

const unique = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\.(com|io|us|ai|app|co|org|net|dev)(\/.*)?$/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "app"
  );
}

function colorFor(slug: string): string {
  const palette = ["#2563EB", "#7C3AED", "#DB2777", "#EA580C", "#059669", "#0891B2", "#4F46E5", "#B45309"];
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}
