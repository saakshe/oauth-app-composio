import type { Evidence, Guide, Path } from "./types";
import { ACTOR, DIFFICULTY, EVIDENCE } from "./meta";
import { groupFacts } from "./fact-topics";

/*
 * "Copy for your agent": a prompt any agent (Claude, ChatGPT, Cursor, a coding agent)
 * can act on. It carries the guide itself as Markdown, because agents can't read a
 * /shared#… link (the guide is in the fragment, which never reaches a server).
 */

/** The skill's key rules, inlined so the prompt works for agents that can't fetch URLs. */
const RULES = `- Start with the agent steps you can do in my codebase or terminal (OAuth connect flow with state/PKCE, redirect URIs, .env.example placeholders, manifests, drafts of scope justifications, privacy-policy checklist, demo-video script). For "You" steps, tell me exactly where to go, what to click and what to bring back.
- Never ask me to paste a client secret or token into this chat: have me put it in .env.local or a secret manager, and check it's git-ignored.
- Ask before submitting anything for review, accepting terms, or acting in a provider console with my account.
- Before relying on anything labelled "Estimate", or anything that blocks launch, open the linked source and check it. Tell me if the guide is wrong.
- Keep a checklist of what's done and what's left.`;

export function agentPrompt(guide: Guide, path: Path, done: Record<string, boolean>, opts: { origin: string; link?: string }): string {
  const finished = path.steps.filter((s) => done[s.id]).map((s) => s.title);
  return [
    `I'm setting up my own OAuth app with ${guide.name} so users of my product can connect their ${guide.name} accounts. Help me work through the guide below${opts.link ? ` (from ${opts.link})` : ""}.`,
    "",
    `I'm on the path "${path.label}".` +
      (finished.length ? ` Steps I've already done: ${finished.map((t) => `"${t}"`).join(", ")}.` : " I haven't started yet."),
    "",
    `Follow the OAuth app setup skill at ${opts.origin}/skill.md if you can open it. The key rules:`,
    RULES,
    "",
    "Start by telling me what's left, which of it you can do now, and what you need from me.",
    "",
    "---",
    "",
    guideMarkdown(guide, path.id),
  ].join("\n");
}

/** The whole guide as Markdown, with the chosen path first and evidence on every claim. */
export function guideMarkdown(guide: Guide, firstPathId?: string): string {
  const paths = [...guide.paths].sort((a, b) => Number(b.id === firstPathId) - Number(a.id === firstPathId));
  const out: string[] = [
    `# ${guide.name}: OAuth app setup guide`,
    "",
    guide.tldr,
    "",
    `- Auth: ${guide.authType === "oauth2" ? "OAuth 2.0" : guide.authType === "api-key" ? "API keys (no OAuth app needed)" : "No public API"}`,
  ];
  if (guide.consoleUrl) out.push(`- Developer console: ${guide.consoleUrl}`);
  if (guide.docsUrl) out.push(`- Official docs: ${guide.docsUrl}`);
  if (guide.composioNote) out.push(`- Managed app instead: ${guide.composioNote}`);
  out.push(
    `- ${guide.generatedBy === "agent" ? "Agent-researched draft" : "Library guide"}, last checked ${guide.lastChecked}`,
    `- Evidence labels: ${Object.entries(EVIDENCE)
      .filter(([k]) => k !== "tested")
      .map(([, e]) => `${e.label} = ${e.help}`)
      .join(" ")}`,
  );

  for (const p of paths) {
    out.push("", `## Path: ${p.label}${p.id === firstPathId ? " (my path)" : ""}`, "", p.summary, "");
    if (p.scopes.length) out.push(`- Scopes: ${p.scopes.map((s) => `\`${s}\``).join(", ")}`);
    out.push(
      `- Difficulty: ${DIFFICULTY[p.difficulty].label}`,
      `- Hands-on time: ${p.handsOnTime.label} ${ev(p.handsOnTime.evidence)}`,
      `- Approval wait: ${p.approvalWait.label} ${ev(p.approvalWait.evidence)}`,
    );
    if (p.approvalWait.reported) {
      out.push(`  - Reported on the forums: ${p.approvalWait.reported.label}`);
    }
    out.push("", "### Steps");
    p.steps.forEach((s, i) => {
      out.push(`${i + 1}. **${s.title}** (${ACTOR[s.actor].label}) ${s.detail}${s.link ? ` Link: ${s.link}` : ""} ${ev(s.evidence)}`);
      if (s.handoffReason) out.push(`   - Why a person: ${s.handoffReason}`);
    });
    if (p.blockers.length) {
      out.push("", "### If you get stuck");
      for (const b of p.blockers) out.push(`- **${b.title}**: ${b.whatHappens} Way around: ${b.workaround} ${ev(b.evidence)}`);
    }
    if (p.requirements.length) {
      out.push("", "### Good to look over: needed" + (p.needsReview ? " for review" : ""), ...p.requirements.map((r) => `- ${r.text} ${ev(r.evidence)}`));
    }
  }
  if (guide.nuances.length) out.push("", "## Good to look over: easy to miss", ...guide.nuances.map((n) => `- ${n.text} ${ev(n.evidence)}`));
  if (guide.openQuestions.length) out.push("", "## Not confirmed", ...guide.openQuestions.map((q) => `- ${q}`));
  if (guide.facts?.length) {
    out.push("", "## Everything the research found", "", "Every fact from the research, by topic, with its source. Use it to fill gaps in the steps above.");
    for (const g of groupFacts(guide.facts)) {
      out.push("", `### ${g.label}`, ...g.facts.map((f) => `- ${f.text}${f.date ? ` (posted ${f.date})` : ""} ${ev(f.evidence)}`));
    }
  }
  if (guide.forumPosts?.length) {
    out.push("", "## Forum posts worth reading", ...guide.forumPosts.map((f) => `- ${f.title}${f.date ? ` (${f.date})` : ""}: ${f.url}`));
  }
  if (guide.sources?.length) out.push("", "## Pages read", ...guide.sources.map((s) => `- ${s.title ? `${s.title}: ` : ""}${s.url}`));
  return out.join("\n");
}

function ev(e: Evidence): string {
  const bits = [EVIDENCE[e.kind].label, e.sourceUrl, e.note].filter(Boolean);
  return `[${bits.join(": ")}]`;
}
