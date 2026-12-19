import type { Fact } from "./types";

/** Headings for research facts, in the order a developer meets them. */
export const FACT_TOPIC_LABELS: Record<string, string> = {
  product: "Which API to use",
  account: "Account and plan",
  "create-app": "Creating the app",
  credentials: "Client ID and secret",
  redirects: "Redirect URLs",
  authorization: "Authorization and tokens",
  scopes: "Scopes",
  "before-review": "Before review: testing and limits",
  review: "Review",
  "review-time": "Review time",
  limits: "Limits",
  other: "Other",
};

/** Facts grouped by topic, in the order above. */
export function groupFacts(facts: Fact[]): { topic: string; label: string; facts: Fact[] }[] {
  const order = Object.keys(FACT_TOPIC_LABELS);
  const groups = new Map<string, Fact[]>();
  for (const f of facts) groups.set(f.topic, [...(groups.get(f.topic) ?? []), f]);
  return [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([topic, list]) => ({ topic, label: FACT_TOPIC_LABELS[topic] ?? topic, facts: list }));
}
