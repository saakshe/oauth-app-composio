import type { Guide } from "./types";

/**
 * Events a research run sends to the page (and to the terminal script). Each step of
 * the pipeline (src/server/pipeline.ts) returns a list of these; the page shows them
 * as the research log.
 */
export type AgentEvent =
  | { type: "phase"; id: string; label: string }
  | { type: "log"; phaseId: string; text: string; url?: string }
  | { type: "finding"; phaseId: string; text: string; kind: "sourced" | "uncertain" | "warning" }
  | { type: "question"; text: string; options: string[]; why: string }
  | { type: "done"; guide: Guide }
  | { type: "error"; message: string };
