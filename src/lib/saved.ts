import type { Guide } from "./types";

/*
 * Guides researched in this browser, kept in localStorage (there is no database).
 * Written when a research run finishes; listed on the home page.
 */

export const SAVED_KEY = "generated-guides";
const listeners = new Set<() => void>();

export function subscribeSaved(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/** The raw stored string: stable between calls, so it works as a useSyncExternalStore snapshot. */
export const savedSnapshot = () => localStorage.getItem(SAVED_KEY) ?? "{}";

export function parseSaved(raw: string): Guide[] {
  try {
    const saved = JSON.parse(raw) as Record<string, Guide>;
    return Object.values(saved)
      .filter((g) => g && typeof g.name === "string" && Array.isArray(g.paths) && g.paths.length > 0)
      .sort((a, b) => (b.lastChecked ?? "").localeCompare(a.lastChecked ?? ""));
  } catch {
    return [];
  }
}

function write(update: (saved: Record<string, Guide>) => void) {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "{}") as Record<string, Guide>;
    update(saved);
    localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    listeners.forEach((l) => l());
  } catch {
    // Storage full or disabled: the guide still shows on the page that made it.
  }
}

export const saveGuide = (guide: Guide) => write((s) => void (s[guide.slug] = guide));
export const removeSaved = (slug: string) => write((s) => void delete s[slug]);
