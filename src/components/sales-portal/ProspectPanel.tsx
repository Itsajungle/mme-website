"use client";

// One prospect: who they are, who to talk to, what they might advertise, and every demo ad made for them.

import { useEffect, useRef, useState } from "react";
import { Building2, Download, Loader2, Mic, Pause, Play, Save, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BUSINESS_TYPES } from "@/lib/sales-portal/types";
import { PIPELINE_STAGES, SALES_REPS, type PipelineStageId, type Temperature } from "@/lib/sales-portal/demo-data";
import type { Prospect, SpecAd } from "@/lib/sales-portal/prospects";
import { PitchBuilder } from "./PitchBuilder";
import { SocialPack } from "./SocialPack";

const input = "w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none";
const label = "mb-1 block text-[11px] font-medium uppercase tracking-wider text-text-muted";

export function ProspectPanel({
  prospect,
  ads,
  onSave,
  onMakeSpecAd,
  onClose,
  stationId,
  stationName,
}: {
  prospect: Prospect;
  ads: SpecAd[];
  onSave: (p: Prospect) => Promise<Prospect>;
  onMakeSpecAd: (p: Prospect) => void;
  onClose: () => void;
  stationId: string;
  stationName: string;
}) {
  const [p, setP] = useState<Prospect>(prospect);
  const [dirty, setDirty] = useState(!prospect.id);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [openScript, setOpenScript] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  const set = <K extends keyof Prospect>(k: K, v: Prospect[K]) => {
    setP((cur) => ({ ...cur, [k]: v }));
    setDirty(true);
    setMsg("");
  };

  async function becomeClient(social: boolean) {
    const next: Prospect = { ...p, isClient: true, socialAddon: social, pipelineStage: "closed" as PipelineStageId, temperature: "landed" as Temperature };
    setSaving(true);
    setErr("");
    try {
      const saved = await onSave(next);
      setP(saved);
      setDirty(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save");
    }
    setSaving(false);
  }

  async function save(): Promise<Prospect | null> {
    if (!p.name.trim()) {
      setErr("Give the business a name first.");
      return null;
    }
    setSaving(true);
    setErr("");
    try {
      const saved = await onSave(p);
      setP(saved);
      setDirty(false);
      setMsg("Saved");
      return saved;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save the prospect");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function makeSpecAd() {
    // The ad is filed against this record, so the record has to exist first.
    const ready = dirty || !p.saved ? await save() : p;
    if (ready) onMakeSpecAd(ready);
  }

  function toggle(ad: SpecAd) {
    if (playing === ad.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const a = new Audio(ad.audioUrl);
    audio.current = a;
    setPlaying(ad.id);
    a.onended = () => setPlaying((cur) => (cur === ad.id ? null : cur));
    a.play().catch(() => setPlaying(null));
  }

  const sectors: string[] = (BUSINESS_TYPES as readonly string[]).includes(p.sector) || !p.sector ? [...BUSINESS_TYPES] : [p.sector, ...BUSINESS_TYPES];

  return (
    <div className="rounded-xl border border-accent/40 bg-bg-card p-5 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10">
            <Building2 size={18} className="text-accent" />
          </div>
          <div>
            <h3 className="font-heading text-base font-semibold text-text">{p.name || "New prospect"}</h3>
            <p className="text-xs text-text-muted">
              {ads.length === 0 ? "No demo ads yet" : ads.length === 1 ? "1 demo ad" : `${ads.length} demo ads`}
              {p.saved ? "" : " · not saved yet"}
            </p>
          </div>
        </div>
        <button onClick={onClose} className="rounded-lg border border-border p-2 text-text-muted hover:text-text" aria-label="Close prospect">
          <X size={14} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* The business */}
        <div className="space-y-3">
          <div>
            <span className={label}>Business name</span>
            <input className={input} value={p.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Harcastle Motor Group" maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}>Business type</span>
              <select className={input} value={p.sector} onChange={(e) => set("sector", e.target.value)}>
                <option value="">Choose…</option>
                {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <span className={label}>Where they trade</span>
              <input className={input} value={p.location} onChange={(e) => set("location", e.target.value)} placeholder="Town, or a landmark" maxLength={160} />
            </div>
          </div>
          <div>
            <span className={label}>Website</span>
            <input className={input} value={p.website} onChange={(e) => set("website", e.target.value)} placeholder="www…" maxLength={200} />
          </div>
          <div>
            <span className={label}>What could they advertise?</span>
            <textarea className={cn(input, "resize-none")} rows={3} value={p.offer} onChange={(e) => set("offer", e.target.value)} maxLength={600}
              placeholder="The offer, sale, opening or message. This becomes the brief for the demo ad." />
          </div>
          <div>
            <span className={label}>Notes</span>
            <textarea className={cn(input, "resize-none")} rows={3} value={p.notes} onChange={(e) => set("notes", e.target.value)} maxLength={4000}
              placeholder="What you know: who their customers are, what they have tried before, what was said on the call." />
          </div>
        </div>

        {/* The contact and where the deal stands */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}><User size={10} className="mr-1 inline" />Contact name</span>
              <input className={input} value={p.contactName} onChange={(e) => set("contactName", e.target.value)} maxLength={120} />
            </div>
            <div>
              <span className={label}>Their role</span>
              <input className={input} value={p.contactRole} onChange={(e) => set("contactRole", e.target.value)} placeholder="Owner, marketing manager…" maxLength={120} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}>Email</span>
              <input className={input} value={p.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} maxLength={160} />
            </div>
            <div>
              <span className={label}>Phone</span>
              <input className={input} value={p.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} maxLength={40} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <span className={label}>Stage</span>
              <select className={input} value={p.pipelineStage} onChange={(e) => set("pipelineStage", e.target.value as PipelineStageId)}>
                {PIPELINE_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <span className={label}>Warmth</span>
              <select className={input} value={p.temperature} onChange={(e) => set("temperature", e.target.value as Temperature)}>
                <option value="hot">Hot</option>
                <option value="warm">Warm</option>
                <option value="cool">Cool</option>
              </select>
            </div>
            <div>
              <span className={label}>Rep</span>
              <select className={input} value={p.assignedRep} onChange={(e) => set("assignedRep", e.target.value)}>
                {SALES_REPS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <span className={label}>Yearly value</span>
              <input className={input} inputMode="numeric" value={p.annualValue ? String(p.annualValue) : ""} placeholder="0"
                onChange={(e) => set("annualValue", Number(e.target.value.replace(/[^0-9]/g, "")) || 0)} />
            </div>
            <div className="col-span-2">
              <span className={label}>Next action</span>
              <input className={input} value={p.nextAction} onChange={(e) => set("nextAction", e.target.value)} placeholder="Send the demo ad, call Thursday…" maxLength={200} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button onClick={() => void makeSpecAd()} disabled={saving}
              className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
              <Mic size={15} />
              Make a demo ad
            </button>
            <button onClick={() => void save()} disabled={saving || !dirty}
              className="flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text hover:border-accent disabled:opacity-40">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save
            </button>
            {msg && <span className="text-xs text-accent">{msg}</span>}
            {err && <span className="text-xs text-red-400">{err}</span>}
          </div>
        </div>
      </div>

      {/* Brand guidelines the social posts follow */}
      <div className="rounded-lg border border-border bg-bg-deep p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary">Brand guidelines</h4>
          {p.brandSuggested && (
            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">Suggested. Correct these to match theirs</span>
          )}
        </div>
        <p className="mt-1 text-xs text-text-muted">Their social posts follow these. Leave them empty and a set is suggested when the first social pack is made.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([["brandPrimary", "Main colour", "#0B1220"], ["brandAccent", "Second colour", "#00E08A"]] as const).map(([k, name, fallback]) => (
            <div key={k}>
              <span className={label}>{name}</span>
              <div className="flex items-center gap-2">
                <input type="color" value={p[k] || fallback} onChange={(e) => { set(k, e.target.value); set("brandSuggested", false); }} className="h-9 w-12 cursor-pointer rounded border border-border bg-bg" aria-label={name} />
                <input className={input} value={p[k]} onChange={(e) => { set(k, e.target.value); set("brandSuggested", false); }} placeholder="#1A2B3C" maxLength={7} />
              </div>
            </div>
          ))}
          <div>
            <span className={label}>The look of their pictures</span>
            <textarea className={cn(input, "min-h-[64px]")} value={p.brandLook} onChange={(e) => { set("brandLook", e.target.value); set("brandSuggested", false); }} placeholder="Bright, friendly, real people, lots of daylight…" maxLength={400} />
          </div>
          <div>
            <span className={label}>How they talk</span>
            <textarea className={cn(input, "min-h-[64px]")} value={p.brandTone} onChange={(e) => { set("brandTone", e.target.value); set("brandSuggested", false); }} placeholder="Warm and reassuring, never salesy…" maxLength={400} />
          </div>
        </div>
      </div>

      {/* Demo ads made for this prospect */}
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">Demo ads for {p.name || "this prospect"}</h4>
        {ads.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-xs text-text-muted">
            None yet. “Make a demo ad” opens the studio with this business already filled in, and the finished ad is filed here.
          </p>
        ) : (
          <div className="space-y-2">
            {ads.map((ad) => (
              <div key={ad.id} className="rounded-lg border border-border bg-bg-deep px-3 py-2">
                <div className="flex items-center gap-3">
                  <button onClick={() => toggle(ad)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent hover:bg-accent/25"
                    aria-label={playing === ad.id ? "Pause" : "Play"}>
                    {playing === ad.id ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-text">{ad.keyMessage || ad.advertiserName}</p>
                    <p className="text-[11px] text-text-muted">
                      {new Date(ad.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {ad.duration ? ` · ${ad.duration}s` : ""}
                      {ad.tone ? ` · ${ad.tone}` : ""}
                    </p>
                  </div>
                  {ad.script && (
                    <button onClick={() => setOpenScript(openScript === ad.id ? null : ad.id)} className="text-xs text-text-muted hover:text-text">
                      {openScript === ad.id ? "Hide script" : "Script"}
                    </button>
                  )}
                  <a href={ad.audioUrl} download className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-text hover:border-accent">
                    <Download size={12} /> MP3
                  </a>
                </div>
                {openScript === ad.id && ad.script && (
                  <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-bg px-3 py-2 font-sans text-xs text-text-secondary">{ad.script}</pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* The social side of the same campaign */}
      {p.saved && p.id && (
        <SocialPack
          key={`social-${p.id}-${ads.length}`}
          prospect={p}
          ads={ads}
          stationId={stationId}
          stationName={stationName}
          onBrandSuggested={(b) => setP((cur) => ({ ...cur, brandPrimary: b.primary, brandAccent: b.accent, brandLook: b.look, brandTone: b.tone, brandSuggested: true }))}
        />
      )}

      {/* The pitch built around those ads */}
      {p.saved && p.id && <PitchBuilder key={`${p.id}-${ads.length}`} prospect={p} ads={ads} stationId={stationId} stationName={stationName} />}

      {/* When they say yes */}
      {p.saved && p.id && (
        <div className="rounded-lg border border-border bg-bg-deep p-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary">When they say yes</h4>
          {p.isClient ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent">Client</span>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
                <input type="checkbox" checked={p.socialAddon} onChange={(e) => void becomeClient(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
                Social add-on, X per month
              </label>
              <span className="text-xs text-text-muted">{p.socialAddon ? "Their posts wait in the social pack above for approval." : "Radio only."}</span>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button onClick={() => void becomeClient(false)} disabled={saving} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text hover:border-accent disabled:opacity-50">Radio only</button>
              <button onClick={() => void becomeClient(true)} disabled={saving} className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">Radio and social</button>
              <span className="text-xs text-text-muted">Marks them as a client and moves them to Closed.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
