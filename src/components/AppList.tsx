import Link from "next/link";
import type { Guide } from "@/lib/types";
import { DIFFICULTY, anyReview, difficultyRange } from "@/lib/meta";
import { Difficulty, Label } from "./ui";
import { AppLogo } from "./AppLogo";

/** Library guides as a grid of cards. */
export function AppList({ guides }: { guides: Guide[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {guides.map((g) => {
        const { min, max } = difficultyRange(g);
        const range =
          min === max ? DIFFICULTY[min].label : `${DIFFICULTY[min].label} to ${DIFFICULTY[max].label.toLowerCase()}`;
        const easiest = g.paths.find((p) => p.difficulty === min) ?? g.paths[0];
        const review = g.authType !== "oauth2" ? "None" : anyReview(g) ? "Depends on scopes" : "None";

        return (
          <li key={g.slug}>
            <Link
              href={`/guides/${g.slug}`}
              className="group flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-neutral-950"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <AppLogo guide={g} size={44} />
                  <div>
                    <Label>{g.category}</Label>
                    <h3 className="mt-1 text-xl font-semibold tracking-[-0.02em]">{g.name}</h3>
                  </div>
                </div>
                <span className="mt-1 text-neutral-300 transition group-hover:translate-x-0.5 group-hover:text-neutral-950">
                  →
                </span>
              </div>

              <p className="mb-5 mt-3 line-clamp-2 text-sm leading-relaxed text-neutral-600">{g.tldr}</p>

              <dl className="mt-auto grid grid-cols-2 gap-x-4 gap-y-3 border-t border-neutral-200 pt-4 text-sm">
                <div className="col-span-2">
                  <dt className="sr-only">Difficulty</dt>
                  <dd className="flex items-center gap-2">
                    <Difficulty value={max} showLabel={false} />
                    <span>{range}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Your time</dt>
                  <dd className="mt-0.5">{easiest.handsOnTime.label}</dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Review</dt>
                  <dd className="mt-0.5">{review}</dd>
                </div>
              </dl>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
