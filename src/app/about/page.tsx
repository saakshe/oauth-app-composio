import { BackLink, Label } from "@/components/ui";
import { EvidenceDot } from "@/components/ui";
import { EVIDENCE } from "@/lib/meta";
import type { EvidenceKind } from "@/lib/types";

export const metadata = { title: "How it works" };

export default function About() {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-28 pt-10 lg:px-10 [&>*]:max-w-2xl">
      <BackLink />
      <h1 className="mt-16 text-4xl font-semibold tracking-[-0.03em]">How it works</h1>

      <div className="mt-10 space-y-5 text-lg leading-relaxed text-neutral-600">
        <p>
          When your user clicks “Connect Gmail”, the consent screen belongs to an OAuth app someone registered with
          Google. You can borrow a managed one or register your own. Registering your own can take an hour or six weeks,
          depending on the provider and the scopes you ask for.
        </p>
        <p>
          Each guide shows whether you need one at all, how hard it is for your scopes, your time and the approval wait
          separately, the steps with who does each, and what could block you.
        </p>
      </div>

      <div className="mt-14">
        <Label>Evidence labels</Label>
        <dl className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200">
          {Object.entries(EVIDENCE).filter(([k]) => k !== "tested").map(([k, e]) => (
            <div key={k} className="grid grid-cols-[140px_1fr] items-baseline py-4">
              <dt>
                <span className="inline-flex items-baseline gap-2 text-sm font-medium">
                  <EvidenceDot kind={k as EvidenceKind} />
                  {e.label}
                </span>
              </dt>
              <dd className="text-neutral-600">{e.help}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
