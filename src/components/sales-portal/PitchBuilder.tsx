"use client";

// Build the pitch for a prospect: choose the demo ad, set the package and price, then present it.

import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Plus, Presentation, Save, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { SALES_REPS } from "@/lib/sales-portal/demo-data";
import type { Prospect, SpecAd } from "@/lib/sales-portal/prospects";
import type { RateRow } from "@/lib/radio/station-profile";

const input = "w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none";
const label = "mb-1 block text-[11px] font-medium uppercase tracking-wider text-text-muted";

interface Line { label: string; price: string }
interface PitchRow { token: string; prospect_id: string; spec_ad_id: string | null; package: { headline?: string; lines?: Line[]; total?: string; note?: string }; updated_at: string }

export function PitchBuilder({ prospect, ads, stationId, stationName }: { prospect: Prospect; ads: SpecAd[]; stationId: string; stationName: string }) {
  const [token, setToken] = useState("");
  const [adId, setAdId] = useState(ads[0]?.id ?? "");
  const [headline, setHeadline] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [total, setTotal] = useState("");
  const [note, setNote] = useState("");
  const [rates, setRates] = useState<RateRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  // An earlier pitch for this prospect, and the station's rate card.
  useEffect(() => {
    let off = false;
    fetch(`/api/sales-portal/pitches?station=${encodeURIComponent(stationId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (off) return;
        const mine = ((d.pitches || []) as PitchRow[]).find((x) => x.prospect_id === prospect.id);
        if (mine) {
          setToken(mine.token);
          if (mine.spec_ad_id) setAdId(mine.spec_ad_id);
          setHeadline(mine.package?.headline || "");
          setLines(mine.package?.lines || []);
          setTotal(mine.package?.total || "");
          setNote(mine.package?.note || "");
        }
      })
      .catch(() => {});
    fetch(`/api/sales-portal/station-profile?station=${encodeURIComponent(stationId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (!off) setRates((d.profile?.rates || []) as RateRow[]); })
      .catch(() => {});
    return () => { off = true; };
  }, [stationId, prospect.id]);

  const touch = () => { setDirty(true); setErr(""); };
  const link = token ? `${typeof window !== "undefined" ? window.location.origin : ""}/pitch/${token}` : "";

  async function save(): Promise<string | null> {
    setSaving(true);
    setErr("");
    try {
      const rep = SALES_REPS.find((r) => r.id === prospect.assignedRep);
      const res = await fetch("/api/sales-portal/pitches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token || undefined,
          station: stationId,
          stationName,
          prospectId: prospect.id,
          prospectName: prospect.name,
          specAdId: adId || undefined,
          repId: prospect.assignedRep,
          repName: rep?.name || "",
          package: { headline, lines, total, note },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.pitch?.token) throw new Error(data.error || "Could not save the pitch");
      setToken(data.pitch.token);
      setDirty(false);
      return data.pitch.token as string;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save the pitch");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function present() {
    // Open the tab first so the browser does not treat it as a pop-up, then point it at the deck.
    const tab = window.open("about:blank", "_blank");
    const t = dirty || !token ? await save() : token;
    if (t && tab) tab.location.href = `/pitch/${t}`;
    else tab?.close();
  }

  async function copy() {
    const t = dirty || !token ? await save() : token;
    if (!t) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/pitch/${t}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr("Could not copy the link. It is shown below.");
    }
  }

  if (ads.length === 0) {
    return (
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">The pitch</h4>
        <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-xs text-text-muted">
          Make a demo ad first. The pitch is built around it.
        </p>
      </div>
    );
  }

  return (
    <div>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">The pitch</h4>
      <div className="rounded-lg border border-border bg-bg-deep p-4 space-y-3">
        <p className="text-xs text-text-muted">
          A deck you present, built from the station profile, this record and the demo ad. The ad plays from inside it. The same link can be sent afterwards.
        </p>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div>
            <span className={label}>Demo ad to play</span>
            <select className={input} value={adId} onChange={(e) => { setAdId(e.target.value); touch(); }}>
              {ads.map((a) => (
                <option key={a.id} value={a.id}>
                  {new Date(a.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {a.duration ? ` · ${a.duration}s` : ""}
                  {a.script ? ` · ${a.script.replace(/\[[^\]]*\]/g, "").replace(/VOICE[^\n]*:/g, "").replace(/\s+/g, " ").trim().slice(0, 40)}…` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className={label}>Campaign headline</span>
            <input className={input} value={headline} maxLength={160} placeholder={`A campaign for ${prospect.name}`} onChange={(e) => { setHeadline(e.target.value); touch(); }} />
          </div>
        </div>

        <div>
          <span className={label}>Package</span>
          {lines.map((l, i) => (
            <div key={i} className="mb-2 flex items-center gap-2">
              <input className={input} value={l.label} maxLength={160} placeholder="e.g. 40 x 30 seconds across breakfast and drive, four weeks"
                onChange={(e) => { setLines(lines.map((x, k) => (k === i ? { ...x, label: e.target.value } : x))); touch(); }} />
              <input className={cn(input, "w-32 shrink-0")} value={l.price} maxLength={60} placeholder="Price"
                onChange={(e) => { setLines(lines.map((x, k) => (k === i ? { ...x, price: e.target.value } : x))); touch(); }} />
              <button onClick={() => { setLines(lines.filter((_, k) => k !== i)); touch(); }} className="rounded-lg border border-border p-2 text-text-muted hover:text-red-400" aria-label="Remove this line">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => { setLines([...lines, { label: "", price: "" }]); touch(); }} disabled={lines.length >= 12}
              className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:border-accent disabled:opacity-40">
              <Plus size={12} /> Add a line
            </button>
            {rates.length > 0 && (
              <select className="rounded-lg border border-border bg-bg px-2 py-1.5 text-xs text-text" value=""
                onChange={(e) => { const r = rates[Number(e.target.value)]; if (r) { setLines([...lines, { label: r.label, price: r.price }]); touch(); } }}>
                <option value="">Add from the rate card…</option>
                {rates.map((r, i) => <option key={i} value={i}>{r.label}{r.price ? ` · ${r.price}` : ""}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div>
            <span className={label}>Total</span>
            <input className={input} value={total} maxLength={80} placeholder="As you would say it to the client" onChange={(e) => { setTotal(e.target.value); touch(); }} />
          </div>
          <div className="lg:col-span-2">
            <span className={label}>Closing note</span>
            <input className={input} value={note} maxLength={800} placeholder="What happens next, in your own words" onChange={(e) => { setNote(e.target.value); touch(); }} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button onClick={() => void present()} disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Presentation size={15} />}
            Present
          </button>
          <button onClick={() => void copy()} disabled={saving}
            className="flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text hover:border-accent disabled:opacity-50">
            {copied ? <Check size={14} className="text-accent" /> : <Copy size={14} />}
            {copied ? "Link copied" : "Copy link to send"}
          </button>
          <button onClick={() => void save()} disabled={saving || (!dirty && !!token)}
            className="flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text hover:border-accent disabled:opacity-40">
            <Save size={14} /> Save
          </button>
          {err && <span className="text-xs text-red-400">{err}</span>}
        </div>
        {link && <p className="truncate font-mono text-[11px] text-text-muted">{link}</p>}
      </div>
    </div>
  );
}
