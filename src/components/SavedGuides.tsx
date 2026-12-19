"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { DIFFICULTY, difficultyRange } from "@/lib/meta";
import { parseSaved, removeSaved, savedSnapshot, subscribeSaved } from "@/lib/saved";
import { encodeGuide } from "@/lib/share";
import { AppLogo } from "./AppLogo";
import { Difficulty, Label } from "./ui";

/** Guides researched in this browser. Opening one goes to its share link, so the URL can be passed on. */
export function SavedGuides() {
  const raw = useSyncExternalStore(subscribeSaved, savedSnapshot, () => "{}");
  const guides = useMemo(() => parseSaved(raw), [raw]);
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  if (guides.length === 0) return null;

  return (
    <section className="pb-16">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <Label>Researched in this browser · {guides.length}</Label>
        <span className="text-xs text-neutral-500">Agent drafts, kept on this device only</span>
      </div>
      <ul className="grid gap-px overflow-hidden rounded-md border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((g) => {
          const { max } = difficultyRange(g);
          return (
            <li key={g.slug} className="flex items-center gap-3 bg-white px-4 py-3">
              <button
                onClick={async () => {
                  setOpening(g.slug);
                  router.push(`/shared#${await encodeGuide(g)}`);
                }}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <AppLogo guide={g} size={32} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{opening === g.slug ? "Opening…" : g.name}</span>
                  <span className="flex items-center gap-2 text-xs text-neutral-500">
                    <Difficulty value={max} showLabel={false} />
                    {DIFFICULTY[max].label} · researched {g.lastChecked}
                  </span>
                </span>
              </button>
              <button
                onClick={() => removeSaved(g.slug)}
                aria-label={`Remove ${g.name}`}
                title="Remove from this browser"
                className="text-neutral-400 transition hover:text-neutral-950"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
