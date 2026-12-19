import { z } from "zod";
import type { Guide } from "@/lib/types";

/*
 * zod versions of the shapes Gemini returns. Model output is never trusted as-is:
 * every response is parsed with one of these before it is used.
 */

export const EvidenceSchema = z.object({
  kind: z.enum(["tested", "sourced", "other", "uncertain"]),
  sourceUrl: z.string().optional().describe("Official page that supports the claim"),
  sourceLabel: z.string().optional(),
  note: z.string().optional().describe("What was checked, or why the claim is uncertain"),
});

const DurationSchema = z.object({
  label: z.string().describe('Human readable, e.g. "30–60 min". For approvalWait only: "Not published" if the provider gives no number'),
  evidence: EvidenceSchema,
  reported: z
    .object({ label: z.string(), sources: z.array(z.object({ url: z.string(), title: z.string(), date: z.string().optional() })) })
    .optional()
    .describe("Leave out. Filled in by code from developer reports"),
});

const StepSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  actor: z.enum(["agent", "you", "provider"]),
  handoffReason: z.string().optional().describe('Why a human is needed, when actor is "you"'),
  link: z.string().optional(),
  evidence: EvidenceSchema,
});

const PathSchema = z.object({
  id: z.string(),
  label: z.string(),
  scopes: z.array(z.string()),
  difficulty: z.enum(["none", "easy", "moderate", "hard"]),
  handsOnTime: DurationSchema,
  approvalWait: DurationSchema,
  needsReview: z.boolean(),
  summary: z.string(),
  requirements: z.array(z.object({ text: z.string(), evidence: EvidenceSchema })),
  steps: z.array(StepSchema),
  blockers: z.array(
    z.object({ title: z.string(), whatHappens: z.string(), workaround: z.string(), evidence: EvidenceSchema }),
  ),
});

/** What Gemini writes in the final step. Fields we compute in code (slug, mark, color, dates) are left out. */
export const GuideDraftSchema = z.object({
  name: z.string(),
  website: z.string(),
  category: z.string(),
  authType: z.enum(["oauth2", "api-key", "none"]),
  composioManaged: z.enum(["yes", "no", "unknown"]),
  composioNote: z.string().optional(),
  tldr: z.string(),
  consoleUrl: z.string().optional(),
  docsUrl: z.string().optional(),
  paths: z.array(PathSchema),
  nuances: z.array(z.object({ text: z.string(), evidence: EvidenceSchema })),
  openQuestions: z.array(z.string()),
});
export type GuideDraft = z.infer<typeof GuideDraftSchema>;

export const FACT_TOPICS = [
  "product",
  "account",
  "create-app",
  "credentials",
  "redirects",
  "authorization",
  "scopes",
  "before-review",
  "review",
  "review-time",
  "limits",
  "other",
] as const;

/** Every fact research found, as a flat list: kept whole in the guide so nothing is lost in writing. */
export const FactsSchema = z.object({
  facts: z.array(
    z.object({
      topic: z.enum(FACT_TOPICS),
      text: z.string().describe("One self-contained fact, specific: exact menu names, URLs, scope names, values, dates"),
      sourceUrl: z.string().optional().describe("The URL the notes cite for it, copied exactly"),
      date: z.string().optional().describe("For forum or blog posts: the post's date, YYYY-MM-DD"),
    }),
  ),
});

/** Whether each fact's cited passage supports it (the meaning check after research). */
export const VerdictsSchema = z.object({
  verdicts: z.array(
    z.object({
      n: z.number().describe("The fact's number"),
      supported: z.enum(["yes", "partly", "no"]),
      why: z.string().optional().describe("For partly or no: what the passage actually says, in one short sentence"),
    }),
  ),
});

/** Step 1's answer: what the app is and whether it needs an OAuth app at all. */
export const IdentitySchema = z.object({
  name: z.string().describe("The product's proper name"),
  website: z.string().describe("Main website URL"),
  docsUrl: z.string().optional().describe("Official developer documentation URL"),
  category: z.string().describe('Short category, e.g. "Video meetings"'),
  authType: z.enum(["oauth2", "api-key", "none"]).describe("How third-party apps authenticate with its API"),
  summary: z.string().describe("One or two sentences on what the app is and how its API authenticates"),
  candidateUrls: z
    .array(z.string())
    .describe("Up to 10 official URLs worth reading: developer console, OAuth guide, scopes list, app review / publishing / marketplace rules"),
  forumUrl: z.string().optional().describe("The provider's official developer community forum URL, if it has one"),
  question: z
    .object({
      text: z.string(),
      options: z.array(z.string()),
      why: z.string().describe("How the answer changes the guide"),
    })
    .optional()
    .describe("Only if the name is ambiguous and the answer changes the guide"),
});
export type Identity = z.infer<typeof IdentitySchema>;

/** What developers report about review time, extracted from forum posts we found. */
export const CommunitySchema = z.object({
  label: z
    .string()
    .optional()
    .describe('Typical review time developers report, as a range like "2–4 weeks". Omit if the posts give no clear figure'),
  reports: z
    .array(z.object({ url: z.string(), quote: z.string().describe("Short quote with the duration, from the post") }))
    .describe("Posts that state how long review or approval took"),
});
export type Community = z.infer<typeof CommunitySchema>;

/** JSON Schema for Gemini's responseJsonSchema, without the keys it doesn't need. */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** Compile-time check that a draft plus the computed fields is a full Guide. */
export type GuideFromDraft = GuideDraft & Pick<Guide, "slug" | "mark" | "color" | "lastChecked" | "generatedBy">;
const _check: (g: GuideFromDraft) => Guide = (g) => g;
void _check;
