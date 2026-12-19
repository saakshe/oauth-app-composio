"use client";

import { useState, useSyncExternalStore } from "react";
import { Label } from "@/components/ui";

const noop = () => () => {};
/** This site's origin, known only in the browser (the server renders a placeholder). */
const useOrigin = () => useSyncExternalStore(noop, () => window.location.origin, () => "https://this-site");

function CopyRow({ title, hint, text }: { title: string; hint: string; text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 1800);
  };
  return (
    <div className="px-5 py-4">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="font-medium">{title}</p>
          <p className="mt-0.5 text-sm text-neutral-500">{hint}</p>
        </div>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 rounded-md border border-neutral-200 px-3 py-1.5 text-sm transition hover:border-neutral-950"
        >
          {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
        </button>
      </div>
      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-neutral-100 px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-neutral-700">
        {text}
      </pre>
    </div>
  );
}

/** Home-page section: install the agent skill before any research starts. */
export function SkillInstall() {
  const origin = useOrigin();
  const url = `${origin}/skill.md`;
  return (
    <section id="skill" className="scroll-mt-8 pb-16">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <Label>Use it from your agent</Label>
        <a href="/skill.md" className="text-sm text-neutral-500 underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950">
          Read the skill
        </a>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-12">
        <div className="text-neutral-600">
          <p className="text-lg leading-relaxed text-neutral-950">
            Give your coding agent the OAuth setup skill, then just ask: “Set up Zoom OAuth for my app.”
          </p>
          <p className="mt-3 leading-relaxed">
            It works with or without a guide from this site. It researches the provider&apos;s docs, tells you the difficulty, your time and the
            approval wait, writes the OAuth code, redirect URIs, manifest and review drafts, and hands you the console steps with exact
            clicks. It keeps a checklist, never asks for secrets in chat, and asks before submitting anything.
          </p>
        </div>
        <div className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
          <CopyRow
            title="Claude Code"
            hint="Installs it as a skill for all your projects."
            text={`mkdir -p ~/.claude/skills/oauth-app-setup && curl -fsSL ${url} -o ~/.claude/skills/oauth-app-setup/SKILL.md`}
          />
          <CopyRow
            title="Any other agent"
            hint="ChatGPT, Cursor and others that can open web pages: paste this as your first message."
            text={`Read ${url} and follow it as your instructions. Then help me set up and get approval for my own OAuth app with <app name>.`}
          />
          <div className="flex items-baseline justify-between gap-4 px-5 py-4">
            <div>
              <p className="font-medium">Agent can&apos;t open links?</p>
              <p className="mt-0.5 text-sm text-neutral-500">Download the skill and attach the file to your chat instead.</p>
            </div>
            <a
              href="/skill.md"
              download="SKILL.md"
              className="shrink-0 rounded-md border border-neutral-200 px-3 py-1.5 text-sm transition hover:border-neutral-950"
            >
              Download
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
