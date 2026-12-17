"use client";

import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  Play,
  Pause,
  Download,
  Volume2,
  VolumeX,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  FileText,
  Music,
  Mic,
  Wand2,
  BarChart3,
  Kanban,
  Calendar,
  Users,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { QuickBriefForm } from "./QuickBriefForm";
import { ScriptEditor } from "./ScriptEditor";
import { SalesActivityFeed } from "./SalesActivityFeed";
import { RepSelector } from "./RepSelector";
import { SalesPipeline } from "./SalesPipeline";
import { SalesCalendar } from "./SalesCalendar";
import { RepProfileCards } from "./RepProfileCards";
import { RepPitchView, STAGE_ORDER } from "./RepPitchView";
import { SalesAssistantDemo } from "./SalesAssistantDemo";
import type {
  DemoAdBrief,
  GenerateResponse,
  DemoAdActivity,
  PipelineStep,
} from "@/lib/sales-portal/types";
import { PIPELINE_LABELS } from "@/lib/sales-portal/types";
import { DEMO_REPS } from "@/lib/sales-portal/demo-reps";
import { SALES_REPS } from "@/lib/sales-portal/demo-data";

import { getDemoLocale } from "@/lib/demo-locale";
import { useProspects, blankProspect, type Prospect } from "@/lib/sales-portal/prospects";
import { ProspectPanel } from "./ProspectPanel";
import { SalesFullStudio } from "./SalesFullStudio";
import { StationProfileForm } from "./StationProfileForm";
import { RevenueScoreboard } from "./RevenueScoreboard";
import { HowItWorks } from "./HowItWorks";
type PortalTab = "pipeline" | "calendar" | "team" | "pitch" | "assistant" | "studio" | "profile" | "how";

const TABS: { id: PortalTab; label: string; icon: typeof Kanban }[] = [
  { id: "how", label: "How it works", icon: Sparkles },
  { id: "pipeline", label: "Pipeline", icon: Kanban },
  { id: "calendar", label: "Calendar", icon: Calendar },
  { id: "team", label: "Team", icon: Users },
  { id: "pitch", label: "The Pitch", icon: BarChart3 },
  { id: "assistant", label: "Sales Assistant", icon: Brain },
  { id: "studio", label: "Demo Studio", icon: Radio },
  { id: "profile", label: "Station Profile", icon: FileText },
];

interface SalesDemoBoardProps {
  stationId: string;
  stationName: string;
}

// Seeded demo activities so the demo doesn't start empty
const SEEDED_ACTIVITIES: DemoAdActivity[] = [
  {
    id: "seed-1",
    adId: "seed-1",
    repId: "rep-sarah-murphy",
    advertiserName: "Riordan Motors",
    businessType: "Automotive",
    tone: "friendly",
    duration: 30,
    mode: "automated",
    comptrodScore: 84,
    status: "complete",
    createdAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    audioUrl: undefined,
  },
  {
    id: "seed-2",
    adId: "seed-2",
    repId: "rep-sarah-murphy",
    advertiserName: "Dublin Airport Parking",
    businessType: "Tourism",
    tone: "urgent",
    duration: 15,
    mode: "automated",
    comptrodScore: 78,
    status: "complete",
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    audioUrl: undefined,
  },
  {
    id: "seed-3",
    adId: "seed-3",
    repId: "rep-aoife-brennan",
    advertiserName: "Grafton Quarter",
    businessType: "Retail",
    tone: "professional",
    duration: 30,
    mode: "automated",
    comptrodScore: 87,
    status: "complete",
    createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    audioUrl: undefined,
  },
];

export function SalesDemoBoard({ stationId, stationName }: SalesDemoBoardProps) {
  // Tab state
  const [activeTab, setActiveTab] = useState<PortalTab>("pipeline");

  // Pipeline/Pitch rep filter (null = all reps)
  const [filterRepId, setFilterRepId] = useState<string | null>(null);

  // Rep selector state (for Demo Studio)
  const [selectedRepId, setSelectedRepId] = useState(DEMO_REPS[0].id);
  const selectedRep = DEMO_REPS.find((r) => r.id === selectedRepId)!;

  // Pipeline state
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>("idle");
  const [generating, setGenerating] = useState(false);
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Result state
  const [currentAd, setCurrentAd] = useState<GenerateResponse | null>(null);
  const [showScriptEditor, setShowScriptEditor] = useState(false);

  // Audio player state
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Activity feed (seeded with demo data)
  const [activities, setActivities] = useState<DemoAdActivity[]>(() => seededActivities());

  // Prospect records and the spec ads filed against them
  const { prospects, ads: specAds, error: prospectError, saveProspect, saveSpecAd } = useProspects(stationId);
  const [openProspect, setOpenProspect] = useState<Prospect | null>(null);
  const [specFor, setSpecFor] = useState<Prospect | null>(null);
  const specForRef = useRef<Prospect | null>(null);
  specForRef.current = specFor;
  const [briefSeed, setBriefSeed] = useState(0);
  const [filedMsg, setFiledMsg] = useState("");
  const [studioMode, setStudioMode] = useState<"quick" | "full">("quick");
  const adCounts = specAds.reduce<Record<string, number>>((m, a) => { m[a.prospectId] = (m[a.prospectId] || 0) + 1; return m; }, {});

  // A finished ad made from a prospect's record is filed on that record.
  const fileSpecAd = useCallback(async (ad: {
    advertiserName: string; keyMessage?: string; script?: string; audioUrl: string; duration?: number; tone?: string; score?: number;
  }) => {
    const target = specForRef.current;
    if (!target || !target.id) return;
    try {
      await saveSpecAd({ prospectId: target.id, repId: selectedRepId, ...ad });
      setFiledMsg(`Filed on the record for ${target.name}.`);
    } catch (e) {
      setFiledMsg(`The ad was made but could not be filed on the record for ${target.name}. ${e instanceof Error ? e.message : ""}`);
    }
  }, [saveSpecAd, selectedRepId]);

  // Move a lead one zone up or down the pitch.
  const moveProspect = useCallback(async (p: Prospect, direction: 1 | -1) => {
    const next = STAGE_ORDER[STAGE_ORDER.indexOf(p.pipelineStage) + direction];
    if (!next) return;
    const temperature = next === "closed" ? "landed" : p.temperature === "landed" ? "hot" : p.temperature;
    await saveProspect({ ...p, pipelineStage: next, temperature });
  }, [saveProspect]);

  // Filter activities for the selected rep
  const repActivities = activities.filter((a) => a.repId === selectedRepId);

  // ── Pipeline simulation ─────────────────────────────────

  function simulatePipeline(steps: PipelineStep[], onComplete: () => void) {
    let i = 0;
    function next() {
      if (i >= steps.length) {
        onComplete();
        return;
      }
      setPipelineStep(steps[i]);
      i++;
      setTimeout(next, 800 + Math.random() * 600);
    }
    next();
  }

  // ── Generate Demo Ad ────────────────────────────────────

  const handleGenerate = useCallback(async (brief: DemoAdBrief) => {
    setGenerating(true);
    setError(null);
    setCurrentAd(null);
    setShowScriptEditor(false);

    const pipelineSteps: PipelineStep[] =
      brief.mode === "automated"
        ? ["concept-gate", "script", "voice", "music", "sfx", "mixing", "metrics"]
        : ["concept-gate", "script"];

    simulatePipeline(pipelineSteps, () => {});

    try {
      const res = await fetch("/api/sales-portal/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(brief),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error ?? "Generation failed");
      }

      setCurrentAd(data as GenerateResponse);
      if (data.audioUrl) {
        void fileSpecAd({ advertiserName: data.advertiserName, keyMessage: data.keyMessage, script: data.script, audioUrl: data.audioUrl, duration: data.duration, tone: data.tone, score: data.comptrodScore });
      }

      if (data.mode === "hybrid") {
        setShowScriptEditor(true);
        setPipelineStep("complete");
      } else {
        setPipelineStep("complete");
      }

      // Add to activity feed
      setActivities((prev) => [
        {
          id: data.adId,
          adId: data.adId,
          repId: selectedRepId,
          advertiserName: data.advertiserName,
          businessType: data.businessType,
          tone: data.tone,
          duration: data.duration,
          mode: data.mode,
          comptrodScore: data.comptrodScore,
          status: data.status,
          createdAt: new Date().toISOString(),
          audioUrl: data.audioUrl ?? undefined,
        },
        ...prev,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Generation failed";
      setError(msg);
      setPipelineStep("error");
    } finally {
      setGenerating(false);
    }
  }, [selectedRepId, fileSpecAd]);

  // ── Generate Audio (Hybrid) ─────────────────────────────

  const handleGenerateAudio = useCallback(
    async (editedScript: string, voiceId: string) => {
      if (!currentAd) return;
      setGeneratingAudio(true);
      setError(null);

      simulatePipeline(["voice", "music", "sfx", "mixing", "metrics"], () => {});

      try {
        const res = await fetch("/api/sales-portal/generate-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            adId: currentAd.adId,
            editedScript,
            voiceId,
            duration: currentAd.duration,
            tone: currentAd.tone,
            businessType: currentAd.businessType,
            stationId,
            repId: selectedRepId,
          }),
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error ?? "Audio generation failed");
        }

        setCurrentAd((prev) =>
          prev
            ? {
                ...prev,
                audioUrl: data.audioUrl,
                comptrodScore: data.comptrodScore,
                scoreReason: data.scoreReason,
                script: editedScript,
                voiceId,
                status: "complete",
              }
            : null
        );

        setShowScriptEditor(false);
        setPipelineStep("complete");

        void fileSpecAd({ advertiserName: currentAd.advertiserName, keyMessage: currentAd.keyMessage, script: editedScript, audioUrl: data.audioUrl, duration: currentAd.duration, tone: currentAd.tone, score: data.comptrodScore });

        // Update activity feed
        setActivities((prev) =>
          prev.map((a) =>
            a.adId === currentAd.adId
              ? { ...a, status: "complete" as const, comptrodScore: data.comptrodScore, audioUrl: data.audioUrl }
              : a
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Audio generation failed";
        setError(msg);
        setPipelineStep("error");
      } finally {
        setGeneratingAudio(false);
      }
    },
    [currentAd, stationId, selectedRepId, fileSpecAd]
  );

  // ── Audio Controls ──────────────────────────────────────

  function handlePlayPause() {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setPlaying(!playing);
  }

  function handlePlayActivity(audioUrl: string) {
    if (audioRef.current) {
      audioRef.current.src = audioUrl;
      audioRef.current.play();
      setPlaying(true);
    }
  }

  function handleReset() {
    setCurrentAd(null);
    setShowScriptEditor(false);
    setPipelineStep("idle");
    setError(null);
    setPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }

  // ── Render ──────────────────────────────────────────────

  const prospectPanel = openProspect ? (
            <ProspectPanel
              key={openProspect.id || "new"}
              prospect={openProspect}
              ads={specAds.filter((a) => a.prospectId === openProspect.id)}
              stationId={stationId}
              stationName={stationName}
              onSave={async (p) => { const saved = await saveProspect(p); setOpenProspect(saved); return saved; }}
              onClose={() => setOpenProspect(null)}
              onMakeSpecAd={(p) => {
                setOpenProspect(p);
                setSpecFor(p);
                specForRef.current = p;
                setFiledMsg("");
                handleReset();
                setBriefSeed((n) => n + 1);
                setActiveTab("studio");
              }}
            />
  ) : null;

  return (
    <div className="space-y-6">
      {/* Rep Filter + Tab Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        {/* Rep filter dropdown */}
        <select
          value={filterRepId ?? "all"}
          onChange={(e) => setFilterRepId(e.target.value === "all" ? null : e.target.value)}
          className="rounded-lg border border-border bg-bg-card px-3 py-2 text-xs font-medium text-text appearance-none cursor-pointer hover:border-white/20 transition-colors min-w-[160px]"
        >
          <option value="all">All Reps</option>
          {SALES_REPS.map((rep) => (
            <option key={rep.id} value={rep.id}>
              {rep.name}
            </option>
          ))}
        </select>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 rounded-lg border border-border bg-bg-card p-1 flex-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium transition-all",
                  isActive
                    ? "bg-accent/10 text-accent shadow-sm"
                    : "text-text-muted hover:text-text hover:bg-white/5"
                )}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pipeline tab */}
      {activeTab === "pipeline" && (
        <div className="space-y-4">
          {prospectError && <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-2 text-xs text-red-400">{prospectError}</p>}
          {prospectPanel}
          <SalesPipeline
            filterRepId={filterRepId}
            prospects={prospects}
            adCounts={adCounts}
            onOpen={(p) => { setOpenProspect(p); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onAdd={() => { setOpenProspect(blankProspect(filterRepId || SALES_REPS[0]?.id || "")); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          />
        </div>
      )}

      {/* How it works: the whole journey, played through */}
      {activeTab === "how" && <HowItWorks stationName={stationName} onGo={(t) => setActiveTab(t)} />}

      {/* Station profile tab */}
      {activeTab === "profile" && <StationProfileForm stationId={stationId} stationName={stationName} />}

      {/* Calendar tab */}
      {activeTab === "calendar" && <SalesCalendar />}

      {/* Team tab */}
      {activeTab === "team" && <RepProfileCards />}

      {/* Pitch tab */}
      {activeTab === "pitch" && (
        <div className="space-y-4">
          {prospectError && <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-2 text-xs text-red-400">{prospectError}</p>}
          {prospectPanel}
          <RepPitchView
            filterRepId={filterRepId}
            prospects={prospects}
            adCounts={adCounts}
            onMove={moveProspect}
            onOpen={(p) => { setOpenProspect(p); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onAdd={() => { setOpenProspect(blankProspect(filterRepId || SALES_REPS[0]?.id || "")); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          />
          <RevenueScoreboard stationId={stationId} filterRepId={filterRepId} />
        </div>
      )}

      {/* Sales Assistant tab */}
      {activeTab === "assistant" && <SalesAssistantDemo stationName={stationName} />}

      {/* Demo Studio tab */}
      {activeTab === "studio" && (
      <div className="space-y-6">
      {/* Rep Selector */}
      <RepSelector selectedRepId={selectedRepId} onSelectRep={setSelectedRepId} />

      {/* Making a spec ad for a prospect */}
      {specFor && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-accent/40 bg-accent/5 px-4 py-3">
          <Mic size={16} className="text-accent" />
          <p className="flex-1 text-sm text-text">
            Spec ad for <span className="font-semibold">{specFor.name}</span>.{" "}
            <span className="text-text-muted">{filedMsg || "The finished ad is filed on their record."}</span>
          </p>
          <div className="flex rounded-lg border border-border p-0.5">
            {([["quick", "Quick ad"], ["full", "Full studio"]] as const).map(([key, title]) => (
              <button
                key={key}
                onClick={() => setStudioMode(key)}
                title={key === "quick" ? "One click: script, voice, music and mix" : "Choose voices, write a conversation, add a jingle, mix it yourself"}
                className={cn("rounded-md px-3 py-1 text-xs font-medium", studioMode === key ? "bg-accent text-bg" : "text-text-muted hover:text-text")}
              >
                {title}
              </button>
            ))}
          </div>
          <button onClick={() => { setOpenProspect(specFor); setActiveTab("pipeline"); }} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:border-accent">
            Back to prospect
          </button>
          <button onClick={() => { setSpecFor(null); setFiledMsg(""); }} className="text-xs text-text-muted hover:text-text">
            Stop filing
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-heading text-xl font-bold text-text">Demo Ad Studio</h2>
          <p className="text-sm text-text-muted mt-0.5">
            Demo ads made in minutes for {stationName}
          </p>
        </div>
        {currentAd && (
          <button
            onClick={handleReset}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text-secondary hover:text-text hover:bg-white/5 transition-colors"
          >
            <RotateCcw size={12} />
            New Ad
          </button>
        )}
      </div>

      {/* Pipeline Status Bar */}
      <AnimatePresence>
        {pipelineStep !== "idle" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              className={cn(
                "rounded-lg border px-4 py-3 flex items-center gap-3",
                pipelineStep === "error"
                  ? "border-red-500/30 bg-red-500/5"
                  : pipelineStep === "complete"
                    ? "border-green-500/30 bg-green-500/5"
                    : "border-accent/30 bg-accent/5"
              )}
            >
              {pipelineStep === "error" ? (
                <AlertCircle size={16} className="text-red-400" />
              ) : pipelineStep === "complete" ? (
                <CheckCircle2 size={16} className="text-green-400" />
              ) : (
                <Loader2 size={16} className="text-accent animate-spin" />
              )}
              <div className="flex-1">
                <p
                  className={cn(
                    "text-sm font-medium",
                    pipelineStep === "error" ? "text-red-400" : pipelineStep === "complete" ? "text-green-400" : "text-accent"
                  )}
                >
                  {PIPELINE_LABELS[pipelineStep]}
                </p>
                {error && <p className="text-xs text-red-300 mt-0.5">{error}</p>}
              </div>

              {/* Pipeline step indicators */}
              <div className="hidden sm:flex items-center gap-1">
                {(["concept-gate", "script", "voice", "music", "sfx", "mixing", "metrics"] as const).map((step) => {
                  const stepOrder = ["concept-gate", "script", "voice", "music", "sfx", "mixing", "metrics"];
                  const currentIdx = stepOrder.indexOf(pipelineStep);
                  const stepIdx = stepOrder.indexOf(step);
                  const isComplete = pipelineStep === "complete" || stepIdx < currentIdx;
                  const isCurrent = step === pipelineStep;

                  return (
                    <div
                      key={step}
                      className={cn(
                        "h-1.5 w-6 rounded-full transition-all duration-300",
                        isComplete ? "bg-accent" : isCurrent ? "bg-accent/50 animate-pulse" : "bg-white/10"
                      )}
                    />
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full studio for this prospect: the ad generator, Jingle Studio and Studio */}
      {specFor && studioMode === "full" && (
        <SalesFullStudio
          key={`${specFor.id}-${briefSeed}`}
          prospect={specFor}
          stationId={stationId}
          onFinished={(ad) => void fileSpecAd({ advertiserName: specFor.name, keyMessage: specFor.offer || undefined, script: ad.script, audioUrl: ad.audioUrl, duration: ad.duration })}
        />
      )}

      {/* Main Grid */}
      <div className={cn("grid grid-cols-1 lg:grid-cols-3 gap-6", specFor && studioMode === "full" && "hidden")}>
        {/* Left Column: Brief Form or Script Editor */}
        <div className="lg:col-span-2 space-y-6">
          <AnimatePresence mode="wait">
            {showScriptEditor && currentAd ? (
              <ScriptEditor
                key="editor"
                script={currentAd.script}
                voiceId={currentAd.voiceId}
                tone={currentAd.tone}
                onSubmit={handleGenerateAudio}
                onCancel={() => {
                  setShowScriptEditor(false);
                  setPipelineStep("idle");
                }}
                loading={generatingAudio}
              />
            ) : (
              <QuickBriefForm
                key={`form-${briefSeed}`}
                seed={specFor ? { advertiserName: specFor.name, businessType: specFor.sector, keyMessage: specFor.offer } : undefined}
                stationId={stationId}
                repId={selectedRepId}
                onSubmit={handleGenerate}
                loading={generating}
                disabled={generating}
              />
            )}
          </AnimatePresence>

          {/* Result Card */}
          <AnimatePresence>
            {currentAd && !showScriptEditor && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="rounded-xl border border-border bg-bg-card overflow-hidden"
              >
                {/* Ad Details Header */}
                <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="font-heading text-sm font-semibold text-text">
                      {currentAd.advertiserName}
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] text-text-muted">{currentAd.businessType}</span>
                      <span className="text-[10px] text-text-muted">·</span>
                      <span className="text-[10px] text-text-muted">{currentAd.duration}s</span>
                      <span className="text-[10px] text-text-muted">·</span>
                      <span className="text-[10px] text-text-muted capitalize">{currentAd.tone}</span>
                      <span className="text-[10px] text-text-muted">·</span>
                      <span className="text-[10px] text-text-muted capitalize">{currentAd.mode}</span>
                    </div>
                  </div>
                  {currentAd.status === "complete" && currentAd.comptrodScore > 0 && (
                    <div className="text-right">
                      <p className="text-[10px] text-text-muted uppercase tracking-wider">ComProd</p>
                      <p
                        className={cn(
                          "text-lg font-mono font-bold",
                          currentAd.comptrodScore >= 85
                            ? "text-green-400"
                            : currentAd.comptrodScore >= 70
                              ? "text-accent"
                              : "text-amber-400"
                        )}
                      >
                        {currentAd.comptrodScore}
                      </p>
                    </div>
                  )}
                </div>

                {/* Script Preview */}
                <div className="px-5 py-4 border-b border-border">
                  <div className="flex items-center gap-2 mb-2">
                    <FileText size={13} className="text-text-muted" />
                    <span className="text-xs font-medium text-text-secondary">Script</span>
                  </div>
                  <pre className="text-xs text-text-secondary font-mono whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                    {currentAd.script}
                  </pre>
                </div>

                {/* Production Details */}
                <div className="px-5 py-3 border-b border-border flex items-center gap-4 text-xs text-text-muted">
                  <span className="flex items-center gap-1">
                    <Mic size={11} />
                    {currentAd.voiceId ? "Voice selected" : "No voice"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Music size={11} />
                    {currentAd.musicStyle}
                  </span>
                  <span className="flex items-center gap-1">
                    <Wand2 size={11} />
                    {currentAd.sfxSpots.length} SFX
                  </span>
                </div>

                {/* Audio Player */}
                {currentAd.audioUrl && (
                  <div className="px-5 py-4 flex items-center gap-3">
                    <button
                      onClick={handlePlayPause}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-bg hover:bg-accent-hover transition-colors shrink-0"
                    >
                      {playing ? <Pause size={16} /> : <Play size={16} />}
                    </button>

                    {/* Waveform bars */}
                    <div className="flex-1 flex items-end gap-[2px] h-8">
                      {Array.from({ length: 40 }).map((_, i) => (
                        <div
                          key={i}
                          className={cn(
                            "flex-1 rounded-full transition-all duration-150",
                            playing ? "bg-accent" : "bg-white/10"
                          )}
                          style={{
                            height: `${20 + Math.sin(i * 0.5) * 30 + Math.random() * 50}%`,
                            animationDelay: playing ? `${i * 30}ms` : undefined,
                          }}
                        />
                      ))}
                    </div>

                    <button
                      onClick={() => setMuted(!muted)}
                      className="p-2 text-text-muted hover:text-text transition-colors"
                    >
                      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>

                    <a
                      href={currentAd.audioUrl}
                      download={`${currentAd.advertiserName.replace(/\s+/g, "-")}-demo.mp3`}
                      className="p-2 text-text-muted hover:text-accent transition-colors"
                    >
                      <Download size={16} />
                    </a>

                    <audio
                      ref={audioRef}
                      src={currentAd.audioUrl}
                      muted={muted}
                      onEnded={() => setPlaying(false)}
                    />
                  </div>
                )}

                {/* Score breakdown */}
                {currentAd.comptrodScore > 0 && (
                  <div className="px-5 py-3 border-t border-border">
                    <div className="flex items-center gap-2 mb-1.5">
                      <BarChart3 size={13} className="text-text-muted" />
                      <span className="text-xs font-medium text-text-secondary">Score Analysis</span>
                    </div>
                    <p className="text-xs text-text-muted">{currentAd.scoreReason}</p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Activity Feed */}
        <div className="space-y-6">
          <SalesActivityFeed activities={repActivities} onPlayAudio={handlePlayActivity} />
        </div>
      </div>
      </div>
      )}
    </div>
  );
}


const UK_SEED_NAMES: Record<string, { advertiserName: string; businessType: string }> = {
  "seed-1": { advertiserName: "Fennick & Lowe Motor Group", businessType: "Automotive" },
  "seed-2": { advertiserName: "Larkspur Holiday Parks", businessType: "Tourism" },
  "seed-3": { advertiserName: "Tidewell Sofas", businessType: "Retail" },
};

/** Seeded activity for the signed-in station's market. */
function seededActivities(): DemoAdActivity[] {
  if (getDemoLocale() !== "uk") return SEEDED_ACTIVITIES;
  return SEEDED_ACTIVITIES.map((a) => ({ ...a, ...(UK_SEED_NAMES[a.id] ?? {}) })) as DemoAdActivity[];
}
