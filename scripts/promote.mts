/*
 * Promote a research run into the library:
 *   npm run research -- calendly.com      # writes .research/calendly.json
 *   npm run promote -- calendly           # adds it to the library
 *
 * Validates the guide, copies it to src/data/researched/<slug>.json, saves its logo in
 * public/logos/, and regenerates src/data/researched/index.ts. The guide keeps
 * generatedBy "agent", so its page still says it was researched by an agent.
 * Read it before promoting: the library is what developers will trust most.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { guides } from "../src/data/guides";
import { GuideDraftSchema } from "../src/server/schema";
import { findLogo } from "../src/server/logo";

const slug = process.argv[2];
if (!slug) {
  console.error("Usage: npm run promote -- <slug>   (the name of a file in .research/, without .json)");
  process.exit(1);
}

const Schema = GuideDraftSchema.extend({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  mark: z.string(),
  color: z.string(),
  lastChecked: z.string(),
  generatedBy: z.enum(["library", "agent"]),
  logo: z.string().optional(),
});

const guide = Schema.parse(JSON.parse(await readFile(`.research/${slug}.json`, "utf8")));
const dir = path.join(process.cwd(), "src/data/researched");
const already = guides.find((g) => g.slug === guide.slug);
if (already && already.generatedBy === "library") {
  console.error(`✗ "${guide.slug}" is already a hand-written library guide. Not replacing it.`);
  process.exit(1);
}

// Serve the logo from this site rather than linking to the provider's.
{
  // From the logo the research run found, or (older runs) from the app's website.
  const logo = await findLogo(guide.logo?.startsWith("https://") ? guide.logo : guide.website);
  const ext = ({ "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[
    logo?.contentType ?? ""
  ] ?? "ico";
  if (logo) {
    await writeFile(path.join(process.cwd(), `public/logos/${guide.slug}.${ext}`), Buffer.from(logo.bytes));
    guide.logo = `/logos/${guide.slug}.${ext}`;
  } else {
    delete guide.logo;
  }
}

await writeFile(path.join(dir, `${guide.slug}.json`), JSON.stringify(guide, null, 2) + "\n");

// Regenerate the index from every JSON file in the folder.
const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
const ident = (f: string) => "g_" + f.replace(/\.json$/, "").replace(/[^a-z0-9]/gi, "_");
await writeFile(
  path.join(dir, "index.ts"),
  [
    "// Written by scripts/promote.mts: agent-researched guides added to the library.",
    "// Don't edit by hand; run `npm run promote -- <slug>` to add one.",
    'import type { Guide } from "@/lib/types";',
    ...files.map((f) => `import ${ident(f)} from "./${f}";`),
    "",
    `export const researched: Guide[] = [${files.map((f) => `${ident(f)} as Guide`).join(", ")}];`,
    "",
  ].join("\n"),
);

const count = (k: string) => (JSON.stringify(guide).match(new RegExp(`"kind":"${k}"`, "g")) ?? []).length;
console.log(`✓ Added ${guide.name} to the library (src/data/researched/${guide.slug}.json)`);
console.log(`  Claims: ${count("tested")} tested, ${count("sourced")} from official docs, ${count("other")} from other sources, ${count("uncertain")} estimates`);
console.log(`  Logo: ${guide.logo ?? "none (initials)"}`);
console.log("  Before you ship it: read the guide, open its source links, and fix anything wrong in the JSON.");

