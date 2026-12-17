// Demo locale — which market the demo data, voices and currency are shown for.
//
// The demo datasets (sales pipeline, reps, calendar, voice rosters) are plain
// module-level arrays that a dozen components import directly. Rather than
// thread a station through every one of them, the signed-in client decides the
// locale and each dataset swaps its contents in place.
//
// Client-side only: the server never calls setDemoLocale. API routes that need
// to know the market work it out from the station with localeForStation().

import { CLIENTS } from "@/lib/clients";

export type DemoLocale = "ie" | "uk";

/** Clients whose stations are in the United Kingdom. */
const UK_CLIENT_IDS = new Set<string>(["nation-broadcasting"]);

let current: DemoLocale = "ie";
const listeners: Array<(locale: DemoLocale) => void> = [];

export function getDemoLocale(): DemoLocale {
  return current;
}

/** Currency symbol for the current demo market. */
export function CUR(): string {
  return current === "uk" ? "£" : "€";
}

/** Register a dataset swap. Runs at once if the locale has already moved off the default. */
export function onDemoLocale(fn: (locale: DemoLocale) => void): void {
  listeners.push(fn);
  if (current !== "ie") fn(current);
}

export function setDemoLocale(locale: DemoLocale): void {
  if (locale === current) return;
  current = locale;
  for (const fn of listeners) fn(locale);
}

export function localeForClientId(clientId: string | undefined | null): DemoLocale {
  return clientId && UK_CLIENT_IDS.has(clientId) ? "uk" : "ie";
}

export function localeForStation(stationSlug: string | undefined | null): DemoLocale {
  if (!stationSlug) return "ie";
  if (stationSlug.startsWith("demo-")) return "uk"; // the made-up station in the walkthrough
  const owner = CLIENTS.find((c) => c.stations.some((s) => s.slug === stationSlug));
  return localeForClientId(owner?.id);
}

/** Replace the contents of an array or plain object without changing its identity. */
export function swapInPlace<T extends object>(target: T, source: T): void {
  if (Array.isArray(target) && Array.isArray(source)) {
    target.length = 0;
    target.push(...source);
    return;
  }
  for (const key of Object.keys(target)) delete (target as Record<string, unknown>)[key];
  Object.assign(target, source);
}
