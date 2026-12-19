"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentEvent } from "@/lib/agent-events";
import type { Intake, Run } from "@/server/pipeline";
import { searchGuides } from "@/data/guides";
import type { Guide } from "@/lib/types";
import { shareUrl } from "@/lib/share";
import { saveGuide } from "@/lib/saved";
import { GuideView } from "./GuideView";
import { BackLink, Label } from "./ui";

type Phase = { id: string; label: string; logs: Extract<AgentEvent, { type: "log" | "finding" }>[] };

type Question = NonNullable<Run["question"]>;

export function GenerateRun({ app }: { app: string }) {
  const [phases, setPhases] = useState<Phase[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [runId, setRunId] = useState(0);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const startedAt = useRef(0);
  const libraryMatch = searchGuides(app)[0];
  // Each start gets a token; a newer start (or unmount) makes older loops stop.
  const token = useRef(0);
  const current = useRef<Run | null>(null);
  // What the developer's product does with the app. null = not asked yet; undefined = "not sure".
  const [intake, setIntake] = useState<Intake | undefined | null>(null);
  const [storesData, setStoresData] = useState(false);

  const onEvent = useCallback((ev: AgentEvent) => {
    if (ev.type === "phase") setPhases((p) => [...p, { id: ev.id, label: ev.label, logs: [] }]);
    else if (ev.type === "log" || ev.type === "finding")
      setPhases((p) => p.map((ph) => (ph.id === ev.phaseId ? { ...ph, logs: [...ph.logs, ev] } : ph)));
    else if (ev.type === "done") {
      setElapsed(Math.round((Date.now() - startedAt.current) / 1000));
      setGuide(ev.guide);
      saveGuide(ev.guide);
    } else if (ev.type === "error") setError(ev.message);
  }, []);

  /** Call the step endpoint until the run finishes, fails or asks a question. */
  const drive = useCallback(
    async (start: Run, my: number) => {
      let run = start;
      try {
        while (run.step !== "done" && run.step !== "error") {
          const res = await fetch("/api/research/step", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ run }),
          });
          if (token.current !== my) return;
          if (!res.ok) throw new Error(res.status === 504 ? "A step took too long. Try again." : `Server error (${res.status})`);
          const data = (await res.json()) as { run: Run; events: AgentEvent[] };
          if (token.current !== my) return;
          data.events.forEach(onEvent);
          run = data.run;
          current.current = run;
          if (run.question && !run.answer) {
            setQuestion(run.question);
            return;
          }
        }
      } catch (e) {
        if (token.current === my) setError(e instanceof Error ? e.message : "The research stopped unexpectedly.");
      }
    },
    [onEvent],
  );

  useEffect(() => {
    if (intake === null) return; // waiting for the "what will you do with it" answer
    const tokens = token;
    const my = ++tokens.current;
    startedAt.current = Date.now();
    void drive({ input: app, step: "identify", intake }, my);
    return () => {
      tokens.current++;
    };
  }, [app, runId, drive, intake]);

  const answer = (option: string) => {
    if (!current.current) return;
    setQuestion(null);
    void drive({ ...current.current, answer: option }, token.current);
  };

  const running = !guide && !error && !question;

  const restart = () => {
    setPhases([]);
    setGuide(null);
    setError(null);
    setQuestion(null);
    setElapsed(null);
    setRunId((r) => r + 1);
  };

  /** The research log: live while running, folded away once the guide is ready. */
  const logList = (
    <ol className="space-y-4">
      {STEPS.map((step) => {
        const ph = phases.find((p) => p.id === step.id);
        const idx = phases.findIndex((p) => p.id === step.id);
        const state = !ph
          ? guide || (phases.length > 0 && STEPS.findIndex((s) => s.id === phases[phases.length - 1].id) > STEPS.indexOf(step))
            ? "skipped"
            : "pending"
          : running && idx === phases.length - 1
            ? "current"
            : error && idx === phases.length - 1
              ? "failed"
              : "done";
        return (
          <li key={step.id} className={`grid grid-cols-[20px_1fr] gap-3 ${state === "pending" || state === "skipped" ? "text-neutral-400" : ""}`}>
            <span className={`mt-0.5 font-mono text-sm ${state === "current" ? "blink" : ""}`} aria-hidden>
              {state === "done" ? "✓" : state === "current" ? "›" : state === "failed" ? "✗" : state === "skipped" ? "–" : "○"}
            </span>
            <div className="min-w-0">
              <div className={state === "current" ? "font-medium text-neutral-950" : ""}>
                {step.label}
                {state === "skipped" && <span className="ml-2 text-xs">skipped</span>}
              </div>
              {ph && ph.logs.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-sm text-neutral-500">
                  {ph.logs.map((l, j) => (
                    <li key={j} className={`rise break-words ${l.type === "finding" ? "text-neutral-800" : ""}`}>
                      {l.type === "finding" ? "! " : ""}
                      {l.text}
                      {l.type === "log" && l.url && (
                        <a href={l.url} target="_blank" rel="noreferrer" className="ml-1 underline underline-offset-2">
                          ↗
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );

  if (guide) {
    const pagesRead = phases.find((p) => p.id === "research")?.logs.filter((l) => l.type === "log").length ?? 0;
    return (
      <div className="rise">
        <GuideView
          guide={guide}
          getShareUrl={() => shareUrl(guide)}
          notice={
            <>
              Draft from research{pagesRead ? ` of ${pagesRead} official page${pagesRead === 1 ? "" : "s"}` : ""}. Saved in
              this browser; “Copy link” gives a link anyone can open.{" "}
              <button onClick={restart} className="underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950">
                Research again
              </button>
            </>
          }
          footer={
            <details className="group mt-10 rounded-md border border-neutral-200">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm">
                <span className="font-medium">How we researched this</span>
                <span className="text-neutral-500">
                  {pagesRead} pages read{elapsed ? ` · ${elapsed}s` : ""} <span className="ml-1 inline-block transition group-open:rotate-90">›</span>
                </span>
              </summary>
              <div className="border-t border-neutral-200 px-5 py-5">{logList}</div>
            </details>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 pb-28 pt-10 lg:px-10 [&>*]:max-w-3xl">
      <BackLink />
      <header className="mt-14">
        <Label>{intake === null ? "Before we start" : question ? "Waiting for you" : error ? "Research stopped" : "Researching"}</Label>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{app}</h1>
        <p className="mt-4 text-neutral-600">
          Reading the official docs, checking endpoints and Composio, and looking for developer reports on review time.
          Usually 1–2 minutes.
        </p>
        {libraryMatch && (
          <p className="mt-3 text-sm text-neutral-600">
            {libraryMatch.name} is already in the library.{" "}
            <Link href={`/guides/${libraryMatch.slug}`} className="underline decoration-neutral-300 underline-offset-[3px] hover:decoration-neutral-950">
              Open the checked guide
            </Link>
          </p>
        )}
      </header>

      {intake === null && (
        <div className="rise mt-10 rounded-md border border-neutral-950 px-5 py-5">
          <p className="font-medium">What will your product do with {app}?</p>
          <p className="mt-1 text-sm text-neutral-500">
            Reading data often needs stricter scopes and a longer review than writing or posting, so the guide puts your
            path first.
          </p>
          <label className="mt-4 flex items-center gap-2 text-sm text-neutral-600">
            <input type="checkbox" checked={storesData} onChange={(e) => setStoresData(e.target.checked)} />
            My servers store the data we fetch (some providers then require a security assessment)
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                ["read", "Read data"],
                ["write", "Write or post"],
                ["both", "Both"],
              ] as const
            ).map(([use, label]) => (
              <button
                key={use}
                onClick={() => setIntake({ use, storesData })}
                className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm hover:border-neutral-950"
              >
                {label}
              </button>
            ))}
            <button onClick={() => setIntake(undefined)} className="px-3 py-1.5 text-sm text-neutral-500 hover:text-neutral-950">
              Not sure, cover both
            </button>
          </div>
        </div>
      )}

      {question && (
        <div className="rise mt-10 rounded-md border border-neutral-950 px-5 py-5">
          <p className="font-medium">{question.text}</p>
          <p className="mt-1 text-sm text-neutral-500">{question.why}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {question.options.map((o) => (
              <button key={o} onClick={() => answer(o)} className="rounded-md border border-neutral-200 px-3 py-1.5 text-sm hover:border-neutral-950">
                {o}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rise mt-10 flex flex-wrap items-center justify-between gap-4 rounded-md border border-neutral-950 px-5 py-4">
          <p>{error}</p>
          <button onClick={restart} className="rounded-md bg-neutral-950 px-3 py-1.5 text-sm text-white">
            Try again
          </button>
        </div>
      )}

      <div className="mt-10">{logList}</div>
    </div>
  );
}

const STEPS = [
  { id: "identify", label: "What it is and how it signs in" },
  { id: "research", label: "Reading the official docs" },
  { id: "verify", label: "Testing endpoints and checking Composio" },
  { id: "community", label: "Developer reports on review time" },
  { id: "write", label: "Writing the guide" },
];
