"use client";

// Replace a clip that is already on the timeline: audition alternatives, then swap one in.
// The clip keeps its place, track, level, fades and effect. Opened from the Replace button
// or by Option-clicking (Alt-clicking) a clip.

import { useEffect, useState } from "react";
import { Check, Loader2, Play, RefreshCw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { IRISH_VOICES } from "@/lib/audio-engine/irish-voices";
import type { StudioClip, TrackRole } from "./types";

export interface Replacement {
  url: string;
  name?: string;
  text?: string;
  voiceId?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ? String(data.error) : `That didn't work (${res.status}). Try again.`);
  return data as T;
}

export function ReplacePanel({
  clip,
  role,
  onReplace,
  onClose,
}: {
  clip: StudioClip;
  role: TrackRole;
  onReplace: (r: Replacement) => void;
  onClose: () => void;
}) {
  return (
    <div className="rounded-xl border border-accent/40 bg-bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-text">
          <RefreshCw size={14} className="text-accent" />
          Replace “{clip.name}”
          <span className="text-xs font-normal text-text-muted">
            Try alternatives first. The clip keeps its place, level and effect.
          </span>
        </p>
        <button onClick={onClose} className="rounded-md p-1 text-text-muted hover:text-text" title="Close">
          <X size={15} />
        </button>
      </div>
      <div className="p-4">
        {role === "voice" && <VoiceReplace clip={clip} onReplace={onReplace} />}
        {role === "sfx" && <SoundReplace clip={clip} kind="sfx" onReplace={onReplace} />}
        {(role === "bed" || role === "jingle") && <SoundReplace clip={clip} kind="music" onReplace={onReplace} />}
      </div>
    </div>
  );
}

// ───────────────────────────── Voice ─────────────────────────────

interface Take {
  voiceId: string;
  voiceName: string;
  url: string;
  duration: number;
}

function VoiceReplace({ clip, onReplace }: { clip: StudioClip; onReplace: (r: Replacement) => void }) {
  const [text, setText] = useState(clip.text ?? "");
  const [gender, setGender] = useState<"all" | "male" | "female">("all");
  const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [takes, setTakes] = useState<Take[]>([]);
  const [current, setCurrent] = useState<Take | null>(null);
  const [err, setErr] = useState("");

  const [scope, setScope] = useState<"recommended" | "all">("recommended");
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState<{ id: string; name: string; style: string; gender: string; featured?: boolean }[] | null>(null);
  const [libraryErr, setLibraryErr] = useState("");

  // Load the whole voice library the first time "All voices" is opened.
  useEffect(() => {
    if (scope !== "all" || library) return;
    let cancelled = false;
    fetch("/api/audio/voices")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setLibrary(
          (d.voices ?? []).map((v: { id: string; name: string; description?: string; gender?: string; accent?: string }) => ({
            id: v.id,
            name: v.name,
            style: [v.accent, v.description].filter(Boolean).join(" · "),
            gender: (v.gender ?? "").toLowerCase(),
          }))
        );
      })
      .catch(() => !cancelled && setLibraryErr("Couldn't load the full voice library. Try again in a moment."));
    return () => {
      cancelled = true;
    };
  }, [scope, library]);

  const source: { id: string; name: string; style: string; gender: string; featured?: boolean }[] =
    scope === "recommended" ? IRISH_VOICES : library ?? [];
  const q = query.trim().toLowerCase();
  const voices = source.filter(
    (v) => (gender === "all" || v.gender === gender) && (!q || `${v.name} ${v.style}`.toLowerCase().includes(q))
  );

  async function audition(voiceId: string, voiceName: string) {
    if (!text.trim()) {
      setErr("Type or paste the words for this line first.");
      return;
    }
    const cached = takes.find((t) => t.voiceId === voiceId);
    if (cached) {
      setCurrent(cached);
      return;
    }
    setBusy(voiceId);
    setErr("");
    try {
      const r = await postJson<{ url: string; duration: number }>("/api/audio/voice-generate", {
        text: text.trim(),
        voiceId,
        settings: speed !== 1 ? { speed } : undefined,
      });
      const take = { voiceId, voiceName, url: r.url, duration: r.duration };
      setTakes((t) => [...t, take]);
      setCurrent(take);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't voice that. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-2">
        <label className="text-[10px] uppercase tracking-wider text-text-muted">The words</label>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setTakes([]);
            setCurrent(null);
          }}
          rows={5}
          placeholder="Type or paste the words this voice should say…"
          className="w-full rounded-lg border border-border bg-bg-deep px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
        />
        <label className="flex items-center gap-2 text-xs text-text-muted">
          Pace
          <input
            type="range" min={0.8} max={1.2} step={0.05} value={speed}
            onChange={(e) => { setSpeed(Number(e.target.value)); setTakes([]); setCurrent(null); }}
            className="w-28 accent-[var(--green)]"
          />
          <span className="w-10 font-mono">{speed.toFixed(2)}×</span>
        </label>

        {current ? (
          <div className="space-y-2 rounded-lg border border-border bg-bg-deep p-3">
            <p className="text-xs text-text">
              <span className="font-semibold">{current.voiceName}</span>
              <span className="text-text-muted"> · {current.duration.toFixed(1)}s (the clip it replaces runs {clip.duration.toFixed(1)}s)</span>
            </p>
            <audio key={current.url} src={current.url} controls autoPlay className="h-9 w-full" />
            <button
              onClick={() => onReplace({ url: current.url, text: text.trim(), voiceId: current.voiceId, name: `Voice · ${current.voiceName}` })}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-bold text-bg hover:bg-accent-hover"
            >
              <Check size={13} /> Use {current.voiceName} in the ad
            </button>
          </div>
        ) : (
          <p className="text-xs text-text-muted">Pick a voice on the right to hear it read this line. Nothing changes in the ad until you choose one.</p>
        )}
        {err && <p className="text-xs text-red-400">{err}</p>}
      </div>

      <div>
        <div className="mb-2 flex rounded-lg border border-border p-0.5">
          {([
            ["recommended", "Recommended"],
            ["all", "All voices"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setScope(key)}
              className={cn("flex-1 rounded-md px-2 py-1 text-xs font-medium", scope === key ? "bg-accent text-bg" : "text-text-muted hover:text-text")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mb-2 flex items-center gap-1">
          {(["all", "female", "male"] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGender(g)}
              className={cn("rounded-full px-2.5 py-0.5 text-[11px] capitalize", gender === g ? "bg-accent/15 text-accent" : "text-text-muted hover:text-text")}
            >
              {g}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-1 rounded-md border border-border bg-bg-deep px-1.5 py-0.5">
            <Search size={11} className="text-text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="northern, warm…"
              className="w-24 bg-transparent text-[11px] text-text placeholder:text-text-muted focus:outline-none"
            />
          </label>
        </div>
        {scope === "all" && !library && !libraryErr && (
          <p className="mb-2 flex items-center gap-2 text-xs text-text-muted"><Loader2 size={12} className="animate-spin" /> Loading the voice library…</p>
        )}
        {scope === "all" && libraryErr && <p className="mb-2 text-xs text-red-400">{libraryErr}</p>}
        <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {voices.map((v) => {
            const heard = takes.some((t) => t.voiceId === v.id);
            return (
              <button
                key={v.id}
                onClick={() => void audition(v.id, v.name)}
                disabled={busy !== null}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors disabled:opacity-60",
                  current?.voiceId === v.id ? "border-accent bg-accent/10" : "border-border bg-bg-deep hover:border-border-hover"
                )}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
                  {busy === v.id ? <Loader2 size={12} className="animate-spin" /> : <Play size={11} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-text">
                    {v.name}
                    {v.id === clip.voiceId && <span className="ml-1.5 rounded bg-white/10 px-1 text-[9px] uppercase text-text-muted">In the ad now</span>}
                    {heard && <span className="ml-1.5 rounded bg-accent/15 px-1 text-[9px] uppercase text-accent">Heard</span>}
                  </span>
                  <span className="block truncate text-[10px] text-text-muted">{v.style}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── Sound effect / music ─────────────────────────────

function SoundReplace({ clip, kind, onReplace }: { clip: StudioClip; kind: "sfx" | "music"; onReplace: (r: Replacement) => void }) {
  const cleanName = clip.name.replace(/…|\.\.\./g, "").trim();
  const [prompt, setPrompt] = useState(kind === "sfx" ? cleanName : "");
  const [secs, setSecs] = useState(() => {
    const d = Math.round(clip.duration * 2) / 2;
    return kind === "sfx" ? Math.min(10, Math.max(0.5, d)) : Math.min(64, Math.max(5, Math.ceil(clip.duration)));
  });
  const [busy, setBusy] = useState(false);
  const [takes, setTakes] = useState<{ url: string; label: string }[]>([]);
  const [err, setErr] = useState("");

  const ideas =
    kind === "sfx"
      ? ["realistic, recorded on location", "close and dry, no reverb", "gentle and short", "modern, not cartoonish"]
      : ["warmer and slower", "more energy, brighter", "sparser, leaves room for the voice", "acoustic, no drums"];

  async function create() {
    if (!prompt.trim()) {
      setErr(kind === "sfx" ? "Describe the sound you want." : "Describe the music you want.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const body =
        kind === "sfx"
          ? { prompt: prompt.trim(), durationSeconds: secs }
          : { prompt: `Instrumental music bed, no vocals, ${prompt.trim()}`, durationSeconds: secs };
      const r = await postJson<{ url: string; duration: number }>(kind === "sfx" ? "/api/audio/sfx-generate" : "/api/audio/music-generate", body);
      setTakes((t) => [{ url: r.url, label: prompt.trim() }, ...t].slice(0, 4));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't make that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[260px] flex-1">
          <span className="text-[10px] uppercase tracking-wider text-text-muted">
            {kind === "sfx" ? "Describe the sound" : "Describe the music"}
          </span>
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !busy) void create(); }}
            placeholder={kind === "sfx" ? "e.g. modern petrol car engine starting, realistic, close" : "e.g. warm acoustic guitar, relaxed, festive sleigh bells"}
            className="mt-1 w-full rounded-lg border border-border bg-bg-deep px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
          />
        </label>
        <label className="text-xs text-text-muted">
          <span className="block text-[10px] uppercase tracking-wider">Length</span>
          <span className="mt-1 flex items-center gap-2">
            <input
              type="range"
              min={kind === "sfx" ? 0.5 : 5} max={kind === "sfx" ? 10 : 64} step={kind === "sfx" ? 0.5 : 1}
              value={secs} onChange={(e) => setSecs(Number(e.target.value))}
              className="w-28 accent-[var(--green)]"
            />
            <span className="w-10 font-mono">{secs}s</span>
          </span>
        </label>
        <button
          onClick={() => void create()}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-bold text-bg hover:bg-accent-hover disabled:opacity-50"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {takes.length ? "Make another" : "Make it and listen"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[10px] uppercase tracking-wider text-text-muted">Add</span>
        {ideas.map((i) => (
          <button
            key={i}
            onClick={() => setPrompt((p) => (p.trim() ? `${p.trim()}, ${i}` : i))}
            className="rounded-md border border-border px-1.5 py-0.5 text-[10px] text-text-muted hover:border-accent hover:text-accent"
          >
            {i}
          </button>
        ))}
      </div>

      {err && <p className="text-xs text-red-400">{err}</p>}

      {takes.length === 0 ? (
        <p className="text-xs text-text-muted">Nothing changes in the ad until you choose a take.</p>
      ) : (
        <div className="space-y-2">
          {takes.map((t, i) => (
            <div key={t.url} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg-deep p-2.5">
              <audio src={t.url} controls autoPlay={i === 0} className="h-9 min-w-[220px] flex-1" />
              <span className="max-w-[260px] truncate text-[11px] text-text-muted" title={t.label}>{t.label}</span>
              <button
                onClick={() => onReplace({ url: t.url, name: t.label.slice(0, 40) })}
                className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-bg hover:bg-accent-hover"
              >
                <Check size={13} /> Use this one
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
