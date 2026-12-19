/*
 * Fetch logos for the library guides into public/logos/<slug>.<ext>, so the site
 * serves them itself. Run with: npm run logos   (re-run when adding a library guide)
 * Pass slug=url pairs to use a different page for a logo, e.g. gmail=https://www.google.com/gmail/about/
 */
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { guides } from "../src/data/guides";
import { findLogo } from "../src/server/logo";

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const overrides = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=", 2) as [string, string]));
const dir = path.join(process.cwd(), "public/logos");
await mkdir(dir, { recursive: true });

for (const g of guides) {
  if (process.argv.length > 2 && !overrides[g.slug]) continue;
  const site = overrides[g.slug] ?? g.website;
  const logo = await findLogo(site);
  if (!logo) {
    console.log(`✗ ${g.slug}: no logo found on ${site}`);
    continue;
  }
  const ext = EXT[logo.contentType] ?? "png";
  for (const f of await readdir(dir)) if (f.startsWith(`${g.slug}.`)) await rm(path.join(dir, f));
  await writeFile(path.join(dir, `${g.slug}.${ext}`), Buffer.from(logo.bytes));
  console.log(`✓ ${g.slug}: /logos/${g.slug}.${ext}  (${logo.bytes.byteLength} bytes, from ${logo.url})`);
}
