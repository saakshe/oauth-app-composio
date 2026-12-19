import type { Actor, Difficulty, EvidenceKind, Guide } from "./types";

export const DIFFICULTY: Record<Difficulty, { label: string; level: number }> = {
  none: { label: "No OAuth app needed", level: 0 },
  easy: { label: "Easy", level: 1 },
  moderate: { label: "Moderate", level: 2 },
  hard: { label: "Hard", level: 3 },
};

export const EVIDENCE: Record<EvidenceKind, { label: string; help: string }> = {
  // Shown as "Official docs": a claim whose official page our code fetched. Not a separate label on the site.
  tested: {
    label: "Official docs",
    help: "Stated on the linked official page. Not tried by us.",
  },
  sourced: {
    label: "Official docs",
    help: "Stated on the linked official page. Not tried by us.",
  },
  other: {
    label: "Other source",
    help: "From a page that isn't the provider's own (a vendor guide, blog or tutorial). Not official: check it against the provider's docs.",
  },
  uncertain: {
    label: "Estimate",
    help: "Nobody publishes this, so it's our judgement or a developer report. Check before relying on it.",
  },
};

export const ACTOR: Record<Actor, { label: string }> = {
  agent: { label: "Agent" },
  you: { label: "You" },
  provider: { label: "Provider" },
};

/** Easiest and hardest path, for list rows. */
export function difficultyRange(g: Guide): { min: Difficulty; max: Difficulty } {
  const sorted = [...g.paths].sort((a, b) => DIFFICULTY[a.difficulty].level - DIFFICULTY[b.difficulty].level);
  return { min: sorted[0].difficulty, max: sorted[sorted.length - 1].difficulty };
}

export function anyReview(g: Guide): boolean {
  return g.paths.some((p) => p.needsReview);
}
