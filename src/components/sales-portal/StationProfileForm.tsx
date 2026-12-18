"use client";

// The page a station fills in once. Demo ads, business cases and pitches draw on it.

import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, Plus, Save, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { EMPTY_PROFILE, profileProgress, type StationProfile } from "@/lib/radio/station-profile";

const input = "w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none";
const label = "mb-1 block text-[11px] font-medium uppercase tracking-wider text-text-muted";
const card = "rounded-xl border border-border bg-bg-card p-5 space-y-3";

export function StationProfileForm({ stationId, stationName }: { stationId: string; stationName: string }) {
  const [p, setP] = useState<StationProfile>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const file = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let off = false;
    fetch(`/api/sales-portal/station-profile?station=${encodeURIComponent(stationId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (!off && d.profile) setP({ ...EMPTY_PROFILE, ...d.profile }); })
      .catch(() => { if (!off) setErr("Could not load the station profile."); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; audio.current?.pause(); };
  }, [stationId]);

  const set = <K extends keyof StationProfile>(k: K, v: StationProfile[K]) => {
    setP((cur) => ({ ...cur, [k]: v }));
    setDirty(true);
    setMsg("");
  };

  async function save(next?: StationProfile) {
    const body = next ?? p;
    setSaving(true);
    setErr("");
    try {
      const res = await fetch("/api/sales-portal/station-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ station: stationId, profile: body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.profile) throw new Error(data.error || "Could not save the station profile");
      setP({ ...EMPTY_PROFILE, ...data.profile });
      setDirty(false);
      setMsg("Saved");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save the station profile");
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo(f: File) {
    setUploading(true);
    setErr("");
    try {
      const form = new FormData();
      form.append("file", f);
      form.append("kind", "jingle");
      const res = await fetch("/api/audio/upload", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "Could not read that audio file");
      const next = { ...p, sonicLogoUrl: data.url as string, sonicLogoName: (data.name as string) || f.name, sonicLogoDuration: Number(data.duration) || 0 };
      setP(next);
      await save(next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not read that audio file");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }

  function toggleLogo() {
    if (playing) { audio.current?.pause(); setPlaying(false); return; }
    const a = new Audio(p.sonicLogoUrl);
    audio.current = a;
    setPlaying(true);
    a.onended = () => setPlaying(false);
    a.play().catch(() => setPlaying(false));
  }

  const progress = profileProgress(p);

  if (loading) return <p className="flex items-center gap-2 py-10 text-sm text-text-muted"><Loader2 size={14} className="animate-spin" /> Loading the station profile…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-text">Station Profile</h2>
          <p className="mt-0.5 text-sm text-text-muted">
            {stationName} in its own words. Filled in once, then used in every demo ad, business case and pitch. {progress.done} of {progress.of} sections started.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {msg && <span className="text-xs text-accent">{msg}</span>}
          {err && <span className="text-xs text-red-400">{err}</span>}
          <button onClick={() => void save()} disabled={saving || !dirty}
            className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-40">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save profile
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={card}>
          <h3 className="text-sm font-bold text-text">Identity</h3>
          <div>
            <span className={label}>Strapline</span>
            <input className={input} value={p.strapline} onChange={(e) => set("strapline", e.target.value)} maxLength={160} placeholder="The line the station signs off with" />
          </div>
          <div>
            <span className={label}>The sound</span>
            <textarea className={cn(input, "resize-none")} rows={3} value={p.sound} onChange={(e) => set("sound", e.target.value)} maxLength={600}
              placeholder="The music you play and how the station feels to listen to." />
          </div>
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold text-text">Sonic logo</h3>
          <p className="text-xs text-text-muted">The station&apos;s jingle or ident. It can close every quick demo ad, so the prospect hears their ad on your station.</p>
          {p.sonicLogoUrl ? (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-bg-deep px-3 py-2">
              <button onClick={toggleLogo} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent hover:bg-accent/25" aria-label={playing ? "Pause" : "Play"}>
                {playing ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-text">{p.sonicLogoName || "Sonic logo"}</p>
                <p className="text-[11px] text-text-muted">{p.sonicLogoDuration ? `${p.sonicLogoDuration.toFixed(1)}s` : ""}</p>
              </div>
              <button onClick={() => { const next = { ...p, sonicLogoUrl: "", sonicLogoName: "", sonicLogoDuration: 0 }; setP(next); void save(next); }}
                className="rounded-lg border border-border p-2 text-text-muted hover:text-red-400" aria-label="Take the sonic logo off the profile">
                <Trash2 size={13} />
              </button>
            </div>
          ) : (
            <button onClick={() => file.current?.click()} disabled={uploading}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-text-secondary hover:border-accent hover:text-text disabled:opacity-50">
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {uploading ? "Adding…" : "Add the station's jingle or ident (MP3 or WAV)"}
            </button>
          )}
          <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadLogo(f); }} />
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <input type="checkbox" checked={p.sonicLogoOnSpecAds} onChange={(e) => set("sonicLogoOnSpecAds", e.target.checked)} />
            Close quick demo ads with it
          </label>
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold text-text">Coverage</h3>
          <div>
            <span className={label}>Area served</span>
            <textarea className={cn(input, "resize-none")} rows={2} value={p.coverage} onChange={(e) => set("coverage", e.target.value)} maxLength={400} placeholder="The area the station broadcasts to." />
          </div>
          <div>
            <span className={label}>Key towns and places</span>
            <textarea className={cn(input, "resize-none")} rows={2} value={p.towns} onChange={(e) => set("towns", e.target.value)} maxLength={400}
              placeholder="Towns, landmarks and roads listeners know. The writer uses these to make an ad sound local." />
          </div>
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold text-text">Audience</h3>
          <div>
            <span className={label}>Core age range</span>
            <input className={input} value={p.audienceAge} onChange={(e) => set("audienceAge", e.target.value)} maxLength={80} placeholder="e.g. 35 to 64" />
          </div>
          <div>
            <span className={label}>Who listens</span>
            <textarea className={cn(input, "resize-none")} rows={3} value={p.audience} onChange={(e) => set("audience", e.target.value)} maxLength={800}
              placeholder="Who they are and how they live: work, family, what they spend on." />
          </div>
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold text-text">Reach</h3>
          <p className="text-xs text-text-muted">These appear in pitches exactly as written, with their source beside them. Leave a figure blank until it is confirmed.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}>Weekly reach</span>
              <input className={input} value={p.weeklyReach} onChange={(e) => set("weeklyReach", e.target.value)} maxLength={80} />
            </div>
            <div>
              <span className={label}>Listening hours</span>
              <input className={input} value={p.listeningHours} onChange={(e) => set("listeningHours", e.target.value)} maxLength={80} />
            </div>
          </div>
          <div>
            <span className={label}>Source and date of the figures</span>
            <input className={input} value={p.figuresSource} onChange={(e) => set("figuresSource", e.target.value)} maxLength={200} placeholder="Who measured them, and for which period" />
          </div>
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold text-text">Rate card</h3>
          {p.rates.length === 0 && <p className="text-xs text-text-muted">No rates yet. Add the packages a rep can quote.</p>}
          {p.rates.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className={input} value={r.label} maxLength={120} placeholder="e.g. 30 seconds, breakfast, per spot"
                onChange={(e) => set("rates", p.rates.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
              <input className={cn(input, "w-32 shrink-0")} value={r.price} maxLength={60} placeholder="Price"
                onChange={(e) => set("rates", p.rates.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)))} />
              <button onClick={() => set("rates", p.rates.filter((_, k) => k !== i))} className="rounded-lg border border-border p-2 text-text-muted hover:text-red-400" aria-label="Remove this rate">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <button onClick={() => set("rates", [...p.rates, { label: "", price: "" }])} disabled={p.rates.length >= 20}
            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:border-accent disabled:opacity-40">
            <Plus size={12} /> Add a rate
          </button>
          <div>
            <span className={label}>Sales contact shown on pitches</span>
            <input className={input} value={p.salesContact} onChange={(e) => set("salesContact", e.target.value)} maxLength={200} placeholder="Name, phone or email of the sales desk" />
          </div>
        </div>
      </div>
    </div>
  );
}
