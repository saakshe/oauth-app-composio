import { getGuide } from "@/data/guides";

/** Rules shared by every call. Kept short: each call pays for it in tokens. */
export const SYSTEM = `You research what it takes for a developer to register their own OAuth app with a third-party provider and get it approved for a public launch (users outside the developer's organization connect their accounts).

Rules:
- First establish whether the provider's API uses OAuth at all. If third-party apps authenticate with API keys only, say so.
- Prefer the provider's official documentation. Use other sources only to fill gaps, and say when you do.
- Never invent a review or approval time. If the provider doesn't publish one, say "Not published".
- When sources disagree, report both rather than picking one.
- Be concrete: exact console names, menu paths, scope names and URLs.`;

export function identifyPrompt(input: string): string {
  return `The user searched for: "${input}"

From what you know:
1. Which product this is: name, main website, official developer docs URL, a short category, and its official developer community forum URL if it has one.
2. How third-party apps authenticate with its API: OAuth 2.0, API keys only, or no public API.
3. candidateUrls: the official pages a developer would read to register an OAuth app and get it approved (developer console, OAuth / authorization guide, scopes reference, app review, verification, publishing or marketplace rules). Real URLs only, on the provider's own domains. They will be fetched and read next, so prefer pages you are confident exist.
4. Only if the name is ambiguous in a way that changes the answer (for example two different developer platforms under one brand), one question with 2–4 options.`;
}

export function researchPrompt(name: string, urls: string[], context: string): string {
  return `Read these official pages about registering an OAuth app for ${name}:
${urls.map((u) => `- ${u}`).join("\n")}
${context}
From those pages, report, with the URL of the page each fact comes from:
- Where to create the app (developer console URL) and the steps, in order
- Authorization and token endpoint URLs
- Scopes: which ones are needed for reading data and for writing or posting, and which are classed as sensitive or restricted
- Review, verification, marketplace or partner-program requirements before other organizations' users can connect, and any security assessment
- Published review times (or say none are published)
- Limits before approval (user caps, test users, rate limits, unverified-app warnings)
- Anything that blocks an individual developer (needs a company, paid plan, partner status)

Write it as a list of facts, each followed by its source URL in square brackets. If a page didn't load or doesn't cover a point, say the point is not covered rather than filling it in from memory.`;
}

/**
 * The research agent's brief. It has web_search and read_page tools (Exa), so it looks
 * things up instead of answering from memory. The checklist covers what a developer
 * actually trips over, not just the headline facts.
 */
export function researchAgentPrompt(input: {
  name: string;
  website: string;
  forumUrl?: string;
  startPages: { url: string; title: string }[];
  /** Review guidelines and submission checklists our code already found and read. */
  preRead?: { url: string; title: string; text: string }[];
  context: string;
  today: string;
}): string {
  const preRead = input.preRead?.length
    ? `\nAlready read for you (review guidelines and submission checklists; cite them by URL, no need to read them again):\n${input.preRead
        .map((p) => `\n### ${p.title || p.url}\nURL: ${p.url}\n${p.text}`)
        .join("\n")}\n`
    : "";
  return `Research what a developer must do to register their own OAuth app with ${input.name} (${input.website}) and launch it to users outside their own organization. Today is ${input.today}.

You have two tools: web_search (find pages) and read_page (read one page, with the links on it). Work like a careful developer: search, read the official pages, follow their links to the pages they point to, and search again when something is missing. Never rely on memory for a URL or a fact: look it up.
${input.context}
${preRead}
Pages web search found on ${input.name}'s own sites, as a starting point (read the relevant ones; they may not all be right):
${input.startPages.length ? input.startPages.map((p) => `- ${p.url}${p.title ? ` (${p.title})` : ""}`).join("\n") : "- none: search for them"}

Find out, with the page each fact comes from:
1. Which developer product is the right one. Many providers have several (for example an API for external apps that act on a user's behalf vs. an SDK for apps that run inside the product). Use the one where an external app gets OAuth tokens for a user's account, and say which pages belong to the other one so they aren't mixed up.
2. Creating the app: the console URL and every click in order, including menus you must open before settings appear, and which page holds the redirect URLs. How the client secret is issued (generated by you? shown only once?).
3. Authorization: authorize and token endpoint URLs; whether PKCE is required, optional or unsupported (and which method, e.g. S256); how the token request authenticates (basic auth, body); whether it must be sent from a backend (CORS); scope rules (enabled in the console first? listed explicitly? read vs write scopes, sensitive scopes).
4. Redirect URL rules: https only? localhost allowed for development? anything that blocks review?
5. What works before review: development or draft mode, your own team or test users, user caps, warnings shown to users. Plan or account requirements (paid plan, enterprise, partner status).
6. Review: whether it's needed, how to submit, what it checks, common reasons for rejection, and settings that must change before you submit (e.g. local redirect URLs, preview or beta APIs, test credentials for reviewers).
7. Review time: any official figure (search the review guidelines), and recent posts by the provider's staff or developers in its developer forum or community${input.forumUrl ? ` (${input.forumUrl})` : ""} about how long reviews take now (backlogs, delays). Give each post's date. Prefer recent ones.

Rules:
- To search one site, put its domain in web_search's site field, not "site:" in the query.
- Read a page with read_page before citing it (search passages are only previews). Cite the exact URL you read. Expect to read 6–12 pages.
- Prefer the provider's official docs. Forum or community posts are fine for review times and gotchas: label them as such, with their date.
- When an official page and a newer post disagree (say, a stated review time vs. a recent backlog), report both.
- Stop when you've covered the list, or when the pages don't answer a point: say "not found" for it.

Answer as a list of facts grouped under the 7 headings, each fact followed by its source URL in square brackets.`;
}

/** Turn the research notes into a flat list of facts, losing nothing. */
export function factsPrompt(name: string, notes: string): string {
  return `Below are research notes about registering an OAuth app with ${name}. Turn them into a list of facts.

- One fact per item, self-contained (it must make sense on its own, so name the page, menu or setting it's about).
- Keep every specific detail: exact menu paths and button names, URLs, scope names, parameter values (e.g. S256), what is shown only once, plan or role requirements, rules that block review, dates and figures from forum posts.
- Keep every fact in the notes, including small gotchas. Don't merge two facts into one vague one, don't summarize, don't add anything that isn't in the notes.
- sourceUrl: the URL the notes give for that fact, copied exactly. Leave it out if the notes give none.
- Leave out "not found" statements.

## Notes
${notes}`;
}

/** Check each fact against the passage of the page it cites. */
export function verifyPrompt(items: { n: number; fact: string; passages: string[] }[]): string {
  return `For each numbered fact, decide whether the passages from the page it cites support it.

- "yes": the passages say it (wording may differ).
- "partly": they support part of it, or it overstates them (e.g. "must" where the page says "should", or a general rule where the page talks about one case).
- "no": the passages don't say it, or say something different (e.g. the fact says a setting can't be changed later, but the page says that about a different setting).
Judge only from the passages. For partly or no, say in "why" what the passages actually say.

${items.map((it) => `## Fact ${it.n}\n${it.fact}\n${it.passages.map((p, i) => `Passage ${i + 1}: …${p}…`).join("\n")}`).join("\n\n")}`;
}

export function communityPrompt(name: string, snippets: { url: string; title: string; text: string; source: string }[]): string {
  return `Below are posts by developers. Find what they say about how long ${name}'s app review, approval, verification or marketplace listing took.

Use only these posts. Ignore posts about other products or about something other than review time. Quote the part that states the duration. If the posts don't give a clear figure, leave "label" out.

${snippets.map((s, i) => `### Post ${i + 1} (${s.source}): ${s.title}\nURL: ${s.url}\n${s.text}`).join("\n\n")}`;
}

export function writePrompt(input: {
  identity: string;
  intake: string;
  notes: string;
  facts: { topic: string; text: string; sourceUrl?: string; date?: string; missing?: string[]; unsupported?: string; verdict?: string }[];
  checks: string;
  /** Pages that were read or checked: the only URLs the guide may link to. */
  citable: string[];
  apiKeyOnly: boolean;
}): string {
  const example = getGuide("slack");
  return `Write the guide as JSON.

## The app
${input.identity}

## What the developer told us
${input.intake}

## Facts research found (numbered)
${input.facts.length ? input.facts.map((f, i) => `${i + 1}. [${f.topic}] ${f.text}${f.date ? ` (posted ${f.date})` : ""}${f.sourceUrl ? ` [${f.sourceUrl}]` : ""}${f.missing?.length ? " (NOT found on that page: mark uncertain, or leave out)" : ""}${f.unsupported ? ` (only partly supported: ${f.unsupported})` : ""}`).join("\n") : "None."}

## Research notes (for context)
${input.notes}

## Checks our code ran (only these may be marked "tested")
${input.checks}

## Pages you may link to
Every URL in the guide (sourceUrl, step links, consoleUrl, docsUrl) must be one of these, copied exactly. Other links are removed after writing, so a fact backed only by another URL ends up unsourced.
${input.citable.length ? input.citable.map((u) => `- ${u}`).join("\n") : "None: leave URLs out."}

## How to fill it in
- Use every fact in the numbered list. Put each where a developer would need it: in the detail of the step it belongs to, as a requirement, a blocker or a nuance. A guide that drops facts is wrong, even if it reads well. Copy exact menu paths, button names, values and limits as they are.
- Step details are rich: 2–4 sentences with the exact clicks, fields and values, plus any gotcha for that step (shown only once, must be removed before review, needs a role or plan). Cite the fact's URL as the step's sourceUrl.
- ${
    input.apiKeyOnly
      ? 'This app has no OAuth flow for third-party apps. Set authType accordingly and write one path whose steps explain how to get API credentials instead, with difficulty "none" if no review applies.'
      : "One path per distinct use case (for example read-only vs. write scopes) when the requirements or the wait differ. Put the path that matches what the developer told us first."
  }
- Every evidence object: "tested" when a check above PASSED for the URL you cite (a discovery document, an endpoint, the console): put that exact URL in sourceUrl. "sourced" when a page on the provider's own site in the research notes supports it (put that URL in sourceUrl). "other" when the supporting page isn't the provider's own (a vendor guide, blog or tutorial): still put its URL in sourceUrl. Otherwise "uncertain" with a note saying why.
- handsOnTime and approvalWait are separate. Never add them together.
- handsOnTime is the developer's own work (creating the app, settings, policy pages, demo video), so it is always your estimate, e.g. "1–2 hours", with evidence "uncertain". Never "Not published".
- approvalWait is the provider's review. In order of preference:
  1. A time the provider publishes: use it (sourced). If the notes also have newer staff or developer posts saying reviews currently take longer (a backlog, a holiday pause), say so in the label, e.g. "5 business days officially; longer now (backlog since Oct 2026)", and add a nuance citing the post.
  2. No official time, but the notes have staff or developer posts about review times: summarize them in a short label, e.g. "Backlog since Oct 2026; paused Dec 21–Jan 4", with evidence "other" citing the post.
  3. Neither: "Not published".
- Steps in the order they happen, from signing up to a working connection: usually 8–12 for an OAuth app. Give each console step its exact menu path from the notes. actor "agent" for things a coding agent can do in the developer's codebase or terminal; "you" for logins, console clicks, accepting terms, legal text, payment, secrets (say why in handoffReason); "provider" for the provider's review.
${
    input.apiKeyOnly
      ? ""
      : `- Every OAuth path includes these steps, in their place:
  - Creating the app in the console, with the exact console URL and fields ("you").
  - Redirect URIs: which to register (local and production) and any rules the notes give, e.g. https only ("agent" lists them, "you" registers them).
  - Storing the client ID and secret in environment variables, never in code ("agent").
  - The OAuth endpoints. If a discovery-document check PASSED, name its authorize and token URLs and cite the discovery document URL as "tested". If the notes give different endpoint URLs, trust the passed check and add a nuance about the difference. Never write a URL whose check FAILED.
  - Implementing the flow: authorization URL with state (and PKCE if the notes say it's supported), callback, token exchange, refresh ("agent").
  - Testing the connection end to end with the developer's own account ("agent" runs it, "you" sign in).
  - Any terms, developer policy or agreement the notes mention ("you" read and accept).
  - Review or listing, if any ("you" submit, "provider" reviews).
  Steps that are standard OAuth practice rather than from the notes are "uncertain" with the note "Standard OAuth practice".`
  }
- blockers: what could stop or delay a launch that the notes mention or imply: account or plan requirements, policies to accept, scope approval, review or listing rules, user caps, rate limits, redirect URI rules. Each with a way around. Don't invent any the notes don't support; an empty list is fine.
- composioManaged: "unknown". Our code fills it in from Composio's directory.
- openQuestions: usually 1–3 things a developer would need to know that the pages don't answer, each as a short plain question (e.g. "Does a free Zoom account work for development?", "Does listing in the partner directory involve a review?"). Don't repeat that the review time is unpublished: the guide already shows that. Leave it empty only if the pages really answer everything.

## Example of a finished guide (another app, for format and level of detail only)
${JSON.stringify(example ? { ...example, slug: undefined, mark: undefined, color: undefined, logo: undefined } : {}, null, 0)}`;
}
