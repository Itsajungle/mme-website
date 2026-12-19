"use client";

// Ciara: the one screen a sales rep uses. They say what they need, and the pack arrives here.

import { use, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Clock, Film, Loader2, Mic, Presentation } from "lucide-react";
import { cn } from "@/lib/utils";

interface Pack {
  business: string; line: string; audioUrl: string; script: string;
  posts: { where: string; title: string; caption: string; imageUrl: string }[];
  videoUrl: string; deckUrl: string; identUrl?: string; identProposed?: boolean;
}
type Item =
  | { kind: "text"; role: "user" | "assistant"; content: string }
  | { kind: "ident"; url: string }
  | { kind: "job"; id: string; promisedAt: string; status: "in-production" | "ready" | "failed"; pack?: Pack };

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).replace(" ", "");

function PackCard({ pack }: { pack: Pack }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-bg-card">
      <div className="border-b border-border px-4 py-3">
        <p className="text-[11px] font-bold uppercase tracking-widest text-accent">Your pack</p>
        <p className="mt-0.5 text-base font-semibold text-text">{pack.business}</p>
        {pack.line && <p className="text-sm text-text-secondary">{pack.line}</p>}
      </div>
      <div className="border-b border-border px-4 py-3">
        <p className="mb-2 flex items-center gap-2 text-sm font-medium text-text"><Mic size={15} className="text-accent" /> Demo ad</p>
        <audio src={pack.audioUrl} controls preload="none" className="w-full" />
        {pack.script && (
          <>
            <button onClick={() => setOpen((v) => !v)} className="mt-2 text-xs text-text-muted underline-offset-4 hover:text-text hover:underline">{open ? "Hide the script" : "Read the script"}</button>
            {open && <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg bg-bg px-3 py-2 font-sans text-xs leading-relaxed text-text-secondary">{pack.script}</pre>}
          </>
        )}
      </div>
      {pack.identUrl && (
        <div className="border-b border-border px-4 py-3">
          <p className="mb-2 text-sm font-medium text-text">{pack.identProposed ? "Proposed brand ident" : "Their brand ident"}</p>
          <audio src={pack.identUrl} controls preload="none" className="w-full" />
          <p className="mt-1 text-xs text-text-muted">{pack.identProposed ? "A short sung ident of their name, which closes the ad. Every ad for them will end on it." : "Closes every ad for them."}</p>
        </div>
      )}
      {(pack.posts.length > 0 || pack.videoUrl) && (
        <div className="border-b border-border px-4 py-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-text"><Film size={15} className="text-accent" /> Social pack</p>
          {pack.videoUrl && <video src={pack.videoUrl} poster={pack.posts.find((p) => p.imageUrl)?.imageUrl} controls playsInline preload="none" className="mb-2 w-full rounded-lg border border-border" />}
          <div className="grid grid-cols-2 gap-2">
            {pack.posts.filter((p) => p.imageUrl).map((p, i) => (
              <a key={i} href={p.imageUrl} target="_blank" rel="noreferrer" title={p.caption}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.imageUrl} alt={p.title} loading="lazy" className="aspect-square w-full rounded-lg border border-border object-cover" />
              </a>
            ))}
          </div>
        </div>
      )}
      <a href={pack.deckUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 bg-accent px-4 py-3 text-sm font-bold text-bg hover:bg-accent-hover">
        <Presentation size={16} /> Open the pitch deck
      </a>
    </div>
  );
}

export default function DeskPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [station, setStation] = useState("");
  const [bad, setBad] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement | null>(null);
  const loaded = useRef(false);
  const storeKey = `desk-${token}`;

  // Who this Desk belongs to, and anything said earlier on this phone.
  useEffect(() => {
    fetch(`/api/desk/chat?token=${token}`, { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); setStation((await r.json()).stationName || ""); })
      .catch(() => setBad(true));
    try {
      const saved = JSON.parse(window.localStorage.getItem(storeKey) || "[]");
      if (Array.isArray(saved)) setItems(saved as Item[]);
    } catch { /* start fresh */ }
    loaded.current = true;
  }, [token, storeKey]);

  useEffect(() => {
    if (!loaded.current) return;
    try { window.localStorage.setItem(storeKey, JSON.stringify(items.slice(-60))); } catch { /* not kept on this phone */ }
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, storeKey]);

  // Watch any job still in production.
  const pending = items.filter((i): i is Extract<Item, { kind: "job" }> => i.kind === "job" && i.status === "in-production").map((i) => i.id).join(",");
  useEffect(() => {
    if (!pending) return;
    const ids = pending.split(",");
    const check = async () => {
      for (const id of ids) {
        try {
          const r = await fetch(`/api/desk/job?token=${token}&id=${id}`, { cache: "no-store" });
          if (!r.ok) continue;
          const d = await r.json();
          if (d.status === "ready" || d.status === "failed") {
            setItems((cur) => {
              const next = cur.map((i) => (i.kind === "job" && i.id === id ? { ...i, status: d.status, pack: d.result } : i));
              const business = d.result?.business;
              next.push({ kind: "text", role: "assistant", content: d.status === "ready" ? `Your ${business ? `${business} ` : ""}pack is ready.` : "Sorry, that one did not come through. Send the brief again and it will go straight back into production." });
              return next;
            });
          }
        } catch { /* try again on the next turn */ }
      }
    };
    const t = setInterval(check, 6000);
    return () => clearInterval(t);
  }, [pending, token]);

  // The client this chat is about, so the assistant keeps their sheet in mind from one message to the next.
  const clientOf = () => { try { return window.localStorage.getItem(storeKey + "-client") || ""; } catch { return ""; } };
  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setErr("");
    const next: Item[] = [...items, { kind: "text", role: "user", content: text }];
    setItems(next);
    setBusy(true);
    try {
      const messages = next.filter((i): i is Extract<Item, { kind: "text" }> => i.kind === "text").map((i) => ({ role: i.role, content: i.content }));
      const lastJob = [...next].reverse().find((i) => i.kind === "job");
      const r = await fetch("/api/desk/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, messages, lastJobId: lastJob && lastJob.kind === "job" ? lastJob.id : undefined, clientId: clientOf() || undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Ciara could not answer just now. Try again.");
      try { window.localStorage.setItem(storeKey + "-client", typeof d.clientId === "string" ? d.clientId : ""); } catch { /* not kept on this phone */ }
      setItems((cur) => {
        const out: Item[] = [...cur, { kind: "text", role: "assistant", content: String(d.reply || "") }];
        if (d.ident?.url) out.push({ kind: "ident", url: String(d.ident.url) });
        if (d.job?.id) out.push({ kind: "job", id: d.job.id, promisedAt: d.job.promisedAt, status: "in-production" });
        return out;
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ciara could not answer just now. Try again.");
    }
    setBusy(false);
  }, [draft, busy, items, token]);

  if (bad) return <div className="flex min-h-screen items-center justify-center bg-bg px-6 text-center text-text-secondary">This link is not valid. Ask your sales manager for the right one.</div>;

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col bg-bg text-text">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-bg px-4 py-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 text-accent"><Mic size={18} /></div>
        <div>
          <p className="text-base font-semibold leading-tight">Ciara</p>
          <p className="text-xs text-text-muted">{station ? `Commercial production assistant · ${station}` : "Commercial production assistant"}</p>
        </div>
      </header>

      <main className="flex-1 space-y-3 px-4 py-4">
        <p className="pb-1 text-center text-[11px] uppercase tracking-widest text-text-muted">Creative Ideas, Audio and Radio Advertising</p>
        <div className="max-w-[85%] rounded-2xl bg-bg-card px-4 py-2.5 text-sm leading-relaxed text-text">
          Hello, I&apos;m Ciara{station ? `, the commercial production assistant for ${station}` : ", your commercial production assistant"}. Tell me who you&apos;re seeing and what they want to promote, and I&apos;ll get a demo ad, social posts and a pitch deck made for you.
        </div>
        {items.map((i, k) =>
          i.kind === "text" ? (
            <div key={k} className={cn("flex", i.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed", i.role === "user" ? "bg-accent text-bg" : "bg-bg-card text-text")}>{i.content}</div>
            </div>
          ) : i.kind === "ident" ? (
            <div key={k} className="w-full max-w-md rounded-2xl border border-border bg-bg-card px-4 py-3">
              <p className="mb-2 text-sm font-medium text-text">Brand ident</p>
              <audio src={i.url} controls preload="none" className="w-full" />
            </div>
          ) : i.status === "ready" && i.pack ? (
            <PackCard key={k} pack={i.pack} />
          ) : i.status === "failed" ? null : (
            <p key={k} className="flex items-center justify-center gap-2 py-1 text-xs text-text-muted"><Clock size={13} /> In production · ready by {clock(i.promisedAt)}</p>
          )
        )}
        {busy && <p className="flex items-center gap-2 text-xs text-text-muted"><Loader2 size={13} className="animate-spin" /> Ciara is replying…</p>}
        {err && <p className="text-xs text-red-400">{err}</p>}
        <div ref={end} />
      </main>

      <footer className="sticky bottom-0 border-t border-border bg-bg px-3 py-3">
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-bg-card px-3 py-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            rows={1}
            maxLength={2000}
            placeholder="Ask for a demo, a deck or a change"
            className="max-h-32 min-h-[24px] flex-1 resize-none bg-transparent text-base text-text placeholder:text-text-muted focus:outline-none"
          />
          <button onClick={() => void send()} disabled={busy || !draft.trim()} aria-label="Send" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-bg disabled:opacity-40">
            <ArrowUp size={18} />
          </button>
        </div>
      </footer>
    </div>
  );
}
