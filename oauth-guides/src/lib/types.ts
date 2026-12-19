/** How sure we are about a claim, and why. Every fact in a guide carries one. */
/** tested: we checked it. sourced: the provider's own docs. other: a non-official page (vendor guide, blog). uncertain: an estimate. */
export type EvidenceKind = "tested" | "sourced" | "other" | "uncertain";

export interface Evidence {
  kind: EvidenceKind;
  /** Link to the official page (or report) that supports the claim. */
  sourceUrl?: string;
  sourceLabel?: string;
  /** Free-text note: what was checked, when, or why it is uncertain. */
  note?: string;
}

export type Difficulty = "none" | "easy" | "moderate" | "hard";

/** Who performs a step: an agent can do it, or a human has to take over. */
export type Actor = "agent" | "you" | "provider";

export interface Step {
  id: string;
  title: string;
  detail: string;
  actor: Actor;
  /** Why a human is needed, when actor is "you". */
  handoffReason?: string;
  link?: string;
  evidence: Evidence;
}

export interface Blocker {
  title: string;
  whatHappens: string;
  workaround: string;
  evidence: Evidence;
}

export interface Duration {
  /** Human readable, e.g. "30–60 min". Never invent a number: use "Not published". */
  label: string;
  evidence: Evidence;
  /** When the provider publishes nothing: what developers report, with links to the posts. */
  reported?: { label: string; sources: ForumPost[] };
}

/**
 * A "path" is what the developer needs from the provider. Requirements, steps and
 * wait change with the scopes they ask for, so a guide has one path per use case.
 */
export interface Path {
  id: string;
  label: string;
  /** Example scopes for this path. */
  scopes: string[];
  difficulty: Difficulty;
  handsOnTime: Duration;
  approvalWait: Duration;
  needsReview: boolean;
  summary: string;
  requirements: { text: string; evidence: Evidence }[];
  steps: Step[];
  blockers: Blocker[];
}

/** A forum or community post about the app (review times, gotchas): shown as a link. */
export interface ForumPost {
  url: string;
  title: string;
  /** When it was posted, YYYY-MM-DD. */
  date?: string;
}

/** One fact the research found, with where it came from. Kept whole so people and agents can use all of it. */
export interface Fact {
  topic: string;
  text: string;
  /** For forum or blog posts: when it was posted. */
  date?: string;
  evidence: Evidence;
}

export interface Guide {
  slug: string;
  name: string;
  website: string;
  category: string;
  /** Short monogram used as a logo stand-in. */
  mark: string;
  color: string;
  /** Logo image: /logos/<slug>.<ext> for library guides, the app's own icon URL for researched ones. */
  logo?: string;
  authType: "oauth2" | "api-key" | "none";
  /** Does Composio offer a managed OAuth app the developer can use instead? */
  composioManaged: "yes" | "no" | "unknown";
  composioNote?: string;
  tldr: string;
  consoleUrl?: string;
  docsUrl?: string;
  paths: Path[];
  /** Things that are easy to miss and change the plan. */
  nuances: { text: string; evidence: Evidence }[];
  /** What we could not verify, stated plainly. */
  openQuestions: string[];
  /** Researched guides: every fact research found, grouped by topic in the page. */
  facts?: Fact[];
  /** Researched guides: the 2 most relevant forum posts (staff announcements first, then newest). */
  forumPosts?: ForumPost[];
  /** Researched guides: the pages research read. */
  sources?: { url: string; title?: string }[];
  lastChecked: string;
  generatedBy: "library" | "agent";
}
