import Link from "next/link";
import type { Actor, Difficulty, Evidence } from "@/lib/types";
import { ACTOR, DIFFICULTY, EVIDENCE } from "@/lib/meta";

/** Three-segment meter plus label. Monochrome: filled segments show how hard. */
export function Difficulty({
  value,
  showLabel = true,
}: {
  value: Difficulty;
  showLabel?: boolean;
}) {
  const d = DIFFICULTY[value];
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-1 rounded-[1px] ${i <= d.level ? "bg-neutral-950" : "bg-neutral-200"}`}
          />
        ))}
      </span>
      {showLabel && <span className="text-sm">{d.label}</span>}
    </span>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-neutral-500">
      {children}
    </div>
  );
}

/** Dot used for evidence everywhere: grey = official docs, light ring = other source, hollow = estimate. */
export function EvidenceDot({ kind }: { kind: Evidence["kind"] }) {
  const cls =
    kind === "tested" || kind === "sourced"
      ? "bg-neutral-500"
      : kind === "other"
        ? "border border-neutral-500 bg-neutral-200"
        : "border border-neutral-400 bg-transparent";
  return (
    <span
      aria-hidden
      className={`inline-block h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full ${cls}`}
    />
  );
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Source";
  }
}

/** One quiet line saying where a claim comes from. */
export function EvidenceTag({ evidence }: { evidence: Evidence }) {
  const e = EVIDENCE[evidence.kind];
  const lead =
    evidence.kind === "uncertain"
      ? "Estimate"
      : evidence.kind === "other"
        ? "Not official"
        : null;
  return (
    <span
      title={e.help}
      className="inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-xs leading-relaxed text-neutral-500"
    >
      <EvidenceDot kind={evidence.kind} />
      {lead && <span className="text-neutral-700">{lead}</span>}
      {evidence.sourceUrl && (
        <>
          {lead && <span aria-hidden>·</span>}
          <a
            href={evidence.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950 hover:decoration-neutral-950"
          >
            {evidence.sourceLabel ?? hostLabel(evidence.sourceUrl)}
          </a>
        </>
      )}
      {evidence.note && (
        <>
          <span aria-hidden>·</span>
          <span>{evidence.note}</span>
        </>
      )}
    </span>
  );
}

export function ActorTag({ actor }: { actor: Actor }) {
  return (
    <span
      className={`rounded-full px-2 py-px text-xs ${
        actor === "you"
          ? "bg-neutral-100 font-medium text-neutral-950"
          : "border border-neutral-200 text-neutral-500"
      }`}
    >
      {ACTOR[actor].label}
    </span>
  );
}

export function BackLink({
  href = "/",
  children = "All apps",
}: {
  href?: string;
  children?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="text-sm text-neutral-500 transition hover:text-neutral-950"
    >
      ← {children}
    </Link>
  );
}
