"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { Evidence, Guide } from "@/lib/types";
import { agentPrompt } from "@/lib/agent-prompt";
import { groupFacts } from "@/lib/fact-topics";
import { AppLogo } from "./AppLogo";
import { ActorTag, BackLink, Difficulty, EvidenceTag, Label } from "./ui";

/** Step progress, saved in localStorage so developers can pick up where they left off. */
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function useProgress(key: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? "{}",
    () => "{}",
  );
  const done = useMemo<Record<string, boolean>>(() => {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }, [raw]);
  const toggle = (id: string) => {
    localStorage.setItem(key, JSON.stringify({ ...done, [id]: !done[id] }));
    listeners.forEach((l) => l());
  };
  return { done, toggle };
}

function allEvidence(g: Guide): Evidence[] {
  const out: Evidence[] = g.nuances.map((n) => n.evidence);
  for (const p of g.paths) {
    out.push(p.handsOnTime.evidence, p.approvalWait.evidence);
    p.requirements.forEach((r) => out.push(r.evidence));
    p.steps.forEach((s) => out.push(s.evidence));
    p.blockers.forEach((b) => out.push(b.evidence));
  }
  return out;
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A rounded box of rows, matching the summary grid at the top. */
function Box({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-neutral-200 overflow-hidden rounded-md border border-neutral-200">{children}</ul>;
}

function Verdict({ guide }: { guide: Guide }) {
  if (guide.authType === "oauth2") return <>{guide.name} uses OAuth 2.0.</>;
  if (guide.authType === "api-key") return <>{guide.name} uses API keys. You don’t need an OAuth app.</>;
  return <>{guide.name} has no public API that needs an OAuth app.</>;
}

/** One cell of the answer grid at the top of a guide. */
/** "2026-12-10" → "Dec 10, 2026". */
function formatDate(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-white p-5">
      <Label>{label}</Label>
      <div className="mt-2">{children}</div>
    </div>
  );
}

const linkCls = "underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950 hover:decoration-neutral-950";

export function GuideView({
  guide,
  notice,
  footer,
  getShareUrl,
  researchAgainHref,
}: {
  guide: Guide;
  /** One line under the title, e.g. "Draft from research". */
  notice?: React.ReactNode;
  /** Shown at the very end, e.g. the collapsed research log. */
  footer?: React.ReactNode;
  /** Builds the link "Copy link" copies. Defaults to the page's own URL. */
  getShareUrl?: () => Promise<string>;
  /** Shown with the console and docs links, e.g. on a shared draft. */
  researchAgainHref?: string;
}) {
  const [pathId, setPathId] = useState(guide.paths[0].id);
  const path = guide.paths.find((p) => p.id === pathId) ?? guide.paths[0];
  const { done, toggle } = useProgress(`oauth-guides:${guide.slug}:${path.id}`);
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl ? await getShareUrl() : window.location.href);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 1500);
  };

  /** Copies a prompt with the whole guide in it: agents can't read a /shared#… link. */
  const [agentCopied, setAgentCopied] = useState<"idle" | "copied" | "failed">("idle");
  const copyForAgent = async () => {
    try {
      const link = getShareUrl ? await getShareUrl() : window.location.href;
      const prompt = agentPrompt(guide, path, done, {
        origin: window.location.origin,
        // A /shared#… link is thousands of characters and unreadable to agents; leave it out.
        link: link.includes("#") ? undefined : link,
      });
      await navigator.clipboard.writeText(prompt);
      setAgentCopied("copied");
    } catch {
      setAgentCopied("failed");
    }
    setTimeout(() => setAgentCopied("idle"), 2500);
  };
  const agentLabel = agentCopied === "copied" ? "Copied. Paste it into your agent" : agentCopied === "failed" ? "Couldn't copy" : "Copy for your agent";

  const counts = useMemo(() => {
    const c = { tested: 0, sourced: 0, other: 0, uncertain: 0 };
    // "Tested" isn't shown as its own label: it counts as official docs.
    allEvidence(guide).forEach((e) => c[e.kind === "tested" ? "sourced" : e.kind]++);
    return c;
  }, [guide]);
  const total = counts.tested + counts.sourced + counts.other + counts.uncertain || 1;

  const completed = path.steps.filter((s) => done[s.id]).length;
  const agentCount = path.steps.filter((s) => s.actor === "agent").length;
  const wait = path.approvalWait;
  const waitUnpublished = /not published/i.test(wait.label);

  return (
    <article className="mx-auto max-w-6xl px-6 pb-28 pt-10 lg:px-10">
      {/* Right padding leaves room for the fixed theme toggle until the page is wide enough. */}
      <div className="flex items-center justify-between pr-12 xl:pr-0">
        <BackLink />
        <div className="flex items-center gap-5">
          <button onClick={copyForAgent} className="text-sm text-neutral-500 transition hover:text-neutral-950">
            {agentLabel}
          </button>
          <button onClick={copyLink} className="text-sm text-neutral-500 transition hover:text-neutral-950">
            {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy link"}
          </button>
        </div>
      </div>

      {/* The answer */}
      <header className="mt-14">
        <div className="flex items-center gap-5">
          <AppLogo guide={guide} size={64} />
          <div>
            <Label>{guide.category}</Label>
            <h1 className="mt-2 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{guide.name}</h1>
          </div>
        </div>
        <p className="mt-5 text-2xl font-medium leading-snug tracking-[-0.01em]">
          <Verdict guide={guide} />
        </p>
        <p className="mt-3 max-w-4xl text-lg leading-relaxed text-neutral-600">{guide.tldr}</p>
        {notice && <div className="mt-4 text-sm text-neutral-500">{notice}</div>}
      </header>

      {/* Path picker: everything below depends on it */}
      {guide.paths.length > 1 && (
        <div className="mt-10">
          <Label>What do you need?</Label>
          <div role="tablist" className="mt-2 grid gap-px overflow-hidden rounded-md border border-neutral-200 bg-neutral-200 sm:grid-cols-2">
            {guide.paths.map((p) => {
              const on = p.id === path.id;
              return (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPathId(p.id)}
                  className={`p-4 text-left transition ${on ? "bg-neutral-950 text-white" : "bg-white hover:bg-neutral-50"}`}
                >
                  <div className="font-medium">{p.label}</div>
                  {p.scopes.length > 0 && (
                    <div className={`mt-1.5 font-mono text-xs ${on ? "text-neutral-400" : "text-neutral-500"}`}>
                      {p.scopes.join("  ·  ")}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className={`${guide.paths.length > 1 ? "mt-4" : "mt-8"} max-w-4xl leading-relaxed text-neutral-600`}>{path.summary}</p>

      {/* Two columns on large screens: the work on the left, the answer and the hand-off on the right. */}
      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px]">
        <aside className="lg:order-2">
          {/* At a glance */}
          <div className="grid gap-px overflow-hidden rounded-md border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-1">
            <Cell label="Your time">
              <div className="text-xl font-semibold tracking-[-0.02em]">{path.handsOnTime.label}</div>
              <div className="mt-2 flex items-center gap-3 text-sm text-neutral-600">
                <Difficulty value={path.difficulty} />
                {path.handsOnTime.evidence.kind === "uncertain" && !path.handsOnTime.evidence.sourceUrl ? (
                  <span className="text-neutral-500">· our estimate</span>
                ) : (
                  <EvidenceTag evidence={path.handsOnTime.evidence} />
                )}
              </div>
            </Cell>

            <Cell label="Approval wait">
              {wait.reported ? (
                <>
                  <div className="text-xl font-semibold tracking-[-0.02em]">~{wait.reported.label}</div>
                  <p className="mt-2 text-sm text-neutral-600">
                    Reported on the forums{waitUnpublished ? "; the provider publishes no timeline" : ""}.
                  </p>
                </>
              ) : (
                <>
                  <div className="text-xl font-semibold tracking-[-0.02em]">{path.needsReview ? wait.label : "No review"}</div>
                  <div className="mt-2 text-sm text-neutral-600">
                    {waitUnpublished && !guide.forumPosts?.length ? (
                      <span>
                        Not in the official docs, and we found no forum posts about it.{" "}
                        {wait.evidence.sourceUrl && (
                          <a className={linkCls} href={wait.evidence.sourceUrl} target="_blank" rel="noreferrer">
                            Review rules ↗
                          </a>
                        )}
                      </span>
                    ) : (
                      <EvidenceTag evidence={wait.evidence} />
                    )}
                  </div>
                </>
              )}
              {/* At most 2 forum posts, as links: the most relevant (staff announcements, then newest). */}
              {(() => {
                const posts = (wait.reported?.sources.length ? wait.reported.sources : (guide.forumPosts ?? [])).slice(0, 2);
                return posts.length > 0 && path.needsReview ? (
                  <ul className="mt-3 space-y-1.5 border-t border-neutral-200 pt-3 text-sm">
                    {posts.map((p) => (
                      <li key={p.url}>
                        <a href={p.url} target="_blank" rel="noreferrer" className={linkCls}>
                          {p.title} ↗
                        </a>
                        {p.date && <span className="text-xs text-neutral-500"> · {formatDate(p.date)}</span>}
                      </li>
                    ))}
                  </ul>
                ) : null;
              })()}
            </Cell>

            <Cell label="Use Composio instead?">
              {guide.authType !== "oauth2" ? (
                <p className="text-neutral-600">Not needed: there’s no OAuth app to register.</p>
              ) : (
                <>
                  <div className="text-xl font-semibold tracking-[-0.02em]">
                    {guide.composioManaged === "yes" ? "Yes, managed app" : guide.composioManaged === "no" ? "No, bring your own" : "Unknown"}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                    {guide.composioNote ??
                      (guide.composioManaged === "yes"
                        ? "Composio has a managed app you can use while you build."
                        : "Composio has no managed app for this provider.")}{" "}
                    <a className={linkCls} href="https://docs.composio.dev/toolkits/managed-auth" target="_blank" rel="noreferrer">
                      Directory ↗
                    </a>
                  </p>
                </>
              )}
            </Cell>

            <Cell label="Can you trust this?">
              {(() => {
                const confirmed = counts.tested + counts.sourced;
                const share = total ? confirmed / total : 0;
                const verdict = share >= 0.7 ? "Mostly confirmed" : share >= 0.4 ? "Partly confirmed" : "Mostly our best guess";
                const parts = [
                  confirmed > 0 && `${confirmed} of the ${total} points come straight from ${guide.name}’s own docs (linked next to each)`,
                  counts.other > 0 && `${counts.other} come from forums or other sites`,
                ].filter(Boolean);
                return (
                  <>
                    <p className="font-medium">{verdict}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
                      {parts.length ? `${parts.join("; ")}.` : "Nothing here is confirmed by a source yet."}
                      {counts.uncertain > 0 &&
                        ` The other ${counts.uncertain} are our estimate, marked “Estimate”: double-check those before you rely on them.`}
                    </p>
                  </>
                );
              })()}
            </Cell>
          </div>
          <div className="mt-6 space-y-6 lg:sticky lg:top-6">
            {/* Hand-off to an agent */}
            <div className="rounded-md border border-neutral-950 p-5">
              <p className="font-medium">Let an agent take it from here</p>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
                Copies a prompt for Claude, ChatGPT, Cursor or any coding agent: this guide, your path and progress, and
                how to help. It does the agent steps and tells you exactly what’s left for you.
              </p>
              <button onClick={copyForAgent} className="mt-4 w-full rounded-md bg-neutral-950 px-3 py-2 text-sm text-white">
                {agentLabel}
              </button>
              <a
                href="/skill.md"
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 block text-center text-xs text-neutral-500 underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950"
              >
                Or install it as a skill
              </a>
            </div>
            <div className="flex flex-col gap-1.5 px-1 text-sm text-neutral-500">
              <span>Checked {guide.lastChecked}</span>
              {guide.consoleUrl && (
                <a href={guide.consoleUrl} target="_blank" rel="noreferrer" className={linkCls}>
                  Developer console ↗
                </a>
              )}
              {guide.docsUrl && (
                <a href={guide.docsUrl} target="_blank" rel="noreferrer" className={linkCls}>
                  Official docs ↗
                </a>
              )}
              {researchAgainHref && (
                <Link href={researchAgainHref} className={linkCls}>
                  Research it again
                </Link>
              )}
            </div>
          </div>
        </aside>

        <div className="min-w-0 lg:order-1 [&>section:first-child]:mt-0">
          {/* Steps */}
          <Section
            title="Steps"
            aside={
              <span className="text-sm text-neutral-500" title="Progress is saved in this browser">
                {completed} of {path.steps.length} done
                {agentCount > 0 && <> · an agent can do {agentCount}</>}
              </span>
            }
          >
            <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full bg-neutral-950 transition-all duration-500"
                style={{ width: `${path.steps.length ? (completed / path.steps.length) * 100 : 0}%` }}
              />
            </div>
            <Box>
              {path.steps.map((s, i) => {
                const isDone = !!done[s.id];
                return (
                  <li key={s.id} className="grid grid-cols-[28px_1fr] gap-4 px-5 py-5">
                    <button
                      onClick={() => toggle(s.id)}
                      aria-label={`Mark step ${i + 1} ${isDone ? "not done" : "done"}`}
                      aria-pressed={isDone}
                      title={isDone ? "Mark as not done" : "Mark as done"}
                      className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs tabular-nums transition ${
                        isDone ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-300 text-neutral-500 hover:border-neutral-950"
                      }`}
                    >
                      {isDone ? "✓" : i + 1}
                    </button>
                    <div className={`min-w-0 transition ${isDone ? "opacity-40" : ""}`}>
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="pt-0.5 font-medium leading-snug">{s.title}</h3>
                        <ActorTag actor={s.actor} />
                      </div>
                      <p className="mt-1.5 leading-relaxed text-neutral-600">{s.detail}</p>
                      {s.handoffReason && (
                        <p className="mt-2 text-sm text-neutral-500">
                          <span className="text-neutral-700">Why you:</span> {s.handoffReason}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                        {s.link && (
                          <a
                            href={s.link}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-neutral-200 px-2.5 py-1 text-sm font-medium transition hover:border-neutral-950"
                          >
                            Open ↗
                          </a>
                        )}
                        <EvidenceTag evidence={s.evidence} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </Box>
          </Section>

          {/* Blockers */}
          {path.blockers.length > 0 && (
            <Section title="If you get stuck">
              <Box>
                {path.blockers.map((b, i) => (
                  <li key={i} className="px-5 py-4">
                    <h3 className="font-medium">{b.title}</h3>
                    <p className="mt-1 leading-relaxed text-neutral-600">{b.whatHappens}</p>
                    <p className="mt-2 leading-relaxed">
                      <span className="text-neutral-500">Way around:</span> {b.workaround}
                    </p>
                    <div className="mt-2"><EvidenceTag evidence={b.evidence} /></div>
                  </li>
                ))}
              </Box>
            </Section>
          )}

          {/* Requirements and easy-to-miss details, in one list. Requirements keep a tag: some block review. */}
          {path.requirements.length + guide.nuances.length > 0 && (
            <Section title="Good to look over">
              <Box>
                {path.requirements.map((r, i) => (
                  <li key={`r${i}`} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <p>{r.text}</p>
                      <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-px text-xs font-medium text-neutral-950">
                        {path.needsReview ? "Needed for review" : "Needed"}
                      </span>
                    </div>
                    <div className="mt-1.5"><EvidenceTag evidence={r.evidence} /></div>
                  </li>
                ))}
                {guide.nuances.map((n, i) => (
                  <li key={`n${i}`} className="px-5 py-4">
                    <p>{n.text}</p>
                    <div className="mt-1.5"><EvidenceTag evidence={n.evidence} /></div>
                  </li>
                ))}
              </Box>
            </Section>
          )}

          {/* Everything research found, so nothing is lost in writing the guide */}
          {guide.facts && guide.facts.length > 0 && (
            <Section title="Everything we found">
              <details className="group rounded-md border border-neutral-200">
                <summary className="cursor-pointer list-none px-5 py-3 text-sm text-neutral-600 hover:text-neutral-950">
                  <span className="group-open:hidden">Show</span>
                  <span className="hidden group-open:inline">Hide</span> all {guide.facts.length} facts from{" "}
                  {guide.sources?.length ? `${guide.sources.length} pages` : "the research"}, by topic, each with its source
                </summary>
                <div className="space-y-5 border-t border-neutral-200 px-5 py-4">
                  {groupFacts(guide.facts).map((g) => (
                    <div key={g.topic}>
                      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">{g.label}</p>
                      <ul className="mt-2 space-y-3">
                        {g.facts.map((f, i) => (
                          <li key={i} className="text-sm leading-relaxed">
                            <span>{f.text}</span>
                            {f.date && <span className="text-neutral-500"> · posted {f.date}</span>}
                            <div className="mt-1"><EvidenceTag evidence={f.evidence} /></div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  {guide.sources && guide.sources.length > 0 && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Pages read</p>
                      <ul className="mt-2 space-y-1 text-sm">
                        {guide.sources.map((s) => (
                          <li key={s.url}>
                            <a className="underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950" href={s.url} target="_blank" rel="noreferrer">
                              {s.title || s.url}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            </Section>
          )}

          {/* Still open */}
          {guide.openQuestions.length > 0 && (
            <Section title="What we couldn’t confirm">
              <p className="mb-3 text-sm text-neutral-500">
                The official docs don’t answer these. Ask the provider, or check before you rely on the guide.
              </p>
              <Box>
                {guide.openQuestions.map((q) => (
                  <li key={q} className="flex gap-3 px-5 py-3 text-neutral-600">
                    <span aria-hidden className="text-neutral-400">?</span>
                    <span>{q}</span>
                  </li>
                ))}
              </Box>
            </Section>
          )}
        </div>
      </div>

      {footer}
    </article>
  );
}
