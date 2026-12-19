import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type GenerateContentResponse, type Part } from "@google/genai";
import type { z } from "zod";
import { jsonSchemaFor } from "./schema";

/*
 * The only file that talks to Gemini. The pipeline calls generateText() and
 * generateJson(); swapping providers later means rewriting this file only.
 */

let client: GoogleGenAI | null = null;
function ai(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set (see .env.example)");
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

/**
 * GEMINI_MODEL can list several models, comma-separated, tried in order. On the free
 * tier each model has its own daily request quota (20 a day for gemini-3.5-flash),
 * so a list spreads a day's runs across them.
 */
function models(): string[] {
  const list = (process.env.GEMINI_MODEL ?? "").split(",").map((m) => m.trim().replace(/^"|"$/g, "")).filter(Boolean);
  if (list.length === 0) throw new Error("GEMINI_MODEL is not set. Run `npm run gemini:models` and pick a Flash model.");
  return list;
}

/** Models that hit their quota, and when to try them again (kept per server instance). */
const exhaustedUntil = new Map<string, number>();

export class QuotaError extends Error {}

/**
 * How much the model thinks before answering. The default is slow (minutes per call),
 * which doesn't fit in one Vercel request; "low" is enough for lookups and reading.
 */
export type Thinking = "low" | "medium";
const thinkingConfig = (t: Thinking) => ({ thinkingLevel: t === "low" ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM });

/** Counts calls so a run can report how much of the free tier it used. */
export const usage = { calls: 0, webCalls: 0 };

type CallParams = Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">;

async function call(params: CallParams): Promise<GenerateContentResponse> {
  const now = Date.now();
  const available = models().filter((m) => (exhaustedUntil.get(m) ?? 0) <= now);
  let longestWait = 0;
  let busy = false;
  let noCredit = false;
  for (const model of available) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        usage.calls++;
        return await ai().models.generateContent({ ...params, model });
      } catch (err) {
        const status = err instanceof ApiError ? err.status : undefined;
        if (status === 429) {
          // Out of quota on this model: note until when, and move to the next model.
          const wait = retryDelayMs(err);
          exhaustedUntil.set(model, Date.now() + wait);
          longestWait = Math.max(longestWait, wait);
          break;
        }
        if (status === 402) {
          // Prepaid billing with no credit left: no point retrying this model today.
          noCredit = true;
          exhaustedUntil.set(model, Date.now() + 10 * 60_000);
          break;
        }
        if (status === 503 || status === 500) {
          // Overloaded: one short retry, then try the next model.
          busy = true;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 5_000));
          continue;
        }
        throw err;
      }
    }
  }
  if (noCredit) {
    throw new QuotaError("The Gemini API key has no prepaid credit left. Add credit in Google AI Studio (Billing), then try again.");
  }
  if (busy) throw new QuotaError("Gemini is overloaded right now (Google-side). Wait a minute and press Run again.");
  const hours = longestWait / 3_600_000;
  throw new QuotaError(
    hours >= 1
      ? `Gemini's free daily limit is used up for every configured model. It resets in about ${Math.round(hours)} hours.`
      : "Gemini free-tier limit reached. Try again in a minute.",
  );
}

/** How long Gemini says to wait, from the RetryInfo detail in a 429 (defaults to a minute). */
function retryDelayMs(err: unknown): number {
  try {
    const details = JSON.parse((err as Error).message)?.error?.details as { retryDelay?: string }[] | undefined;
    const delay = details?.find((d) => d.retryDelay)?.retryDelay; // e.g. "66605s"
    if (delay) return Math.max(60_000, parseFloat(delay) * 1000);
  } catch {
    // message wasn't JSON
  }
  return 60_000;
}

export interface WebResult {
  text: string;
  /** Hostnames of pages the model actually read or was grounded on. */
  sourceHosts: string[];
  /** Search queries Gemini ran, for the activity log. */
  queries: string[];
  /** Pages URL context read successfully. */
  readUrls: string[];
}

/** Google Search grounding needs a paid key; the free tier answers 429. Off unless GEMINI_SEARCH=on. */
export const searchEnabled = () => process.env.GEMINI_SEARCH === "on";

/**
 * A call that can read web pages: URL context always (it reads URLs named in the
 * prompt), plus Google Search when enabled. Returns free text plus where it came from.
 */
export async function generateWithWeb(system: string, prompt: string, thinking: Thinking = "low"): Promise<WebResult> {
  usage.webCalls++;
  const res = await call({
    contents: prompt,
    config: {
      systemInstruction: system,
      tools: searchEnabled() ? [{ googleSearch: {} }, { urlContext: {} }] : [{ urlContext: {} }],
      thinkingConfig: thinkingConfig(thinking),
    },
  });
  const cand = res.candidates?.[0];
  const hosts = new Set<string>();
  for (const chunk of cand?.groundingMetadata?.groundingChunks ?? []) {
    // In the Gemini API, web.uri is a Google redirect; web.title holds the page's domain.
    const title = chunk.web?.title?.trim().toLowerCase();
    if (title && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(title)) hosts.add(title);
  }
  for (const m of cand?.urlContextMetadata?.urlMetadata ?? []) {
    if (m.urlRetrievalStatus !== "URL_RETRIEVAL_STATUS_SUCCESS") continue;
    const h = hostOf(m.retrievedUrl);
    if (h) hosts.add(h);
  }
  return {
    text: res.text ?? "",
    sourceHosts: [...hosts],
    queries: cand?.groundingMetadata?.webSearchQueries ?? [],
    readUrls: (cand?.urlContextMetadata?.urlMetadata ?? [])
      .filter((m) => m.urlRetrievalStatus === "URL_RETRIEVAL_STATUS_SUCCESS" && m.retrievedUrl)
      .map((m) => m.retrievedUrl!),
  };
}

export interface Tool {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolLoopResult {
  text: string;
  turns: number;
  /** True when the turn or time budget ran out and the model was told to stop and answer. */
  cutShort: boolean;
}

/**
 * Let Gemini call our tools (function calling) until it answers in text, or until the
 * budget runs out; then it must answer with what it has. Several calls in one turn run
 * in parallel. The model's turns go back unchanged, so Gemini 3's thought signatures stay intact.
 */
export async function runTools(opts: {
  system: string;
  prompt: string;
  tools: Tool[];
  maxTurns: number;
  deadline: number;
  thinking?: Thinking;
  /** Called when the model wants to finish. Return a message to send it back to work instead. */
  beforeFinish?: () => string | null;
}): Promise<ToolLoopResult> {
  const byName = new Map(opts.tools.map((t) => [t.name, t]));
  const declarations = opts.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
  const contents: Content[] = [{ role: "user", parts: [{ text: opts.prompt }] }];
  const config = (final: boolean) => ({
    systemInstruction: opts.system,
    thinkingConfig: thinkingConfig(opts.thinking ?? "low"),
    tools: [{ functionDeclarations: declarations }],
    toolConfig: { functionCallingConfig: { mode: final ? FunctionCallingConfigMode.NONE : FunctionCallingConfigMode.AUTO } },
  });

  for (let turn = 1; ; turn++) {
    const final = turn > opts.maxTurns || Date.now() > opts.deadline;
    if (final) {
      contents.push({ role: "user", parts: [{ text: "Time is up: no more tool calls. Write your report now from what you have read, and say which points you couldn't cover." }] });
    }
    const res = await call({ contents, config: config(final) });
    const content = res.candidates?.[0]?.content;
    const calls = final ? [] : (res.functionCalls ?? []);
    if (calls.length === 0) {
      const pushBack = final ? null : opts.beforeFinish?.();
      if (!pushBack) return { text: res.text ?? "", turns: turn, cutShort: final };
      contents.push(content ?? { role: "model", parts: [{ text: res.text ?? "" }] });
      contents.push({ role: "user", parts: [{ text: pushBack }] });
      continue;
    }

    contents.push(content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) });
    const parts: Part[] = await Promise.all(
      calls.map(async (c) => {
        const tool = byName.get(c.name ?? "");
        let response: Record<string, unknown>;
        try {
          response = tool ? { result: await tool.run(c.args ?? {}) } : { error: `Unknown tool ${c.name}` };
        } catch (err) {
          response = { error: err instanceof Error ? err.message : "Tool failed" };
        }
        return { functionResponse: { id: c.id, name: c.name, response } };
      }),
    );
    contents.push({ role: "user", parts });
  }
}

/**
 * Structured output: Gemini must answer with JSON matching `schema`. The result is
 * parsed with zod; on failure the errors go back once for a fix.
 */
export async function generateJson<T>(
  system: string,
  prompt: string,
  schema: z.ZodType<T>,
  thinking: Thinking = "low",
): Promise<T> {
  const config = {
    systemInstruction: system,
    thinkingConfig: thinkingConfig(thinking),
    responseMimeType: "application/json",
    responseJsonSchema: jsonSchemaFor(schema),
  };
  let res = await call({ contents: prompt, config });
  let parsed = safeParse(res.text, schema);
  if (parsed.ok) return parsed.value;

  res = await call({
    contents: [
      { role: "user", parts: [{ text: prompt }] },
      { role: "model", parts: [{ text: res.text ?? "" }] },
      { role: "user", parts: [{ text: `That JSON is invalid:\n${parsed.error}\nReturn the corrected JSON only.` }] },
    ],
    config,
  });
  parsed = safeParse(res.text, schema);
  if (parsed.ok) return parsed.value;
  throw new Error(`Gemini returned invalid JSON twice: ${parsed.error}`);
}

function safeParse<T>(text: string | undefined, schema: z.ZodType<T>): { ok: true; value: T } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? "");
  } catch {
    return { ok: false, error: "Response was not valid JSON." };
  }
  const r = schema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, error: r.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n") };
}

export function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}
