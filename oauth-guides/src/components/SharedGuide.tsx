"use client";

import { useEffect, useState } from "react";
import { decodeGuide } from "@/lib/share";
import type { Guide } from "@/lib/types";
import { GuideView } from "./GuideView";
import { BackLink } from "./ui";

type State = { status: "loading" } | { status: "ok"; guide: Guide } | { status: "error"; message: string };

/** Reads the guide from the URL fragment, which the server never sees. */
export function SharedGuide() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let live = true;
    const load = () => {
      const hash = window.location.hash;
      if (!hash) {
        setState({ status: "error", message: "This link doesn't contain a guide." });
        return;
      }
      decodeGuide(hash).then(
        (guide) => live && setState({ status: "ok", guide }),
        (e: unknown) => live && setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't open this link." }),
      );
    };
    load();
    window.addEventListener("hashchange", load);
    return () => {
      live = false;
      window.removeEventListener("hashchange", load);
    };
  }, []);

  if (state.status === "loading") return <div className="p-10 text-center text-neutral-400">Opening guide…</div>;

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-6xl px-6 pb-28 pt-10 lg:px-10 [&>*]:max-w-3xl">
        <BackLink />
        <h1 className="mt-16 text-3xl font-semibold tracking-[-0.03em]">Couldn’t open this guide</h1>
        <p className="mt-4 text-neutral-600">{state.message}</p>
      </div>
    );
  }

  const { guide } = state;
  return (
    <div className="rise">
      <GuideView
        guide={guide}
        researchAgainHref={`/generate?app=${encodeURIComponent(guide.website || guide.name)}`}
      />
    </div>
  );
}
