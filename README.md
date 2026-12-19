# OAuth Guide

Look up an app and see what it takes to get your own OAuth app ready for real users: difficulty, your time, the provider's approval wait, the steps (agent vs. you), and what could block you. Apps outside the library are researched live by an agent and turned into a shareable guide.

## The problem

A developer building an agent wants their users to connect an app like Gmail or Canva. To launch under their own name, they need their own OAuth app, registered with the provider and often reviewed. Today that means piecing together docs, forum threads and emails to the provider, and it's hard to tell up front whether setup takes an hour or six weeks, how much work it is, and what could block approval.

## Our scope and why

**In-depth research, scoped to what the developer's product needs, that an agent can then act on.** We first ask whether the product reads, writes or stores data, then research the scopes, requirements and review for exactly that. The result is one page per provider with everything the developer would otherwise dig for, each claim linked to its source. Given that page, an agent already knows the scopes, console steps and review rules, so it can do the setup, ask clarifying questions where needed, and hand over only what needs a person.

- **An hour or six weeks?** Difficulty, hands-on time and approval wait come first, with time and wait as separate numbers, because the wait is what blocks a launch.
- **Verified, not just summarised.** Every claim is linked and labelled *Official docs*, *Not official* or *Estimate*. Providers rarely publish review times, so guides also link up to 2 recent staff posts about review backlogs, with dates.
- **Fastest route to production first.** Each guide checks Composio's managed-auth directory: if there's a managed app, launch on it today and register your own later, with the guide, when you need your own branding or scopes.
- **Built for an agent to act on.** Steps are tagged *agent*, *you* or *provider*. A guide copies as a prompt, or installs as a [skill](skills/oauth-app-setup/SKILL.md) (served at `/skill.md`). The agent builds the connect flow and config and drafts the review material; the developer signs in, accepts terms and submits.
- **Any app.** 9 library guides chosen to cover the range (Gmail, Google Drive, LinkedIn, Slack, Canva, HubSpot, GitHub, Notion, Linear: from instant to 6 weeks plus a security assessment, partner programs, install caps, review backlogs), plus live generation for any other app.

Left out on purpose: completing approvals for the developer, and accounts or storage (guides live in the share link and the browser).

**What we learned, and what it changed:**

- **Scopes, not providers, decide the difficulty.** Gmail send-only is about 10 business days of review; reading mail is about 6 weeks plus a security assessment. So each guide has one path per use case.
- **Review times are rarely in the docs, but often in the provider's forum, and docs go stale fast.** Several of our providers changed their setup in 2026. So guides link dated staff posts and show a last-checked date, and live generation reads current pages rather than the model's memory.
- **Models state wrong URLs and rules confidently.** So evidence labels are enforced in code, not taken from the model.

## What else a guide has

- **Blockers with workarounds**, requirements, and things that are easy to miss.
- **"Can you trust this?"**: how much of the guide comes from official docs and how much is an estimate.
- **"Everything we found"** (generated guides): every fact research recorded, by topic, with its source, plus the pages read, so an agent using the guide gets all of it.
- **Progress saved in the browser**, and **share links** that carry the guide in the URL, so no database is needed.

## How live generation works

| Step | What happens |
| --- | --- |
| 0. Ask | Read, write or both? Do you store the data? This narrows the scopes. |
| 1. Identify | Gemini names the app and says whether it uses OAuth or API keys. |
| 2. Research | Code first searches (Exa) for the app's **review guidelines and submission checklist** and reads them, since they hold the review time and most rejection reasons. Then Gemini researches with two tools, `web_search` and `read_page`: it reads the docs, follows links and searches the forums against a checklist (right API product, every console click, secrets, PKCE, scopes, redirect rules, what works before review, review rules and time). If it stops early, code sends it back with the pages it found but didn't open. The notes become a flat list of facts, and **each fact is checked against the page it cites** (see Evidence). |
| 3. Verify | Code only: discovery documents, console and endpoint URLs, Composio's directory. |
| 4. Reports | Code searches Hacker News, Stack Overflow and the provider's forum for review-time posts. |
| 5. Write | Gemini writes the guide as JSON from the facts. Code then checks every link, removes dead ones, enforces the evidence labels and attaches the facts and forum posts. |

Models: Gemini Flash (free tier) for research and writing, Claude for evals. The server stores nothing: the browser holds the run state and sends it back for each step. A run takes about 1–2.5 minutes.

## Evidence labels

Every claim is labelled **Official docs** (on a provider page the agent read), **Not official** (a vendor guide, blog or forum) or **Estimate**. The labels are enforced in code, not just requested in the prompt: a claim only counts as official if its page was actually read, its key terms appear on that page, and a separate model check confirms the page supports it. Dead links are removed.

## What we checked and corrected

- **Generated guides** (Calendly, Zoom, Canva, Notion, Slack) were checked claim by claim against the real docs. That led to the main design changes: Exa web search instead of the model's memory, an agent that keeps reading until a checklist is covered, review guidelines read before anything else, and facts checked against their pages.
- **Approval waits** were often "Not published" when the provider or its staff had posted a figure (Canva: a staff-reported backlog; Zoom: about 20 days). The agent now reads review guidelines and recent staff forum posts, and shows up to 2 posts with dates.
- **All 9 library guides** were re-checked against current docs (Dec 2026). HubSpot and Notion had changed how apps are created, several providers now expire tokens, and Google publishes review estimates we had called unpublished. All are fixed, and every guide now covers console clicks, redirect rules, secrets, endpoints and refresh.
- **Setup attempt (GitHub):** an agent using our skill followed the GitHub guide, checked each step against GitHub's docs and wrote the full connect flow (state, PKCE, token exchange, refresh). Creating the app in GitHub's console needs a person signed in, which is where the agent hands over; nothing in the attempt suggested it couldn't take it from there. It also surfaced gaps we added to the guide (expiring tokens from January 2027, callback URL rules).
- **Skill evals:** 5 Claude runs. All cited URLs loaded, the agent asked before submitting anything, and kept a pasted secret out of the repo.

## Limitations

- A run takes about 15–20 Gemini calls plus a few cents of Exa credit (free plan: $10 a month). The Gemini free tier has small daily quotas per model, so `GEMINI_MODEL` takes a comma-separated list and falls back down it.
- The site researches and writes the guide; the setup itself is done by your agent (or you), not by the site.
- Generated guides are drafts; check the linked sources. Providers change their rules, so each guide shows a last-checked date.
- Only 9 guides are in the library. Generated guides are kept in the browser that made them (and in share links), not on a server.
- Hands-on times are estimates.

## Run locally

```bash
npm install
cp .env.example .env.local   # GEMINI_API_KEY, GEMINI_MODEL, EXA_API_KEY
npm run dev                  # http://localhost:3000
```

Keys: Gemini from [Google AI Studio](https://aistudio.google.com/apikey), Exa from [exa.ai](https://exa.ai) (free plan, no card). `npm run gemini:models` lists the models your key can use.

Optional scripts:

```bash
npm run research -- zoom.us  # run the research pipeline in the terminal; saves .research/zoom.json
npm run promote -- zoom      # add that run to the library (src/data/researched/)
npm run logos                # refresh library logos in public/logos/
```

To deploy on Vercel, import the repo and set the same three environment variables. Research steps can take up to a few minutes, so the API route sets `maxDuration = 300`. Never commit `.env.local`.

## What's where

| Path | What it is |
| --- | --- |
| `src/app` | Pages: home and search, `/guides/[slug]`, `/generate` (live research), `/shared` (share links), `/about`, `/skill.md` |
| `src/app/api/research/step/route.ts` | One research step per request; the browser holds the run |
| `src/server/pipeline.ts` | The research pipeline, fact checks and evidence enforcement |
| `src/server/llm.ts` | The only file that calls Gemini: model fallback, tool loop, JSON output |
| `src/server/search.ts` | Exa search and page reading: the research agent's tools |
| `src/server/prompts.ts` | Prompts for each step |
| `src/server/verify.ts`, `composio.ts`, `community.ts`, `logo.ts` | Link and endpoint checks, Composio's directory, forum search, app logos |
| `src/data/guides.ts` | The library guides |
| `src/components/GuideView.tsx` | The guide page |
| `skills/oauth-app-setup/SKILL.md` | The agent skill |
