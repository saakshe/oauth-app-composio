import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { GuideView } from "@/components/GuideView";
import { getGuide, guides } from "@/data/guides";

export function generateStaticParams() {
  return guides.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const g = getGuide(slug);
  return g ? { title: `${g.name} OAuth setup`, description: g.tldr } : {};
}

async function Guide({ params }: { params: PageProps<"/guides/[slug]">["params"] }) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) notFound();
  return <GuideView guide={guide} />;
}

export default function GuidePage({ params }: PageProps<"/guides/[slug]">) {
  return (
    <Suspense fallback={<div className="p-10 text-center text-neutral-400">Loading guide…</div>}>
      <Guide params={params} />
    </Suspense>
  );
}
