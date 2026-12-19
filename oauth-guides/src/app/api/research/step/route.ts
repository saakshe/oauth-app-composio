import { advance, RunSchema } from "@/server/pipeline";

/*
 * POST /api/research/step  { run }  →  { run, events }
 * Does one step of a research run. The browser keeps the run and calls this until
 * run.step is "done" or "error", or the run is waiting on a question. Nothing is
 * stored on the server.
 */

// The slowest step (writing the guide) takes about a minute; leave headroom.
export const maxDuration = 300;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = RunSchema.safeParse((body as { run?: unknown })?.run);
  if (!parsed.success) return Response.json({ error: "Invalid run" }, { status: 400 });

  const { run, events } = await advance(parsed.data);
  return Response.json({ run, events });
}
