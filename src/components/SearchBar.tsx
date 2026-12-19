"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { searchGuides } from "@/data/guides";
import { Difficulty } from "./ui";
import { AppLogo } from "./AppLogo";
import { difficultyRange } from "@/lib/meta";

export function SearchBar({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(() => searchGuides(q).slice(0, 6), [q]);

  // Library matches first, then always "generate a guide" for what was typed.
  const options = q.trim()
    ? [
        ...results.map((g) => ({ kind: "guide" as const, href: `/guides/${g.slug}`, guide: g })),
        { kind: "generate" as const, href: `/generate?app=${encodeURIComponent(q.trim())}` },
      ]
    : [];

  function go(i: number) {
    const o = options[i];
    if (o) router.push(o.href);
  }

  return (
    <div className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(active);
        }}
        className="flex items-center border-b border-neutral-950 pb-2"
      >
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Escape") {
              setQ("");
            }
          }}
          placeholder="Search an app or paste its website"
          aria-label="Search apps"
          className="min-w-0 flex-1 bg-transparent py-2 text-xl outline-none placeholder:text-neutral-400"
        />
        <button
          type="submit"
          disabled={!q.trim()}
          className="font-mono text-xs uppercase tracking-wider text-neutral-950 transition disabled:text-neutral-300"
        >
          Enter ↵
        </button>
      </form>

      {options.length > 0 && (
        <ul className="rise absolute z-20 mt-3 w-full overflow-hidden rounded-md border border-neutral-200 bg-white shadow-[0_8px_30px_rgba(0,0,0,0.06)]">
          {options.map((o, i) => (
            <li key={o.href}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(i)}
                className={`flex w-full items-center gap-4 px-4 py-3 text-left transition ${
                  i === active ? "bg-neutral-100" : ""
                } ${o.kind === "generate" && results.length ? "border-t border-neutral-200" : ""}`}
              >
                {o.kind === "guide" ? (
                  <>
                    <AppLogo guide={o.guide} size={28} />
                    <span className="flex-1">{o.guide.name}</span>
                    <Difficulty value={difficultyRange(o.guide).max} />
                  </>
                ) : (
                  <>
                    <span className="flex-1">
                      Research “{q.trim()}”
                      <span className="block text-sm text-neutral-500">
                        {results.length ? "Not the one? " : "Not in the library. "}An agent will write a guide for it live.
                      </span>
                    </span>
                    <span className="font-mono text-xs text-neutral-400">↵</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
