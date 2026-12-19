import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";

/*
 * GET /skill.md: the agent skill in skills/oauth-app-setup/SKILL.md, so any agent
 * can fetch it by URL. Cached, so it is read at build time; next.config.ts also
 * ships the file with the server in case the cache is rebuilt.
 */
export async function GET() {
  return new Response(await readSkill(), { headers: { "content-type": "text/markdown; charset=utf-8" } });
}

async function readSkill(): Promise<string> {
  "use cache";
  cacheLife("max");
  return readFile(path.join(process.cwd(), "skills/oauth-app-setup/SKILL.md"), "utf8");
}
