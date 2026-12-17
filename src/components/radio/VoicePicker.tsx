"use client";

// Voice chooser for the ad generator: hear any voice read a test line before choosing it,
// from the recommended roster or the whole voice library.

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Play, Search, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DeliveryControls, applyDelivery, deliveryKey, type Delivery } from "./Delivery";

export interface PickerVoice {
  id: string;
  name: string;
  description: string;
  gender: string;
  accent?: string;
  age?: string;
}

type Scope = "recommended" | "all";
type Gender = "all" | "female" | "male";

export function VoicePicker({
  roster,
  value,
  onChange,
  sampleLine,
  delivery,
  onDeliveryChange,
  label,
  note,
  hideDelivery,
}: {
  roster: PickerVoice[];
  value: string;
  onChange: (voice: PickerVoice) => void;
  sampleLine: string;
  delivery: Delivery;
  onDeliveryChange: (d: Delivery) => void;
  label?: string;        // heading, e.g. a character's name
  note?: string;         // small text beside the heading
  hideDelivery?: boolean; // conversations take their delivery from the script
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("recommended");
  const [gender, setGender] = useState<Gender>("all");
  const [query, setQuery] = useState("");
  const [line, setLine] = useState(sampleLine);
  const [lineEdited, setLineEdited] = useState(false);
  const [library, setLibrary] = useState<PickerVoice[] | null>(null);
  const [libraryErr, setLibraryErr] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const cache = useRef<Map<string, string>>(new Map());
  const audio = useRef<HTMLAudioElement | null>(null);

  const current = roster.find((v) => v.id === value) ?? library?.find((v) => v.id === value);

  // Load the voice library when the panel first opens: it carries each voice's own description.
  useEffect(() => {
    if (!open || library) return;
    let cancelled = false;
    fetch("/api/audio/voices")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const list: PickerVoice[] = (d.voices ?? []).map(
          (v: { id: string; name: string; description?: string; gender?: string; accent?: string; age?: string }) => ({
            id: v.id,
            name: v.name,
            description: v.description ?? "",
            gender: (v.gender ?? "").toLowerCase(),
            accent: v.accent ?? "",
            age: v.age ?? "",
          })
        );
        setLibrary(list);
      })
      .catch(() => !cancelled && setLibraryErr("Couldn't load the full voice library. Try again in a moment."));
    return () => {
      cancelled = true;
    };
  }, [open, library]);

  useEffect(() => () => audio.current?.pause(), []);

  // Follow the suggested line (for example the script, once written) until the user types their own.
  useEffect(() => {
    if (!lineEdited) setLine(sampleLine);
  }, [sampleLine, lineEdited]);

  // Each voice's own published description, where the library has one.
  const details = useMemo(() => new Map((library ?? []).map((v) => [v.id, v])), [library]);
  const describe = (v: PickerVoice) => details.get(v.id)?.description || v.description;
  const profile = (v: PickerVoice) => {
    const d = details.get(v.id) ?? v;
    return [d.accent, d.age, d.gender].filter(Boolean).join(" · ").replace(/_/g, " ");
  };

  const voices = useMemo(() => {
    const source = scope === "recommended" ? roster : library ?? [];
    const q = query.trim().toLowerCase();
    return source.filter(
      (v) =>
        (gender === "all" || v.gender === gender) &&
        (!q || `${v.name} ${v.description} ${v.accent ?? ""}`.toLowerCase().includes(q))
    );
  }, [scope, roster, library, gender, query]);

  function stop() {
    audio.current?.pause();
    audio.current = null;
    setPlayingId(null);
  }

  async function preview(v: PickerVoice) {
    if (playingId === v.id) return stop();
    stop();
    const text = line.trim();
    if (!text) {
      setErr("Type a test line for the voices to read.");
      return;
    }
    setErr("");
    const spoken = applyDelivery(text, delivery);
    const key = `${v.id}::${deliveryKey(delivery)}::${text}`;
    let url = cache.current.get(key);
    if (!url) {
      setBusy(v.id);
      try {
        const res = await fetch("/api/audio/voice-generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: spoken.text, voiceId: v.id, settings: spoken.settings }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.url) throw new Error(data.error || "Couldn't play that voice. Try again.");
        url = data.url as string;
        cache.current.set(key, url);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't play that voice. Try again.");
        setBusy(null);
        return;
      }
      setBusy(null);
    }
    const a = new Audio(url);
    audio.current = a;
    setPlayingId(v.id);
    a.onended = () => setPlayingId((p) => (p === v.id ? null : p));
    a.play().catch(() => setPlayingId(null));
  }

  return (
    <div>
      <label className="mb-2 block text-sm font-medium text-text">
        <Volume2 size={14} className="mr-1.5 inline text-accent" />
        {label || "Voice"}
        {note && <span className="ml-2 text-xs font-normal text-text-muted">{note}</span>}
      </label>

      <div className="flex items-stretch gap-2">
        <button
          onClick={() => setOpen(!open)}
          className="flex flex-1 items-center justify-between rounded-lg border border-border bg-bg-input px-4 py-3 text-sm text-text transition-colors hover:border-border-hover"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-text">{current?.name || "Select voice..."}</span>
            <span className="truncate text-xs text-text-muted">{current ? describe(current) : ""}</span>
          </span>
          <span className="ml-3 flex shrink-0 items-center gap-1 text-xs text-accent">
            {open ? "Done" : "Listen and choose"}
            <ChevronDown size={16} className={cn("text-text-muted transition-transform", open && "rotate-180")} />
          </span>
        </button>
        {current && (
          <button
            onClick={() => void preview(current)}
            disabled={busy !== null && busy !== current.id}
            className="flex items-center gap-1.5 rounded-lg border border-accent/40 px-4 text-xs font-medium text-accent hover:bg-accent/5 disabled:opacity-50"
            title="Hear the chosen voice read the test line"
          >
            {busy === current.id ? <Loader2 size={14} className="animate-spin" /> : playingId === current.id ? <Square size={12} /> : <Play size={14} />}
            {playingId === current.id ? "Stop" : "Hear it"}
          </button>
        )}
      </div>

      {open && (
        <div className="mt-2 rounded-lg border border-border bg-bg-card p-3">
          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Test line every voice reads</span>
            <textarea
              value={line}
              rows={2}
              onChange={(e) => { setLine(e.target.value); setLineEdited(true); }}
              className="mt-1 w-full rounded-lg border border-border bg-bg-deep px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
            />
            <span className="mt-1 block text-[11px] text-text-muted">
              Give a voice two or three sentences. On a very short line most voices drift towards a neutral accent, so you will not hear what they really sound like.
            </span>
          </label>

          {!hideDelivery && (
          <div className="mt-3">
            <DeliveryControls value={delivery} onChange={onDeliveryChange} />
            <p className="mt-1 text-[11px] text-text-muted">The delivery you set here is used for the test line and for the finished ad.</p>
          </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border p-0.5">
              {([
                ["recommended", "Recommended"],
                ["all", "All voices"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setScope(key)}
                  className={cn("rounded-md px-3 py-1 text-xs font-medium", scope === key ? "bg-accent text-bg" : "text-text-muted hover:text-text")}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              {(["all", "female", "male"] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGender(g)}
                  className={cn("rounded-full px-2.5 py-0.5 text-[11px] capitalize", gender === g ? "bg-accent/15 text-accent" : "text-text-muted hover:text-text")}
                >
                  {g}
                </button>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-1.5 rounded-lg border border-border bg-bg-deep px-2 py-1">
              <Search size={12} className="text-text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="northern, warm, London…"
                className="w-44 bg-transparent text-xs text-text placeholder:text-text-muted focus:outline-none"
              />
            </label>
          </div>

          {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
          {scope === "all" && !library && !libraryErr && (
            <p className="mt-3 flex items-center gap-2 text-xs text-text-muted"><Loader2 size={12} className="animate-spin" /> Loading the voice library…</p>
          )}
          {scope === "all" && libraryErr && <p className="mt-3 text-xs text-red-400">{libraryErr}</p>}

          <div className="mt-3 max-h-80 space-y-1 overflow-y-auto pr-1">
            {voices.map((v) => {
              const chosen = v.id === value;
              return (
                <div
                  key={v.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-3 py-2",
                    chosen ? "border-accent bg-accent/10" : "border-border bg-bg-deep"
                  )}
                >
                  <button
                    onClick={() => void preview(v)}
                    disabled={busy !== null && busy !== v.id}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-50"
                    title="Hear this voice read the test line"
                  >
                    {busy === v.id ? <Loader2 size={13} className="animate-spin" /> : playingId === v.id ? <Square size={11} /> : <Play size={13} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">
                      {v.name}
                      {profile(v) && <span className="ml-2 text-[10px] uppercase tracking-wider text-text-muted">{profile(v)}</span>}
                    </p>
                    <p className="line-clamp-2 text-xs text-text-muted">{describe(v)}</p>
                  </div>
                  {chosen ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-accent"><Check size={13} /> Chosen</span>
                  ) : (
                    <button
                      onClick={() => onChange(v)}
                      className="shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-medium text-text hover:border-accent hover:text-accent"
                    >
                      Use this voice
                    </button>
                  )}
                </div>
              );
            })}
            {voices.length === 0 && (scope === "recommended" || library) && (
              <p className="py-4 text-center text-xs text-text-muted">No voices match. Clear the search or try “All voices”.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
