"use client";

// The pitch deck. A rep presents it full screen and can send the same link afterwards.
// It is built from the station's own profile, the prospect and the spec ad. A slide with nothing to say is left out.

import { use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, Maximize2, Minimize2, Pause, Play, Printer } from "lucide-react";
import { downloadPitchPptx } from "@/lib/sales-portal/pitch-pptx";
import { JOINED_UP_RESEARCH } from "@/lib/sales-portal/research";
import { cn } from "@/lib/utils";

interface PitchData {
  stationName: string;
  prospectName: string;
  repName: string;
  date: string;
  package: { headline?: string; lines?: { label: string; price: string }[]; total?: string; note?: string };
  ad: { audioUrl: string; script: string; duration: number | null } | null;
  social?: { line: string; cardUrl: string; clipUrl: string; posts: { where: string; caption: string; imageUrl?: string }[] } | null;
  station: {
    strapline: string; sound: string; coverage: string; towns: string; audienceAge: string; audience: string;
    weeklyReach: string; listeningHours: string; figuresSource: string; sonicLogoUrl: string; salesContact: string;
  } | null;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-4 text-xs font-bold uppercase tracking-[0.25em] text-accent sm:text-sm">{children}</p>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-bg-card px-6 py-5">
      <p className="text-[11px] font-bold uppercase tracking-widest text-text-muted">{label}</p>
      <p className="mt-2 text-lg leading-snug text-text sm:text-xl">{value}</p>
    </div>
  );
}

export default function PitchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<PitchData | null>(null);
  const [error, setError] = useState("");
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);
  const [pptBusy, setPptBusy] = useState(false);
  const [pptErr, setPptErr] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let off = false;
    fetch(`/api/pitch/${token}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Could not open this pitch");
        if (!off) setData(d as PitchData);
      })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Could not open this pitch"); });
    return () => { off = true; audio.current?.pause(); };
  }, [token]);

  const toggle = useCallback((url: string) => {
    if (playing === url) { audio.current?.pause(); setPlaying(null); return; }
    audio.current?.pause();
    const a = new Audio(url);
    audio.current = a;
    setPlaying(url);
    a.onended = () => setPlaying((cur) => (cur === url ? null : cur));
    a.play().catch(() => setPlaying(null));
  }, [playing]);

  const slides = useMemo(() => {
    if (!data) return [] as { key: string; body: ReactNode }[];
    const s = data.station;
    const pkg = data.package || {};
    const lines = pkg.lines || [];
    const out: { key: string; body: ReactNode }[] = [];
    const station = data.stationName || "the station";
    const day = data.date ? new Date(data.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

    out.push({
      key: "title",
      body: (
        <div className="text-center">
          <Eyebrow>{station}</Eyebrow>
          <h1 className="font-heading text-4xl font-bold leading-tight text-text sm:text-6xl lg:text-7xl">{data.prospectName}</h1>
          <p className="mx-auto mt-6 max-w-2xl text-xl text-text-secondary sm:text-2xl">on {station}</p>
          {s?.strapline && <p className="mt-10 text-lg italic text-accent sm:text-xl">{s.strapline}</p>}
          <p className="mt-12 text-sm text-text-muted">{[data.repName && `Prepared by ${data.repName}`, day].filter(Boolean).join(" · ")}</p>
        </div>
      ),
    });

    if (s && (s.sound || s.coverage || s.towns || s.sonicLogoUrl)) {
      out.push({
        key: "station",
        body: (
          <div>
            <Eyebrow>The station</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">{station}</h2>
            {s.sound && <p className="mt-5 max-w-3xl text-xl leading-relaxed text-text-secondary sm:text-2xl">{s.sound}</p>}
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {s.coverage && <Fact label="Area served" value={s.coverage} />}
              {s.towns && <Fact label="Places our listeners know" value={s.towns} />}
            </div>
            {s.sonicLogoUrl && (
              <button onClick={() => toggle(s.sonicLogoUrl)} className="mt-8 flex items-center gap-3 rounded-full border border-accent/50 px-6 py-3 text-base font-medium text-accent hover:bg-accent/10 print:hidden">
                {playing === s.sonicLogoUrl ? <Pause size={18} /> : <Play size={18} />}
                Hear the station
              </button>
            )}
          </div>
        ),
      });
    }

    if (s && (s.audienceAge || s.audience || s.weeklyReach || s.listeningHours)) {
      out.push({
        key: "audience",
        body: (
          <div>
            <Eyebrow>Who is listening</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">The people you want to reach</h2>
            {s.audience && <p className="mt-5 max-w-3xl text-xl leading-relaxed text-text-secondary sm:text-2xl">{s.audience}</p>}
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {s.audienceAge && <Fact label="Core age" value={s.audienceAge} />}
              {s.weeklyReach && <Fact label="Weekly reach" value={s.weeklyReach} />}
              {s.listeningHours && <Fact label="Listening hours" value={s.listeningHours} />}
            </div>
            {(s.weeklyReach || s.listeningHours) && s.figuresSource && <p className="mt-4 text-sm text-text-muted">Source: {s.figuresSource}</p>}
          </div>
        ),
      });
    }

    if (data.ad) {
      const ad = data.ad;
      out.push({
        key: "ad",
        body: (
          <div className="text-center">
            <Eyebrow>What you could sound like</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">{data.prospectName}, on air</h2>
            <button
              onClick={() => toggle(ad.audioUrl)}
              className="mx-auto mt-10 flex h-36 w-36 items-center justify-center rounded-full bg-accent text-bg shadow-[0_0_80px_rgba(0,255,150,0.25)] transition-transform hover:scale-105 sm:h-44 sm:w-44 print:hidden"
              aria-label={playing === ad.audioUrl ? "Pause the ad" : "Play the ad"}
            >
              {playing === ad.audioUrl ? <Pause size={64} /> : <Play size={64} className="ml-2" />}
            </button>
            <p className="mt-6 text-base text-text-muted">{ad.duration ? `${ad.duration} seconds, made` : "Made"} for {data.prospectName}.</p>
            {ad.script && (
              <div className="mt-6">
                <button onClick={() => setShowScript((v) => !v)} className="text-sm text-text-secondary underline-offset-4 hover:text-text hover:underline print:hidden">
                  {showScript ? "Hide the script" : "Read the script"}
                </button>
                <pre className={cn("mx-auto mt-4 max-h-64 max-w-2xl overflow-y-auto whitespace-pre-wrap rounded-2xl border border-border bg-bg-card px-6 py-4 text-left font-sans text-sm leading-relaxed text-text-secondary print:block print:max-h-none", !showScript && "hidden")}>{ad.script}</pre>
              </div>
            )}
          </div>
        ),
      });
    }

    if (data.social && (data.social.cardUrl || data.social.posts.length > 0)) {
      const so = data.social;
      out.push({
        key: "social",
        body: (
          <div>
            <Eyebrow>Hear it, then see it</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">The same idea on social</h2>
            <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,340px)_1fr]">
              <div>
                {so.clipUrl && (
                  <video src={so.clipUrl} poster={so.cardUrl || undefined} controls playsInline preload="none" className="w-full rounded-2xl border border-border print:hidden" />
                )}
                {so.cardUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={so.cardUrl} alt={so.line} className={cn("w-full rounded-2xl border border-border", so.clipUrl && "hidden print:block")} />
                )}
              </div>
              <div className="space-y-4">
                {so.posts.map((p, k) => (
                  <div key={k} className="flex gap-4 rounded-2xl border border-border bg-bg-card p-4">
                    {p.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt="" className="h-32 w-32 shrink-0 rounded-xl object-cover sm:h-40 sm:w-40" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-accent">{p.where === "station" ? `On ${station}'s pages` : "On your own pages"}</p>
                      <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-base leading-relaxed text-text-secondary">{p.caption}</p>
                    </div>
                  </div>
                ))}
                <div className="flex items-baseline justify-between gap-6 rounded-2xl border border-accent/50 bg-accent/5 px-5 py-4">
                  <p className="text-base text-text">Your social ads made for you, on your pages and ours</p>
                  <p className="shrink-0 font-mono text-xl font-bold text-accent">X per month</p>
                </div>
              </div>
            </div>
          </div>
        ),
      });
      out.push({
        key: "why-both",
        body: (
          <div>
            <Eyebrow>Why both</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">One message, heard and seen</h2>
            <div className="mt-8 space-y-4">
              {JOINED_UP_RESEARCH.map((r) => (
                <div key={r.url} className="flex flex-col gap-2 rounded-2xl border border-border bg-bg-card px-6 py-5 sm:flex-row sm:gap-6">
                  <p className="shrink-0 font-heading text-3xl font-bold text-accent sm:w-48">{r.figure}</p>
                  <div>
                    <p className="text-lg leading-snug text-text">{r.finding}</p>
                    <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 block text-sm text-text-muted underline-offset-4 hover:underline">Source: {r.source}</a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ),
      });
    }

    if (lines.length > 0 || pkg.total || pkg.headline) {
      out.push({
        key: "plan",
        body: (
          <div>
            <Eyebrow>The plan</Eyebrow>
            <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">{pkg.headline || `A campaign for ${data.prospectName}`}</h2>
            {lines.length > 0 && (
              <div className="mt-8 overflow-hidden rounded-2xl border border-border">
                {lines.map((l, k) => (
                  <div key={k} className={cn("flex items-baseline justify-between gap-6 bg-bg-card px-6 py-4", k > 0 && "border-t border-border")}>
                    <p className="text-lg text-text sm:text-xl">{l.label}</p>
                    <p className="shrink-0 font-mono text-lg font-bold text-text sm:text-xl">{l.price}</p>
                  </div>
                ))}
              </div>
            )}
            {pkg.total && (
              <div className="mt-4 flex items-baseline justify-between gap-6 rounded-2xl border border-accent/50 bg-accent/5 px-6 py-5">
                <p className="text-lg font-bold uppercase tracking-wider text-accent">Total</p>
                <p className="font-mono text-2xl font-bold text-accent sm:text-3xl">{pkg.total}</p>
              </div>
            )}
          </div>
        ),
      });
    }

    out.push({
      key: "next",
      body: (
        <div className="text-center">
          <Eyebrow>Next steps</Eyebrow>
          <h2 className="font-heading text-3xl font-bold text-text sm:text-5xl">Let&apos;s get {data.prospectName} on air</h2>
          {pkg.note && <p className="mx-auto mt-6 max-w-2xl whitespace-pre-wrap text-xl leading-relaxed text-text-secondary sm:text-2xl">{pkg.note}</p>}
          <p className="mt-10 text-lg text-text">{[data.repName, s?.salesContact].filter(Boolean).join(" · ")}</p>
          <p className="mt-2 text-base text-text-muted">{station}</p>
        </div>
      ),
    });

    return out;
  }, [data, playing, showScript, toggle]);

  const go = useCallback((d: number) => setI((cur) => Math.max(0, Math.min(slides.length - 1, cur + d))), [slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
    };
    const onFull = () => setFull(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFull);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFull); };
  }, [go]);

  if (error) {
    return <div className="flex min-h-screen items-center justify-center bg-bg px-6 text-center text-text-secondary">{error}</div>;
  }
  if (!data) {
    return <div className="flex min-h-screen items-center justify-center bg-bg text-text-muted">Opening the pitch…</div>;
  }

  return (
    <div className="min-h-screen bg-bg text-text">
      {slides.map((s, k) => (
        <section
          key={s.key}
          className={cn(
            "min-h-screen items-center justify-center px-6 py-16 sm:px-16 print:flex print:min-h-0 print:break-after-page print:py-24",
            k === i ? "flex" : "hidden"
          )}
        >
          <div className="w-full max-w-5xl">{s.body}</div>
        </section>
      ))}

      {/* Presenter controls */}
      <div className="fixed inset-x-0 bottom-0 flex items-center justify-between gap-4 px-5 py-4 print:hidden">
        <div className="flex items-center gap-1.5">
          {slides.map((s, k) => (
            <button key={s.key} onClick={() => setI(k)} aria-label={`Slide ${k + 1}`} className={cn("h-1.5 rounded-full transition-all", k === i ? "w-8 bg-accent" : "w-3 bg-white/20 hover:bg-white/40")} />
          ))}
          <span className="ml-3 font-mono text-xs text-text-muted">{i + 1} / {slides.length}</span>
        </div>
        <div className="flex items-center gap-2">
          {pptErr && <span className="text-xs text-red-400">{pptErr}</span>}
          <button
            onClick={async () => {
              setPptBusy(true);
              setPptErr("");
              try { await downloadPitchPptx(data); } catch { setPptErr("The PowerPoint could not be made. Try again."); }
              setPptBusy(false);
            }}
            disabled={pptBusy}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-xs font-medium text-text-muted hover:text-text disabled:opacity-50"
            title="Download this pitch as a PowerPoint file, with the ad inside it"
          >
            {pptBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            PowerPoint
          </button>
          <button onClick={() => window.print()} className="rounded-lg border border-border p-2.5 text-text-muted hover:text-text" aria-label="Print or save as PDF" title="Print or save as PDF">
            <Printer size={16} />
          </button>
          <button
            onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); }}
            className="rounded-lg border border-border p-2.5 text-text-muted hover:text-text" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"}
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button onClick={() => go(-1)} disabled={i === 0} className="rounded-lg border border-border p-2.5 text-text hover:border-accent disabled:opacity-30" aria-label="Previous slide">
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => go(1)} disabled={i === slides.length - 1} className="rounded-lg bg-accent p-2.5 text-bg hover:bg-accent-hover disabled:opacity-30" aria-label="Next slide">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
