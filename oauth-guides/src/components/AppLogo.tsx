"use client";

import { useState } from "react";
import type { Guide } from "@/lib/types";

/**
 * The app's logo on a white tile (white in dark mode too, so dark logos stay visible).
 * Falls back to the app's initials if there's no logo or it fails to load.
 */
export function AppLogo({ guide, size = 40 }: { guide: Pick<Guide, "name" | "mark" | "color" | "logo">; size?: number }) {
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size };
  if (!guide.logo || failed) {
    return (
      <span
        aria-hidden
        style={{ ...box, background: guide.color, fontSize: size * 0.38 }}
        className="inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-[#fff]"
      >
        {guide.mark}
      </span>
    );
  }
  return (
    <span
      style={{ ...box, background: "#fff", padding: Math.round(size * 0.14) }}
      className="inline-flex shrink-0 items-center justify-center rounded-lg border border-neutral-200"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- small icons from many hosts; no optimisation needed */}
      <img
        src={guide.logo}
        alt={`${guide.name} logo`}
        className="h-full w-full object-contain"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
