"use client";

import { useCallback, useEffect, useState } from "react";

type Reg = "not_registered" | "submitted" | "registered";
interface Work {
  id: string; kind: "ident" | "bed"; title: string; business: string; audio_url: string; writers: string;
  prs_status: Reg; prs_work_id: string | null; imro_status: Reg; imro_work_id: string | null; iswc: string | null;
  air_cleared: boolean; notes: string | null; current: boolean; on_air: number; created_at: string;
}
interface Ad {
  id: string; station_id: string; business: string; at: string; audioUrl: string | null; deckUrl: string | null; ident: string; bed: string;
  air_status: "demo" | "on_air" | "ended"; air_stations: string | null; air_from: string | null; air_to: string | null; blocker: string | null; unregistered: boolean;
}
interface Summary { works: number; prs: number; imro: number; onAir: number; unregistered: number }

const REG: [Reg, string][] = [["not_registered", "Not registered"], ["submitted", "Submitted"], ["registered", "Registered"]];
const AIR: [Ad["air_status"], string][] = [["demo", "Demo"], ["on_air", "On air"], ["ended", "Finished"]];
const when = (s: string) => new Date(s).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const field = "rounded-lg border border-border bg-transparent px-2 py-1 text-sm";

export default function Royalties({ token }: { token: string }) {
  const [data, setData] = useState<{ works: Work[]; ads: Ad[]; summary: Summary | null } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [wd, setWd] = useState<Record<string, Partial<Work>>>({});
  const [ad, setAd] = useState<Record<string, Partial<Ad>>>({});
  const [show, setShow] = useState<"onair" | "all">("all");

  const load = useCallback(async () => {
    const r = await fetch(`/api/oversight/royalties?token=${token}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "Could not load."); else setData(d);
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function post(id: string, body: Record<string, unknown>, ok: string, clear: () => void) {
    setError(""); setBusy(id); setMsg((p) => ({ ...p, [id]: "" }));
    const r = await fetch("/api/oversight/royalties", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setMsg((p) => ({ ...p, [id]: `!${d.error || "That did not save."}` }));
    else { clear(); setMsg((p) => ({ ...p, [id]: ok })); await load(); }
    setBusy("");
  }

  if (error && !data) return <p className="mt-6 text-sm text-red-500">{error}</p>;
  if (!data) return <p className="mt-6 text-sm opacity-70">Loading…</p>;
  const s = data.summary;
  const ads = data.ads.filter((a) => show === "all" || a.air_status === "on_air");
  const note = (id: string) => msg[id] ? <span className={`text-xs font-medium ${msg[id].startsWith("!") ? "text-red-500" : "text-green-500"}`}>{msg[id].replace(/^!/, "")}</span> : null;

  return (
    <div className="mt-4 space-y-6">
      {s && (
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-xl border border-border p-3"><p className="text-xs opacity-70">Ads on air</p><p className="text-lg font-medium">{s.onAir}</p></div>
          <div className="rounded-xl border border-border p-3"><p className="text-xs opacity-70">Music registered, PRS</p><p className="text-lg font-medium">{s.prs} of {s.works}</p></div>
          <div className="rounded-xl border border-border p-3"><p className="text-xs opacity-70">Music registered, IMRO</p><p className="text-lg font-medium">{s.imro} of {s.works}</p></div>
          <div className={`rounded-xl border p-3 ${s.unregistered ? "border-red-500" : "border-border"}`}><p className="text-xs opacity-70">On air, music not registered</p><p className={`text-lg font-medium ${s.unregistered ? "text-red-500" : ""}`}>{s.unregistered}</p></div>
        </div>
      )}

      <section>
        <h2 className="text-base font-medium">Signature music</h2>
        <p className="mt-0.5 text-xs opacity-70">Every finished ident and brand bed brought in on this desk. Clients get a licence to use it; the music and its royalties stay yours. Register each piece with your society, and record any AI-generated part as the society asks.</p>
        {data.works.length === 0 && <p className="mt-3 text-sm opacity-70">None yet. Bring in a finished ident or bed on a brand and it appears here.</p>}
        <div className="mt-3 space-y-3">
          {data.works.map((w) => {
            const d = { ...w, ...wd[w.id] }, dirty = !!wd[w.id] && Object.keys(wd[w.id]).length > 0;
            const set = (k: keyof Work, v: unknown) => setWd((p) => ({ ...p, [w.id]: { ...p[w.id], [k]: v } }));
            return (
              <div key={w.id} className="rounded-2xl border border-border bg-bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{w.title}</p>
                  <span className="text-xs opacity-70">{w.kind === "ident" ? "Ident" : "Music bed"}{w.current ? " · in use" : " · replaced"}{w.on_air ? ` · in ${w.on_air} ad${w.on_air === 1 ? "" : "s"} on air` : ""} · added {when(w.created_at)}</span>
                </div>
                <audio src={w.audio_url} controls preload="none" className="mt-2 w-full" />
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs opacity-80">Writers and shares<input value={d.writers} onChange={(e) => set("writers", e.target.value)} className={`${field} mt-1 w-full`} placeholder="e.g. Peter Stone 100%" /></label>
                  <label className="text-xs opacity-80">ISWC<input value={d.iswc ?? ""} onChange={(e) => set("iswc", e.target.value)} className={`${field} mt-1 w-full`} placeholder="When the society issues one" /></label>
                  <div className="text-xs opacity-80">PRS
                    <div className="mt-1 flex gap-2"><select value={d.prs_status} onChange={(e) => set("prs_status", e.target.value)} className={field}>{REG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <input value={d.prs_work_id ?? ""} onChange={(e) => set("prs_work_id", e.target.value)} className={`${field} min-w-0 flex-1`} placeholder="Work or tune code" /></div>
                  </div>
                  <div className="text-xs opacity-80">IMRO
                    <div className="mt-1 flex gap-2"><select value={d.imro_status} onChange={(e) => set("imro_status", e.target.value)} className={field}>{REG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <input value={d.imro_work_id ?? ""} onChange={(e) => set("imro_work_id", e.target.value)} className={`${field} min-w-0 flex-1`} placeholder="Work number" /></div>
                  </div>
                </div>
                <textarea value={d.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="Notes, e.g. where it was made and under which licence" className={`${field} mt-2 w-full`} />
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={d.air_cleared} onChange={(e) => set("air_cleared", e.target.checked)} />Cleared for air (licence or paid download in place)</label>
                  <button disabled={!dirty || busy === w.id} onClick={() => post(w.id, { action: "work", id: w.id, fields: wd[w.id] }, "Saved.", () => setWd((p) => { const q = { ...p }; delete q[w.id]; return q; }))} className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-50">{busy === w.id ? "Saving…" : "Save"}</button>
                  {note(w.id)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-medium">Ads</h2>
          <div className="flex gap-2 text-xs">
            <button onClick={() => setShow("all")} className={`rounded-lg border border-border px-2 py-1 ${show === "all" ? "font-medium" : "opacity-70"}`}>All ({data.ads.length})</button>
            <button onClick={() => setShow("onair")} className={`rounded-lg border border-border px-2 py-1 ${show === "onair" ? "font-medium" : "opacity-70"}`}>On air ({s?.onAir ?? 0})</button>
          </div>
        </div>
        <p className="mt-0.5 text-xs opacity-70">Every ad made, demo or real. An ad can only be marked on air when it closes on a signature ident and runs on a brand bed, both cleared for air.</p>
        <div className="mt-3 space-y-3">
          {ads.map((a) => {
            const d = { ...a, ...ad[a.id] }, dirty = !!ad[a.id] && Object.keys(ad[a.id]).length > 0;
            const set = (k: keyof Ad, v: unknown) => setAd((p) => ({ ...p, [a.id]: { ...p[a.id], [k]: v } }));
            return (
              <div key={a.id} className={`rounded-2xl border bg-bg-card p-4 ${a.unregistered ? "border-red-500" : "border-border"}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{a.business}</p>
                  <span className="text-xs opacity-70">{a.station_id} · {when(a.at)} · {AIR.find(([v]) => v === a.air_status)?.[1]}</span>
                </div>
                <p className="mt-1 text-xs opacity-80">Ident: {a.ident} · Bed: {a.bed}</p>
                {a.audioUrl && <audio src={a.audioUrl} controls preload="none" className="mt-2 w-full" />}
                {a.unregistered && <p className="mt-2 text-xs font-medium text-red-500">On air, but its music is not registered with PRS or IMRO yet, so plays may go unclaimed.</p>}
                <div className="mt-3 flex flex-wrap items-end gap-2 text-xs">
                  <label className="opacity-80">Status<br /><select value={d.air_status} onChange={(e) => set("air_status", e.target.value)} className={`${field} mt-1`}>{AIR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                  <label className="min-w-[12rem] flex-1 opacity-80">Stations airing it<input value={d.air_stations ?? ""} onChange={(e) => set("air_stations", e.target.value)} className={`${field} mt-1 w-full`} placeholder="e.g. Nation Radio Wales, Nation Radio Scotland" /></label>
                  <label className="opacity-80">From<br /><input type="date" value={d.air_from ?? ""} onChange={(e) => set("air_from", e.target.value)} className={`${field} mt-1`} /></label>
                  <label className="opacity-80">To<br /><input type="date" value={d.air_to ?? ""} onChange={(e) => set("air_to", e.target.value)} className={`${field} mt-1`} /></label>
                  <button disabled={!dirty || busy === a.id} onClick={() => post(a.id, { action: "air", id: a.id, status: d.air_status, stations: d.air_stations ?? "", from: d.air_from ?? "", to: d.air_to ?? "" }, "Saved.", () => setAd((p) => { const q = { ...p }; delete q[a.id]; return q; }))} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium disabled:opacity-50">{busy === a.id ? "Saving…" : "Save"}</button>
                </div>
                <div className="mt-2">{note(a.id)}</div>
                {a.deckUrl && <a href={a.deckUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline">Open the pitch</a>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
