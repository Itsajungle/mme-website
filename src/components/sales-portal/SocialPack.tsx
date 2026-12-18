"use client";

// The social side of a prospect's campaign: posts with their own pictures and a video, made from
// their demo ad in their brand's colours and look, for their own pages and for the station's pages.

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Film, Loader2, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Prospect, SpecAd } from "@/lib/sales-portal/prospects";

interface Post {
  where: "client" | "station"; title: string; caption: string; hashtags: string[]; useClip: boolean; approved: boolean;
  image_file?: string | null; image_source?: "made" | "library" | "card";
}
interface Pack { id: string; prospect_id: string; spec_ad_id: string | null; line: string | null; posts: Post[]; card_file: string | null; clip_file: string | null; created_at: string }

const file = (name: string) => `/api/audio/serve?file=${encodeURIComponent(name)}`;

export function SocialPack({ prospect, ads, stationId, stationName, onBrandSuggested }: {
  prospect: Prospect; ads: SpecAd[]; stationId: string; stationName: string; onBrandSuggested?: (b: { primary: string; accent: string; look: string; tone: string }) => void;
}) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [busy, setBusy] = useState<"" | "posts" | "video">("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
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

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/sales-portal/social-pack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ station: stationId, ...body }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "That did not work. Try again.");
    return d;
  };

  async function makeVideo(id: string) {
    setBusy("video");
    try {
      await post({ action: "video", id });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The video could not be made");
    }
    setBusy("");
  }

  async function make() {
    if (!adId) return;
    setBusy("posts");
    setErr("");
    setNote("");
    try {
      const d = await post({ stationName, prospectId: prospect.id, specAdId: adId });
      const p = d.pictures || {};
      const bits: string[] = [];
      if (d.brandSuggested) bits.push("No brand guidelines were on the record, so a set was suggested and saved there for you to correct.");
      if (p.library) bits.push(`${p.library} picture${p.library === 1 ? " came" : "s came"} from the free picture libraries because one could not be made.`);
      if (p.card) bits.push(`${p.card} post${p.card === 1 ? " has" : "s have"} a plain card because no picture could be found.`);
      setNote(bits.join(" "));
      await load();
      if (d.brandSuggested && d.brand) onBrandSuggested?.(d.brand);
      if (d.pack?.id) await makeVideo(String(d.pack.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not make the social pack");
    }
    setBusy("");
  }

  async function approve(pack: Pack, index: number, approved: boolean) {
    setPacks((cur) => cur.map((p) => (p.id === pack.id ? { ...p, posts: p.posts.map((x, k) => (k === index ? { ...x, approved } : x)) } : p)));
    try { await post({ action: "approve", id: pack.id, index, approved }); } catch { setErr("That could not be saved. Try again."); void load(); }
  }

  const copy = (key: string, p: Post) => {
    void navigator.clipboard?.writeText([p.caption, p.hashtags.join(" ")].filter(Boolean).join("\n\n")).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    });
  };

  return (
    <div>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">Social pack for {prospect.name || "this prospect"}</h4>
      <div className="rounded-lg border border-border bg-bg-deep p-3">
        <p className="text-xs text-text-muted">
          The same idea and the same line as the radio ad, as posts with their own pictures in the brand&apos;s colours and look, and a video with the ad as its soundtrack.
          For their own pages and for {stationName}&apos;s pages.
        </p>
        {ads.length === 0 ? (
          <p className="mt-2 text-xs text-text-muted">Make a demo ad first. The social pack is built from it.</p>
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
            <button onClick={() => void make()} disabled={!!busy || !adId} className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
              {busy === "posts" ? "Writing the posts and making the pictures…" : busy === "video" ? "Cutting the video…" : packs.length ? "Make another social pack" : "Make the social pack"}
            </button>
            {busy && <span className="text-xs text-text-muted">About a minute and a half in all.</span>}
          </div>
        )}
        {note && <p className="mt-2 text-xs text-amber-300">{note}</p>}
        {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
      </div>

      {packs.map((pack) => (
        <div key={pack.id} className="mt-3 rounded-lg border border-border bg-bg-deep p-3">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {pack.line && <p className="text-sm text-text"><span className="text-text-muted">The line:</span> {pack.line}</p>}
            <span className="flex-1" />
            {pack.clip_file ? (
              <a href={file(pack.clip_file)} download className="rounded-lg border border-border px-2.5 py-1 text-xs text-text hover:border-accent">Download the video</a>
            ) : (
              <button onClick={() => void makeVideo(pack.id)} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-text hover:border-accent disabled:opacity-50">
                <Film size={12} /> Make the video
              </button>
            )}
          </div>
          {pack.clip_file && (
            <video src={file(pack.clip_file)} poster={pack.card_file ? file(pack.card_file) : undefined} controls playsInline preload="none" className="mb-3 w-full max-w-sm rounded-lg border border-border" />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {pack.posts.map((p, k) => {
              const key = `${pack.id}-${k}`;
              return (
                <div key={key} className="overflow-hidden rounded-lg border border-border bg-bg">
                  {p.image_file && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={file(p.image_file)} alt={p.title} loading="lazy" className="aspect-square w-full object-cover" />
                  )}
                  <div className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", p.where === "station" ? "bg-amber-400/15 text-amber-300" : "bg-accent/15 text-accent")}>
                        {p.where === "station" ? `${stationName}'s pages · paid partnership` : "Their own pages"}
                      </span>
                      <span className="text-xs font-medium text-text">{p.title}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">{p.caption}</p>
                    {p.hashtags.length > 0 && <p className="mt-1 text-xs text-accent/80">{p.hashtags.join(" ")}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button onClick={() => copy(key, p)} className="flex items-center gap-1 text-xs text-text-muted hover:text-text">
                        {copied === key ? <Check size={12} /> : <Copy size={12} />} {copied === key ? "Copied" : "Copy the words"}
                      </button>
                      {p.image_file && <a href={file(p.image_file)} download className="text-xs text-text-muted hover:text-text">Download the picture</a>}
                      <span className="flex-1" />
                      {prospect.isClient && (
                        <button onClick={() => void approve(pack, k, !p.approved)}
                          className={cn("rounded-lg border px-2.5 py-1 text-xs font-medium", p.approved ? "border-accent bg-accent/15 text-accent" : "border-border text-text hover:border-accent")}>
                          {p.approved ? "Approved" : "Approve"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-text-muted">
            {prospect.isClient
              ? "Approved posts are held here ready to go. Publishing starts once their pages and the station's pages are connected."
              : "When they say yes, mark them as a client below and these posts wait here for approval."}
          </p>
        </div>
      ))}
    </div>
  );
}
