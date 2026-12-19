// Runs the research pipeline from the terminal, without the web app:
//   npm run research -- zoom.us
//   npm run research -- zoom.us --use read --stores no
// Prints the activity log and saves the guide to .research/<slug>.json
import { mkdir, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { advance, isWaiting, newRun, usage, type Intake } from "@/server/pipeline";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const input = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")).join(" ");
if (!input) {
  console.error("Usage: npm run research -- <app name or domain> [--use read|write|both] [--stores yes|no]");
  process.exit(1);
}
const use = flag("use") as Intake["use"] | undefined;
const intake: Intake | undefined = use ? { use, storesData: flag("stores") === "yes" } : undefined;

let run = newRun(input, intake);
const started = Date.now();
while (run.step !== "done" && run.step !== "error") {
  const t = Date.now();
  const res = await advance(run);
  run = res.run;
  for (const ev of res.events) {
    if (ev.type === "phase") console.log(`\n› ${ev.label}`);
    else if (ev.type === "log") console.log(`  ${ev.text}${ev.url ? `  (${ev.url})` : ""}`);
    else if (ev.type === "finding") console.log(`  ! [${ev.kind}] ${ev.text}`);
    else if (ev.type === "error") console.log(`  ✗ ${ev.message}`);
    else if (ev.type === "question") console.log(`\n? ${ev.text}\n  (${ev.why})\n${ev.options.map((o, i) => `  ${i + 1}. ${o}`).join("\n")}`);
  }
  console.log(`  [${((Date.now() - t) / 1000).toFixed(1)}s]`);
  if (isWaiting(run)) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const a = await rl.question("  Your answer (number or text): ");
    rl.close();
    const n = Number(a);
    run = { ...run, answer: run.question!.options[n - 1] ?? a };
  }
  if (res.guide) {
    await mkdir(".research", { recursive: true });
    const file = `.research/${res.guide.slug}.json`;
    await writeFile(file, JSON.stringify(res.guide, null, 2));
    const ev = JSON.stringify(res.guide).match(/"kind":"(tested|sourced|other|uncertain)"/g) ?? [];
    const count = (k: string) => ev.filter((e) => e.includes(k)).length;
    console.log(`\nSaved ${file}`);
    console.log(`${res.guide.paths.length} path(s), claims: ${count("tested")} tested, ${count("sourced")} official docs, ${count("other")} other source, ${count("uncertain")} estimates`);
  }
}
console.log(`\n${usage.calls} Gemini calls (${usage.webCalls} reading web pages), ${((Date.now() - started) / 1000).toFixed(0)}s total`);
