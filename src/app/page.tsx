import Link from "next/link";
import { SearchBar } from "@/components/SearchBar";
import { AppList } from "@/components/AppList";
import { SavedGuides } from "@/components/SavedGuides";
import { SkillInstall } from "@/components/SkillInstall";
import { Label } from "@/components/ui";
import { guides } from "@/data/guides";

const HOW = [
  ["Look it up", "Pick an app below, or search any app or website. If it isn't in the library, an agent researches it live from the provider's official docs."],
  ["Know what you're in for", "Difficulty for the scopes you need, your hands-on time, the approval wait, and what could block you, each with its source."],
  ["Hand it to an agent", "Copy the guide into Claude, ChatGPT or a coding agent. It does the agent steps and tells you exactly what's left for you."],
] as const;

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-6 lg:px-10">
      <section className="grid gap-12 pb-16 pt-24 sm:pt-32 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-end lg:gap-20">
        <div>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-5xl lg:text-6xl">
            What it takes to get your OAuth app approved.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-neutral-500">
            Steps, effort and the approval wait for each provider, and what an agent can do for you.
          </p>
          <div className="mt-12">
            <SearchBar autoFocus />
          </div>
        </div>

        <ol className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
          {HOW.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[28px_1fr] gap-3 px-5 py-4">
              <span className="pt-px font-mono text-xs text-neutral-400">0{i + 1}</span>
              <div>
                <p className="font-medium">{title}</p>
                <p className="mt-1 text-sm leading-relaxed text-neutral-600">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <SavedGuides />

      <section className="pb-24">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <Label>Library · {guides.length} apps</Label>
          <Link href="/about" className="text-sm text-neutral-500 underline decoration-neutral-300 underline-offset-[3px] hover:text-neutral-950">
            How guides are checked
          </Link>
        </div>
        <AppList guides={guides} />
      </section>

      <SkillInstall />

    </div>
  );
}
