"use client";

// How a voice should deliver the words: mood, how freely it performs, and pace.
// Shared by the ad generator's voice chooser and the Studio's Replace panel.

import { cn } from "@/lib/utils";

export interface Delivery {
  mood: string;
  /** steadiness sent to the voice engine: 1 = holds the voice and accent tightest, 0.75 = balanced, 0.5 = looser */
  expressiveness: number;
  /** 1 = normal pace */
  speed: number;
}

export const DEFAULT_DELIVERY: Delivery = { mood: "natural", expressiveness: 0.75, speed: 1 };

const MOODS: { key: string; label: string; direction: string }[] = [
  { key: "natural", label: "Natural", direction: "" },
  { key: "animated", label: "More animated", direction: "[lively, animated]" },
  { key: "excited", label: "Excited", direction: "[excited]" },
  { key: "warm", label: "Warm", direction: "[warmly]" },
  { key: "calm", label: "Calm, unhurried", direction: "[calm, unhurried]" },
  { key: "confident", label: "Confident", direction: "[confident, assured]" },
  { key: "cheeky", label: "Cheeky", direction: "[playful, cheeky]" },
  { key: "urgent", label: "Urgent", direction: "[urgent]" },
  { key: "intimate", label: "Close and quiet", direction: "[softly, intimate]" },
];

// Listening tests (Dec 2026): at looser settings the same voice gives a different strength of
// regional accent on every take. Steadier settings hold it.
const FREEDOM: { value: number; label: string; hint: string }[] = [
  { value: 1, label: "Holds the accent", hint: "Steadiest. The voice and its accent stay put from take to take" },
  { value: 0.75, label: "Balanced", hint: "A little more colour, accent still held" },
  { value: 0.5, label: "Looser", hint: "More varied, but a regional accent can soften or wander between takes" },
];

/** Turn a delivery choice into the text and settings sent to the voice engine. */
export function applyDelivery(text: string, d: Delivery): { text: string; settings: { stability: number; speed?: number } } {
  const direction = MOODS.find((m) => m.key === d.mood)?.direction ?? "";
  return {
    text: direction ? `${direction} ${text}` : text,
    // Pace is steered by the delivery direction (for example "Calm, unhurried"): the engine has no speed control.
    settings: { stability: d.expressiveness },
  };
}

export function deliveryKey(d: Delivery): string {
  return `${d.mood}|${d.expressiveness}|${d.speed}`;
}

export function DeliveryControls({ value, onChange }: { value: Delivery; onChange: (d: Delivery) => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-bg-deep p-3">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 w-16 text-[10px] font-bold uppercase tracking-wider text-text-muted">Delivery</span>
        {MOODS.map((m) => (
          <button
            key={m.key}
            onClick={() => onChange({ ...value, mood: m.key })}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-[11px]",
              value.mood === m.key ? "border-accent bg-accent/15 text-accent" : "border-border text-text-muted hover:border-accent hover:text-accent"
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-1">
          <span className="mr-1 w-16 text-[10px] font-bold uppercase tracking-wider text-text-muted">Steadiness</span>
          <div className="flex rounded-lg border border-border p-0.5">
            {FREEDOM.map((f) => (
              <button
                key={f.value}
                onClick={() => onChange({ ...value, expressiveness: f.value })}
                title={f.hint}
                className={cn("rounded-md px-2.5 py-0.5 text-[11px]", value.expressiveness === f.value ? "bg-accent text-bg" : "text-text-muted hover:text-text")}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
