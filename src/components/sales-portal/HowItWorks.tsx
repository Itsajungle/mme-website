"use client";

// "How it works": the whole sales journey, played through with a made-up station and a made-up business.
// The audio and the pitch are the real thing, made by the platform.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Building2, FileText, Mic, Pause, Play, Presentation, Radio, RotateCcw, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Tab = "profile" | "pipeline" | "assistant" | "studio" | "pitch";

interface Demo {
  ready: boolean;
  stationName?: string;
  station?: {
    strapline: string; sound: string; coverage: string; towns: string; audienceAge: string; audience: string;
    weeklyReach: string; listeningHours: string; figuresSource: string; sonicLogoUrl: string;
  } | null;
  prospect?: { name: string; sector: string; location: string; website: string; contactName: string; contactRole: string; offer: string; notes: string } | null;
  ad?: { audioUrl: string; script: string; duration: number | null; score: number | null } | null;
  pitch?: { token: string; package: { headline?: string; lines?: { label: string; price: string }[]; total?: string } } | null;
}

const STEP_SECONDS = 11;

const STEPS: { key: string; title: string; line: string; icon: typeof Radio; tab: Tab; cta: string }[] = [
  { key: "station", title: "The station", line: "Filled in once, used everywhere", icon: Radio, tab: "profile", cta: "Fill in your station profile" },
  { key: "prospect", title: "The prospect", line: "A local business, written up", icon: Search, tab: "pipeline", cta: "Open the pipeline" },
  { key: "case", title: "The business case", line: "Why radio, why this station", icon: FileText, tab: "assistant", cta: "See the Sales Assistant" },
  { key: "ad", title: "The spec ad", line: "Their own ad, in minutes", icon: Mic, tab: "studio", cta: "Make a spec ad" },
  { key: "pitch", title: "The pitch", line: "A deck the rep presents", icon: Presentation, tab: "pipeline", cta: "Build a pitch on a prospect" },
];

function Row({ label, value, delay }: { label: string; value?: string | null; delay: number }) {
  if (!value) return null;
  return (
    <motion.div initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay, duration: 0.45 }} className="rounded-xl border border-border bg-bg-deep px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">{label}</p>
      <p className="mt-1 text-sm leading-snug text-text">{value}</p>
    </motion.div>
  );
}

function PlayButton({ playing, onClick, label, big }: { playing: boolean; onClick: () => void; label: string; big?: boolean }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-3 rounded-full font-medium transition-transform hover:scale-[1.03]", big ? "bg-accent px-7 py-4 text-base text-bg shadow-[0_0_50px_rgba(0,255,150,0.25)]" : "border border-accent/50 px-5 py-2.5 text-sm text-accent hover:bg-accent/10")}>
      {playing ? <Pause size={big ? 22 : 16} /> : <Play size={big ? 22 : 16} />}
      {playing ? "Pause" : label}
    </button>
  );
}

export function HowItWorks({ stationName, onGo }: { stationName: string; onGo: (tab: Tab) => void }) {
  const [demo, setDemo] = useState<Demo | null>(null);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(true);
  const [tick, setTick] = useState(0); // tenths of a second into the current step
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let off = false;
    fetch("/api/sales-portal/how-it-works", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (!off) setDemo(d as Demo); })
      .catch(() => { if (!off) setDemo({ ready: false }); });
    return () => { off = true; audio.current?.pause(); };
  }, []);

  // The walkthrough plays itself. It waits while audio is playing so nothing is cut off.
  useEffect(() => {
    if (!running || playing) return;
    const t = setInterval(() => setTick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [running, playing]);

  useEffect(() => {
    if (tick < STEP_SECONDS * 10) return;
    setTick(0);
    setStep((s) => {
      if (s >= STEPS.length - 1) { setRunning(false); return s; }
      return s + 1;
    });
  }, [tick]);

  const go = (i: number) => { audio.current?.pause(); setPlaying(null); setStep(i); setTick(0); };

  const toggle = (url: string) => {
    if (playing === url) { audio.current?.pause(); setPlaying(null); return; }
    audio.current?.pause();
    const a = new Audio(url);
    audio.current = a;
    setPlaying(url);
    a.onended = () => setPlaying((cur) => (cur === url ? null : cur));
    a.play().catch(() => setPlaying(null));
  };

  const s = demo?.station;
  const p = demo?.prospect;
  const ad = demo?.ad;
  const pitch = demo?.pitch;
  const demoStation = demo?.stationName || "Saltgate Sound";

  const scriptLines = useMemo(
    () => (ad?.script || "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("[")).slice(0, 7),
    [ad?.script]
  );

  const body: Record<string, ReactNode> = {
    station: (
      <div className="space-y-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-2xl font-bold text-text">{demoStation}</h3>
            {s?.strapline && <p className="text-sm italic text-accent">{s.strapline}</p>}
          </div>
          {s?.sonicLogoUrl && <PlayButton playing={playing === s.sonicLogoUrl} onClick={() => toggle(s.sonicLogoUrl)} label="Hear the station jingle" />}
        </motion.div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Row label="The sound" value={s?.sound} delay={0.3} />
          <Row label="Area served" value={s?.coverage} delay={0.9} />
          <Row label="Places listeners know" value={s?.towns} delay={1.5} />
          <Row label="Who listens" value={[s?.audienceAge, s?.audience].filter(Boolean).join(". ")} delay={2.1} />
          <Row label="Weekly reach" value={s?.weeklyReach} delay={2.7} />
          <Row label="Listening hours" value={s?.listeningHours} delay={3.3} />
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4 }} className="text-xs text-text-muted">
          The station fills this in once. Every script, spec ad and pitch draws on it, so nothing is typed twice and nothing is invented.
        </motion.p>
      </div>
    ),
    prospect: (
      <div className="space-y-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10"><Building2 size={20} className="text-accent" /></div>
          <div>
            <h3 className="font-heading text-2xl font-bold text-text">{p?.name || "A local business"}</h3>
            <p className="text-sm text-text-muted">{[p?.sector, p?.location].filter(Boolean).join(" · ")}</p>
          </div>
        </motion.div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Row label="Who to talk to" value={[p?.contactName, p?.contactRole].filter(Boolean).join(", ")} delay={0.4} />
          <Row label="Website" value={p?.website} delay={1.0} />
          <Row label="What they could advertise" value={p?.offer} delay={1.6} />
          <Row label="What we know" value={p?.notes} delay={2.4} />
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.4 }} className="text-xs text-text-muted">
          Every lead has a record like this and sits on the pipeline and The Pitch. Today the rep writes it up. Finding prospects and contacts automatically is the next part to be built.
        </motion.p>
      </div>
    ),
    case: (
      <div className="space-y-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <h3 className="font-heading text-2xl font-bold text-text">Why {p?.name || "this business"} should be on {demoStation}</h3>
          <p className="mt-1 inline-block rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-0.5 text-[11px] font-medium text-amber-300">Example. This step is being built</p>
        </motion.div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Row label="Their situation" value="A family chip shop on the harbour. Friday is the big night, and the new retail park has pulled early-evening trade away from the front." delay={0.4} />
          <Row label="The fit" value={`The people ${demoStation} reaches live within twenty minutes of the shop and are deciding what to do about tea on a Friday afternoon.`} delay={1.2} />
          <Row label="The idea" value="Own Friday teatime. A family having the same argument every week about what to eat, settled by one offer." delay={2.0} />
          <Row label="The plan" value="Four weeks, afternoons and drive time, heaviest on Thursdays and Fridays. One ad, one offer, one thing to do." delay={2.8} />
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.8 }} className="text-xs text-text-muted">
          The case is argued from the station&apos;s own profile and what the rep knows about the business. No figure appears without its source.
        </motion.p>
      </div>
    ),
    ad: (
      <div className="space-y-4">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-heading text-2xl font-bold text-text">{p?.name || "The business"}, on air</h3>
            <p className="text-sm text-text-muted">
              {ad?.duration ? `${ad.duration} seconds. ` : ""}Written, cast, voiced and mixed by the platform, and closed with the station&apos;s own jingle.
            </p>
          </div>
          {ad?.audioUrl && <PlayButton big playing={playing === ad.audioUrl} onClick={() => toggle(ad.audioUrl)} label="Play the ad" />}
        </motion.div>
        <div className="space-y-2">
          {scriptLines.map((l, i) => (
            <motion.p key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.7 }}
              className={cn("rounded-lg px-4 py-2 text-sm", l.startsWith("VOICE") ? "text-[11px] font-bold uppercase tracking-wider text-accent" : "border border-border bg-bg-deep text-text")}>
              {l.replace(/^VOICE\s*[\u2014\u2013-]?\s*/, "").replace(/:$/, "").replace(/^"|"$/g, "") || "Voice"}
            </motion.p>
          ))}
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 5.5 }} className="text-xs text-text-muted">
          One click makes it. The Full studio lets the rep choose every voice, rewrite any line, add a sung jingle and remix.
        </motion.p>
      </div>
    ),
    pitch: (
      <div className="space-y-4">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-heading text-2xl font-bold text-text">{pitch?.package?.headline || "The pitch"}</h3>
            <p className="text-sm text-text-muted">A deck the rep presents, with the ad inside it. Also a PowerPoint file, a PDF, or a link to send.</p>
          </div>
          {pitch?.token && (
            <a href={`/pitch/${pitch.token}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-bold text-bg hover:bg-accent-hover">
              <Presentation size={16} /> Open the deck
            </a>
          )}
        </motion.div>
        <div className="grid gap-3 sm:grid-cols-3">
          {["The station", "Who is listening", "What you could sound like"].map((t, i) => (
            <motion.div key={t} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 + i * 0.5 }} className="rounded-xl border border-border bg-bg-deep px-4 py-6 text-center">
              <p className="text-[10px] font-bold uppercase tracking-widest text-accent">Slide {i + 2}</p>
              <p className="mt-2 text-sm font-medium text-text">{t}</p>
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.1 }} className="overflow-hidden rounded-xl border border-border">
          {(pitch?.package?.lines || []).map((l, i) => (
            <div key={i} className={cn("flex items-baseline justify-between gap-4 bg-bg-deep px-4 py-2.5", i > 0 && "border-t border-border")}>
              <p className="text-sm text-text">{l.label}</p>
              <p className="shrink-0 font-mono text-sm font-bold text-text">{l.price}</p>
            </div>
          ))}
          {pitch?.package?.total && (
            <div className="flex items-baseline justify-between gap-4 border-t border-accent/40 bg-accent/5 px-4 py-3">
              <p className="text-xs font-bold uppercase tracking-wider text-accent">Total</p>
              <p className="font-mono text-lg font-bold text-accent">{pitch.package.total}</p>
            </div>
          )}
        </motion.div>
      </div>
    ),
  };

  const current = STEPS[step];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-text">How it works</h2>
          <p className="mt-0.5 text-sm text-text-muted">From a station&apos;s profile to a pitch in the room, in five steps.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setRunning((v) => !v); }} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text hover:border-accent">
            {running ? <Pause size={13} /> : <Play size={13} />} {running ? "Pause" : "Play"}
          </button>
          <button onClick={() => { go(0); setRunning(true); }} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text hover:border-accent">
            <RotateCcw size={13} /> From the start
          </button>
        </div>
      </div>

      <p className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-4 py-2 text-xs text-amber-200">
        Demonstration. {demoStation} and {p?.name || "the business"} are made up, and so are their figures. The audio and the pitch deck are real: the platform made them.
      </p>

      {/* The five steps */}
      <div className="grid grid-cols-5 gap-2">
        {STEPS.map((st, i) => {
          const Icon = st.icon;
          const done = i < step;
          const on = i === step;
          return (
            <button key={st.key} onClick={() => go(i)} className={cn("relative overflow-hidden rounded-xl border px-3 py-3 text-left transition-all", on ? "border-accent bg-accent/10" : done ? "border-accent/30 bg-bg-card" : "border-border bg-bg-card hover:border-border-hover")}>
              <div className="flex items-center gap-2">
                <Icon size={15} className={on || done ? "text-accent" : "text-text-muted"} />
                <span className={cn("text-[10px] font-mono font-bold", on || done ? "text-accent" : "text-text-muted")}>{i + 1}</span>
              </div>
              <p className={cn("mt-1.5 text-xs font-semibold sm:text-sm", on ? "text-text" : "text-text-secondary")}>{st.title}</p>
              <p className="hidden text-[11px] text-text-muted sm:block">{st.line}</p>
              {on && <div className="absolute inset-x-0 bottom-0 h-0.5 bg-accent/20"><div className="h-full bg-accent transition-[width] duration-100 ease-linear" style={{ width: `${Math.min(100, (tick / (STEP_SECONDS * 10)) * 100)}%` }} /></div>}
            </button>
          );
        })}
      </div>

      {/* The current step */}
      <div className="min-h-[420px] rounded-xl border border-border bg-bg-card p-6">
        {demo === null ? (
          <p className="py-16 text-center text-sm text-text-muted">Loading the walkthrough…</p>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={current.key} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35 }}>
              {body[current.key]}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <button onClick={() => onGo(current.tab)} className="flex items-center gap-2 rounded-lg border border-accent/50 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/10">
                  Try it for real on {stationName}: {current.cta} <ArrowRight size={14} />
                </button>
                {step < STEPS.length - 1 ? (
                  <button onClick={() => go(step + 1)} className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
                    Next: {STEPS[step + 1].title} <ArrowRight size={14} />
                  </button>
                ) : (
                  <span className="text-sm text-text-muted">That is the whole journey.</span>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
