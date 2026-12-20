"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Royalties from "./Royalties";

interface Client {
  station_id: string; prospect_id: string; business: string; website: string | null; status: string; ads_made: number;
  summary: string; ident_url: string | null; ident_source: string | null; ident_form: string | null; previous: number;
  motif_url: string | null; motif_at: string | null; bed_url: string | null; bed_seconds: number | null;
  ident_words: string | null; ident_words_at: string | null; signature_at: string | null; waiting: boolean;
  review_status: string; review_note: string | null; review_locked: boolean; rep_requests: { at: string; text: string }[];
  last_ad: { audioUrl: string | null; deckUrl: string | null; offer: string | null; rep: string | null; at: string } | null;
}

const BADGE: Record<string, string> = { new: "To review", approved: "Approved", ruled: "Your ruling" };

export default function OversightPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [clients, setClients] = useState<Client[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState<Record<string, { note: string; ident: string }>>({});
  const [filter, setFilter] = useState<"new" | "all" | "produce" | "royalties">("new");
  const [words, setWords] = useState<Record<string, string>>({});
  const [wordsSaved, setWordsSaved] = useState("");
  const [recording, setRecording] = useState("");
  const [saved, setSaved] = useState("");
  const [touched, setTouched] = useState<string[]>([]);
  const [done, setDone] = useState<Record<string, string>>({});
  const rec = useRef<{ mr: MediaRecorder; chunks: Blob[] } | null>(null);

  async function sendTune(c: Client, blob: Blob, name: string) {
    const k = `${c.station_id}/${c.prospect_id}`;
    setError(""); setSaved(""); setBusy(k);
    const fd = new FormData();
    fd.append("token", token); fd.append("stationId", c.station_id); fd.append("prospectId", c.prospect_id); fd.append("file", blob, name);
    const r = await fetch("/api/oversight/motif", { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "The tune did not save."); else { setSaved(k); setTouched((p) => (p.includes(k) ? p : [...p, k])); }
    await load(); setBusy("");
  }

  async function toggleRecord(c: Client) {
    const k = `${c.station_id}/${c.prospect_id}`;
    if (recording === k && rec.current) { rec.current.mr.stop(); return; }
    if (recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream), chunks: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(""); rec.current = null;
        const type = mr.mimeType || "audio/webm";
        sendTune(c, new Blob(chunks, { type }), `tune.${type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm"}`);
      };
      rec.current = { mr, chunks }; setRecording(k); mr.start();
    } catch {
      setError("The microphone is not available here. Upload a voice memo instead.");
    }
  }

  async function saveWords(c: Client) {
    const k = `${c.station_id}/${c.prospect_id}`;
    setError(""); setWordsSaved(""); setBusy(k);
    const r = await fetch("/api/oversight", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, action: "words", stationId: c.station_id, prospectId: c.prospect_id, words: words[k] ?? c.ident_words ?? "" }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "The words did not save."); else { setWordsSaved(k); setTouched((p) => (p.includes(k) ? p : [...p, k])); setWords((p) => { const q = { ...p }; delete q[k]; return q; }); }
    await load(); setBusy("");
  }

  async function bringIn(c: Client, kind: "ident" | "bed", f: File) {
    const k = `${c.station_id}/${c.prospect_id}`;
    setError(""); setBusy(k);
    const fd = new FormData();
    fd.append("token", token); fd.append("stationId", c.station_id); fd.append("prospectId", c.prospect_id); fd.append("kind", kind); fd.append("file", f, f.name);
    const r = await fetch("/api/oversight/asset", { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "That file did not save.");
    else setDone((p) => ({ ...p, [k]: kind === "ident" ? "Finished ident saved. Every ad for this brand now closes on it." : "Music bed saved. It now runs under the voice in every ad for this brand." }));
    setTouched((p) => (p.includes(k) ? p : [...p, k]));
    await load(); setBusy("");
  }

  const load = useCallback(async () => {
    const r = await fetch(`/api/oversight?token=${token}`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) setError(d.error || "Could not load."); else setClients(d.clients);
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function act(c: Client, action: "approve" | "rule" | "unlock", remake = false) {
    const k = `${c.station_id}/${c.prospect_id}`, n = notes[k] ?? { note: "", ident: "" };
    if (action === "rule" && !n.note.trim()) { setError("Write what you want first."); return; }
    setError(""); setBusy(k);
    const r = await fetch("/api/oversight", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, action, stationId: c.station_id, prospectId: c.prospect_id, note: n.note, ident: remake ? n.note : "" }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "That did not save.");
    else {
      setNotes((p) => ({ ...p, [k]: { note: "", ident: "" } }));
      setDone((p) => ({ ...p, [k]: action === "approve" ? "Approved." : action === "unlock" ? "Unlocked." : remake ? "New ident made. Play it above." : "Ruling saved." }));
    }
    setTouched((p) => (p.includes(k) ? p : [...p, k]));
    await load(); setBusy("");
  }

  if (error && !clients) return <main className="mx-auto max-w-2xl p-6 text-text">{error}</main>;
  if (!clients) return <main className="mx-auto max-w-2xl p-6 text-text">Loading…</main>;
  const tk = (c: Client) => `${c.station_id}/${c.prospect_id}`;
  const shown = clients.filter((c) => filter === "all" || (filter === "produce" ? c.waiting || touched.includes(tk(c)) : c.review_status === "new" || c.rep_requests.length > 0 || touched.includes(tk(c))));
  const waiting = clients.filter((c) => c.review_status === "new").length;
  const toProduce = clients.filter((c) => c.waiting).length;

  return (
    <main className="mx-auto max-w-3xl p-4 text-text sm:p-6">
      <h1 className="text-xl font-medium">Brand sound desk</h1>
      <p className="mt-1 text-sm opacity-70">Every client&apos;s ident and brand sheet. Your ruling is final: it overrides the rep and shapes every later ad.</p>
      <div className="mt-4 flex gap-2 text-sm">
        <button onClick={() => setFilter("new")} className={`rounded-lg border border-border px-3 py-1.5 ${filter === "new" ? "bg-bg-card font-medium" : "opacity-70"}`}>To review ({waiting})</button>
        <button onClick={() => { setFilter("produce"); setTouched([]); }} className={`rounded-lg border border-border px-3 py-1.5 ${filter === "produce" ? "bg-bg-card font-medium" : "opacity-70"}`}>Ready to produce ({toProduce})</button>
        <button onClick={() => setFilter("all")} className={`rounded-lg border border-border px-3 py-1.5 ${filter === "all" ? "bg-bg-card font-medium" : "opacity-70"}`}>All clients ({clients.length})</button>
        <button onClick={() => setFilter("royalties")} className={`rounded-lg border border-border px-3 py-1.5 ${filter === "royalties" ? "bg-bg-card font-medium" : "opacity-70"}`}>Royalties</button>
      </div>
      {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
      {filter === "produce" && <p className="mt-3 text-sm opacity-70">Brands with your tune or your words that have no finished ident built from them yet. Make the ident from your tune and words, then bring the finished file in here and the brand comes off this list.</p>}
      {shown.length === 0 && filter !== "royalties" && <p className="mt-6 text-sm opacity-70">{filter === "produce" ? "Nothing to produce." : "Nothing waiting for you."}</p>}
      {filter === "royalties" ? <Royalties token={token} /> : <div className="mt-4 space-y-4">
        {shown.map((c) => {
          const k = `${c.station_id}/${c.prospect_id}`, n = notes[k] ?? { note: "", ident: "" }, working = busy === k;
          return (
            <section key={k} className="rounded-2xl border border-border bg-bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-medium">{c.business}</h2>
                <span className="text-xs opacity-70">{c.station_id} · {c.ads_made} ad{c.ads_made === 1 ? "" : "s"} · {BADGE[c.review_status] ?? c.review_status}{c.review_locked ? " · locked" : ""}</span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs opacity-70">Ident{c.ident_form ? `: ${c.ident_form}` : ""}{c.ident_source === "client" ? " (client's own)" : ""}</p>
                  {c.ident_url ? <audio src={c.ident_url} controls preload="none" className="w-full" /> : <p className="text-sm opacity-70">None yet.</p>}
                </div>
                <div>
                  <p className="mb-1 text-xs opacity-70">Latest ad{c.last_ad?.rep ? `, briefed by ${c.last_ad.rep}` : ""}</p>
                  {c.last_ad?.audioUrl ? <audio src={c.last_ad.audioUrl} controls preload="none" className="w-full" /> : <p className="text-sm opacity-70">None yet.</p>}
                  {c.last_ad?.deckUrl && <a href={c.last_ad.deckUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline">Open the pitch</a>}
                </div>
              </div>
              {c.bed_url && <div className="mt-3"><p className="mb-1 text-xs opacity-70">Brand music bed (runs under the voice in every ad for this brand)</p><audio src={c.bed_url} controls preload="none" className="w-full" /></div>}
              <div className="mt-3 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">Your tune for this brand</p>
                <p className="mt-0.5 text-xs opacity-70">For the ad that goes to air. Hum or play the ident, a few seconds is enough. It is kept exactly as you recorded it, with the date.</p>
                {c.motif_url && <div className="mt-2"><audio src={c.motif_url} controls preload="none" className="w-full" /><p className="mt-1 text-xs opacity-70">Kept as your record. {c.signature_at && c.motif_at && c.signature_at > c.motif_at ? "The finished ident above was brought in after this tune." : "No finished ident has been built on this tune yet."} Recorded {c.motif_at ? new Date(c.motif_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : ""}</p></div>}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <button disabled={working || (!!recording && recording !== k)} onClick={() => toggleRecord(c)} className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-50">{recording === k ? "Stop and save" : c.motif_url ? "Record it again" : "Record my tune"}</button>
                  <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 opacity-80">Upload a voice memo<input type="file" accept="audio/*,video/mp4" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) sendTune(c, f, f.name); e.target.value = ""; }} /></label>
                  {recording === k && <span className="text-xs text-red-500">Recording…</span>}
                  {working && recording !== k && <span className="text-xs opacity-70">Saving…</span>}
                  {saved === k && !working && <span className="text-xs font-medium text-green-500">Saved. Play it back above to check.</span>}
                </div>
              </div>
              <div className="mt-3 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">Your words for the ident</p>
                <p className="mt-0.5 text-xs opacity-70">The words that are sung on the ad that goes to air, written by you. Kept with the date, alongside your tune.</p>
                <textarea value={words[k] ?? c.ident_words ?? ""} onChange={(e) => setWords((p) => ({ ...p, [k]: e.target.value }))} rows={2} placeholder={`e.g. ${c.business}, oh yeah!`} className="mt-2 w-full rounded-lg border border-border bg-transparent p-2 text-sm" />
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <button disabled={working || words[k] === undefined || words[k] === (c.ident_words ?? "")} onClick={() => saveWords(c)} className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-50">Save my words</button>
                  {wordsSaved === k && !working && words[k] === undefined && <span className="text-xs font-medium text-green-500">Saved{c.ident_words_at ? `, ${new Date(c.ident_words_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}.</span>}
                  {!wordsSaved && c.ident_words_at && words[k] === undefined && <span className="text-xs opacity-70">Written {new Date(c.ident_words_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>}
                </div>
              </div>
              {(c.waiting || filter === "produce") && (
                <div className="mt-3 rounded-lg border border-border p-3">
                  <p className="text-sm font-medium">{c.waiting ? "Ready to produce" : "Produced"}</p>
                  <p className="mt-0.5 text-xs opacity-70">{c.waiting ? "Build the finished ident from your tune and words, then bring the file in. The ad maker uses it from then on." : "The finished ident was brought in after your tune and words."}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    {c.motif_url && <a href={c.motif_url} download className="rounded-lg border border-border px-3 py-1.5 opacity-80">Download my tune</a>}
                    <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 font-medium">Bring in the finished ident<input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) bringIn(c, "ident", f); e.target.value = ""; }} /></label>
                    <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 opacity-80">Bring in a music bed<input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) bringIn(c, "bed", f); e.target.value = ""; }} /></label>
                  </div>
                </div>
              )}
              {c.summary && <details className="mt-3 text-sm"><summary className="cursor-pointer opacity-70">What the rep told us</summary><p className="mt-2 whitespace-pre-line opacity-90">{c.summary}</p></details>}
              {done[k] && !working && <p className="mt-3 text-sm font-medium text-green-500">{done[k]}</p>}
              {c.review_note && <p className="mt-3 rounded-lg border border-border p-2 text-sm"><span className="opacity-70">Your ruling: </span>{c.review_note}</p>}
              {c.rep_requests.length > 0 && (
                <div className="mt-3 rounded-lg border border-border p-2 text-sm">
                  <p className="opacity-70">The rep has asked to change a locked ident:</p>
                  {c.rep_requests.map((q, i) => <p key={i} className="mt-1">&ldquo;{q.text}&rdquo;</p>)}
                </div>
              )}
              <textarea value={n.note} onChange={(e) => setNotes((p) => ({ ...p, [k]: { ...n, note: e.target.value } }))} rows={2} placeholder="What should change, or what must always be true of this brand? e.g. the claps should be real handclaps and the name shouted quicker" className="mt-3 w-full rounded-lg border border-border bg-transparent p-2 text-sm" />
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <button disabled={working} onClick={() => act(c, "approve")} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Right as it is</button>
                <button disabled={working} onClick={() => act(c, "rule", true)} className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-50">{working ? "Re-making the ident…" : "Re-make the ident from this, and lock"}</button>
                <button disabled={working} onClick={() => act(c, "rule")} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Save as a ruling only</button>
                {c.review_locked && <button disabled={working} onClick={() => act(c, "unlock")} className="rounded-lg border border-border px-3 py-1.5 opacity-70 disabled:opacity-50">Unlock</button>}
              </div>
            </section>
          );
        })}
      </div>}
    </main>
  );
}
