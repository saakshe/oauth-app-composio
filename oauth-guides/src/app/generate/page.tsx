import { Suspense } from "react";
import { GenerateRun } from "@/components/GenerateRun";
import { SearchBar } from "@/components/SearchBar";
import { BackLink } from "@/components/ui";

export const metadata = { title: "Research an app" };

async function Generate({ searchParams }: { searchParams: PageProps<"/generate">["searchParams"] }) {
  const { app } = await searchParams;
  const name = typeof app === "string" ? app.trim() : "";

  if (!name) {
    return (
      <div className="mx-auto max-w-6xl px-6 pt-10 lg:px-10 [&>*]:max-w-3xl">
        <BackLink />
        <section className="pt-16">
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-5xl">
            Research any app.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-neutral-500">
            An agent checks whether it uses OAuth, finds the developer console and review rules, and writes a guide you
            can share.
          </p>
          <div className="mt-12">
            <SearchBar autoFocus />
          </div>
        </section>
      </div>
    );
  }

  return <GenerateRun key={name} app={name} />;
}

export default function GeneratePage({ searchParams }: PageProps<"/generate">) {
  return (
    <Suspense fallback={<div className="p-10 text-center text-neutral-400">Starting agent…</div>}>
      <Generate searchParams={searchParams} />
    </Suspense>
  );
}
