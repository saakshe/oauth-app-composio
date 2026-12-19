import { z } from "zod";
import { EvidenceSchema, GuideDraftSchema } from "@/server/schema";
import type { Guide } from "./types";

/*
 * Shareable links for generated guides, with no database: the whole guide is
 * compressed into the URL fragment (/shared#v1.<data>). The fragment never reaches
 * the server, so the link is the storage. A guide is ~8 KB of JSON, ~4 KB in the link.
 *
 * Anyone can craft such a link, so decoding treats it as untrusted input: it is
 * size-capped, validated with zod, links are limited to http(s), and the guide is
 * always shown as an agent draft, never as a checked library guide.
 */

const PREFIX = "v1.";
const MAX_ENCODED = 100_000; // characters in the fragment
const MAX_JSON = 500_000; // bytes after decompression (guards against zip bombs)

const SharedGuideSchema = GuideDraftSchema.extend({
  slug: z.string().max(80),
  mark: z.string().max(4),
  color: z.string(),
  lastChecked: z.string().max(40),
  generatedBy: z.enum(["library", "agent"]),
  logo: z.string().max(2000).optional(),
  facts: z
    .array(z.object({ topic: z.string().max(40), text: z.string().max(2000), date: z.string().max(40).optional(), evidence: EvidenceSchema }))
    .max(200)
    .optional(),
  sources: z.array(z.object({ url: z.string().max(2000), title: z.string().max(300).optional() })).max(60).optional(),
  forumPosts: z
    .array(z.object({ url: z.string().max(2000), title: z.string().max(300), date: z.string().max(40).optional() }))
    .max(2)
    .optional(),
}).refine((g) => g.paths.length > 0, "A guide needs at least one path");

export async function encodeGuide(guide: Guide): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(guide));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return PREFIX + toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

/** The full share URL for a guide, on the current origin. */
export async function shareUrl(guide: Guide): Promise<string> {
  return `${window.location.origin}/shared#${await encodeGuide(guide)}`;
}

/** Decode a fragment made by encodeGuide. Throws with a readable message on anything else. */
export async function decodeGuide(fragment: string): Promise<Guide> {
  const data = fragment.replace(/^#/, "");
  if (!data.startsWith(PREFIX)) throw new Error("This link doesn't contain a guide.");
  if (data.length > MAX_ENCODED) throw new Error("This link is too long to be a guide.");

  let json: unknown;
  try {
    const stream = new Blob([fromBase64Url(data.slice(PREFIX.length))])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    json = JSON.parse(await readCapped(stream, MAX_JSON));
  } catch {
    throw new Error("This link is damaged. It may have been cut off when it was copied.");
  }

  const parsed = SharedGuideSchema.safeParse(json);
  if (!parsed.success) throw new Error("This link doesn't contain a valid guide.");
  return sanitize(parsed.data as Guide);
}

/** Links must be http(s); colors must be hex; shared guides are always agent drafts. */
function sanitize(guide: Guide): Guide {
  const linkKeys = new Set(["sourceUrl", "link", "url", "consoleUrl", "docsUrl", "logo"]);
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      for (const [k, child] of Object.entries(o)) {
        if (linkKeys.has(k) && typeof child === "string" && !isHttp(child)) delete o[k];
        else walk(child);
      }
    }
  };
  walk(guide);
  // Reported sources and pages read are rendered as links and need a url: drop any that lost it.
  if (guide.sources) guide.sources = guide.sources.filter((s) => s.url);
  if (guide.forumPosts) guide.forumPosts = guide.forumPosts.filter((s) => s.url);
  for (const p of guide.paths) {
    for (const d of [p.handsOnTime, p.approvalWait]) {
      if (d.reported) d.reported.sources = d.reported.sources.filter((s) => s.url);
    }
  }
  return {
    ...guide,
    website: isHttp(guide.website) ? guide.website : "",
    color: /^#[0-9a-f]{6}$/i.test(guide.color) ? guide.color : "#525252",
    generatedBy: "agent",
  };
}

const isHttp = (u: string) => /^https?:\/\//i.test(u);

async function readCapped(stream: ReadableStream<Uint8Array>, max: number): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("Too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
