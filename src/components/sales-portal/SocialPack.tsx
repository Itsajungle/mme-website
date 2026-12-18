"use client";

// The social side of a prospect's campaign: posts and a video clip made from their spec ad,
// for their own pages and for the station's pages.

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Prospect, SpecAd } from "@/lib/sales-portal/prospects";

interface Post { where: "client" | "station"; title: string; caption: string; hashtags: string[]; useClip: boolean; approved: boolean }
interface Pack { id: string; prospect_id: string; spec_ad_id: string | null; line: string | null; posts: Post[]; card_file: string | null; clip_file: string | null; created_at: string }

const file = (name: string) => `/api/audio/serve?file=${encodeURIComponent(name)}`;

export function SocialPack({ prospect, ads, stationId, stationName }: { prospect: Prospect; ads: SpecAd[]; stationId: string; stationName: string }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [adId, setAdId] = useState(ads[0]?.id || "");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/sales-portal/social-pack?station=${encodeURIComponent(stationId)}`, { cache: "no-store" });
      const d = await res.json();
      if (res.ok) setPacks(((d.packs || []) as Pack[]).filter((p) => p.prospect_id === prospect.id));
    } catch { /* leave the list as it is */ }
  }, [stationId, prospect.id]);

  useEffect(() => { void load(); }, [load]);

  async function make() {
    if (!adId) return;
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/sales-portal/social-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ station: stationId, stationName, prospectId: prospect.id, specAdId: adId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not make the social pack");
      if (d.clipMade === false) setErr("The posts are ready, but the video clip could not be made this time.");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not make the social pack");
    }
    setBusy(false);
  }

  async function approve(pack: Pack, index: number, approved: boolean) {
    setPacks((cur) => cur.map((p) => (p.id === pack.id ? { ...p, posts: p.posts.map((x, k) => (k === index ? { ...x, approved } : x)) } : p)));
    const res = await fetch("/api/sales-portal/social-pack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve", station: stationId, id: pack.id, index, approved }),
    }).catch(() => null);
    if (!res || !res.ok) { setErr("That could not be saved. Try again."); void load(); }
  }

  const copy = (key: string, post: Post) => {
    void navigator.clipboard?.writeText([post.caption, post.hashtags.join(" ")].filter(Boolean).join("\n\n")).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    });
  };

  return (
    <div>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">Social pack for {prospect.name || "this prospect"}</h4>
      <div className="rounded-lg border border-border bg-bg-deep p-3">
        <p className="text-xs text-text-muted">
          The same idea and the same line as the radio ad, as posts for their own pages and for {stationName}&apos;s pages, with the ad as a video clip.
        </p>
        {ads.length === 0 ? (
          <p className="mt-2 text-xs text-text-muted">Make a spec ad first. The social pack is built from it.</p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {ads.length > 1 && (
              <select value={adId} onChange={(e) => setAdId(e.target.value)} className="max-w-xs rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text">
                {ads.map((a) => (
                  <option key={a.id} value={a.id}>
                    {new Date(a.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {(a.keyMessage || a.advertiserName).slice(0, 50)}
                  </option>
                ))}
              </select>
            )}
            <button onClick={() => void make()} disabled={busy || !adId} className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
              {busy ? "Making the posts and the clip…" : packs.length ? "Make another social pack" : "Make the social pack"}
            </button>
            {busy && <span className="text-xs text-text-muted">About a minute.</span>}
          </div>
        )}
        {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
      </div>

      {packs.map((pack) => (
        <div key={pack.id} className="mt-3 rounded-lg border border-border bg-bg-deep p-3">
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            <div className="space-y-2">
              {pack.clip_file ? (
                <video src={file(pack.clip_file)} poster={pack.card_file ? file(pack.card_file) : undefined} controls playsInline preload="none" className="w-full rounded-lg border border-border" />
              ) : pack.card_file ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file(pack.card_file)} alt={pack.line || "Social card"} className="w-full rounded-lg border border-border" />
              ) : null}
              <div className="flex flex-wrap gap-2">
                {pack.clip_file && <a href={file(pack.clip_file)} download className="rounded-lg border border-border px-2.5 py-1 text-xs text-text hover:border-accent">Video clip</a>}
                {pack.card_file && <a href={file(pack.card_file)} download className="rounded-lg border border-border px-2.5 py-1 text-xs text-text hover:border-accent">Picture</a>}
              </div>
              {pack.line && <p className="text-xs text-text-muted">The line: <span className="text-text">{pack.line}</span></p>}
            </div>
            <div className="space-y-2">
              {pack.posts.map((post, k) => {
                const key = `${pack.id}-${k}`;
                return (
                  <div key={key} className="rounded-lg border border-border bg-bg px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", post.where === "station" ? "bg-amber-400/15 text-amber-300" : "bg-accent/15 text-accent")}>
                        {post.where === "station" ? `${stationName}'s pages · paid partnership` : "Their own pages"}
                      </span>
                      <span className="text-xs font-medium text-text">{post.title}</span>
                      {post.useClip && <span className="text-[10px] text-text-muted">with the video clip</span>}
                      <span className="flex-1" />
                      <button onClick={() => copy(key, post)} className="flex items-center gap-1 text-xs text-text-muted hover:text-text">
                        {copied === key ? <Check size={12} /> : <Copy size={12} />} {copied === key ? "Copied" : "Copy"}
                      </button>
                      {prospect.isClient && (
                        <button onClick={() => void approve(pack, k, !post.approved)}
                          className={cn("rounded-lg border px-2.5 py-1 text-xs font-medium", post.approved ? "border-accent bg-accent/15 text-accent" : "border-border text-text hover:border-accent")}>
                          {post.approved ? "Approved" : "Approve"}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">{post.caption}</p>
                    {post.hashtags.length > 0 && <p className="mt-1 text-xs text-accent/80">{post.hashtags.join(" ")}</p>}
                  </div>
                );
              })}
              <p className="text-[11px] text-text-muted">
                {prospect.isClient
                  ? "Approved posts are held here ready to go. Publishing starts once their pages and the station's pages are connected."
                  : "When they say yes, mark them as a client above and these posts wait here for approval."}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
