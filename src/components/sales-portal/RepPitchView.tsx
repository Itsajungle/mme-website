"use client";

// The Pitch: the pipeline drawn as a football pitch. Leads advance from kick-off to the goal.
// Click a lead to advance it, drop it back, or open its record.

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, FolderOpen, Mic, Plus, TrendingUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SALES_REPS, type PipelineStageId } from "@/lib/sales-portal/demo-data";
import type { Prospect } from "@/lib/sales-portal/prospects";
import { CUR } from "@/lib/demo-locale";

const TEMP_COLORS: Record<string, string> = {
  hot: "#ff1744",
  warm: "#ff9100",
  cool: "#40c4ff",
  landed: "#00e676",
};

interface PitchZone {
  stageId: PipelineStageId;
  pitchLabel: string;
  subtitle: string;
}

// Top of the pitch first: the goal is where a deal lands.
const PITCH_ZONES: PitchZone[] = [
  { stageId: "closed", pitchLabel: "GOAL!", subtitle: "Landed and invoicing" },
  { stageId: "negotiating", pitchLabel: "IN THE BOX", subtitle: "Contract and final terms" },
  { stageId: "proposal-sent", pitchLabel: "ATTACKING THIRD", subtitle: "Proposal sent" },
  { stageId: "demo-booked", pitchLabel: "MIDFIELD", subtitle: "Meeting booked, scoping" },
  { stageId: "discovery-call", pitchLabel: "BUILD-UP PLAY", subtitle: "Warm intro, early chats" },
  { stageId: "first-contact", pitchLabel: "KICK-OFF", subtitle: "New lead" },
];

export const STAGE_ORDER: PipelineStageId[] = ["first-contact", "discovery-call", "demo-booked", "proposal-sent", "negotiating", "closed"];

interface RepPitchViewProps {
  filterRepId?: string | null;
  prospects: Prospect[];
  adCounts?: Record<string, number>;
  onMove: (p: Prospect, direction: 1 | -1) => Promise<void>;
  onOpen: (p: Prospect) => void;
  onAdd: () => void;
}

function DealCard({ client, selected, celebrating, ads, onClick }: { client: Prospect; selected: boolean; celebrating: boolean; ads: number; onClick: () => void }) {
  return (
    <motion.button
      layout
      onClick={onClick}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={celebrating ? { opacity: 1, scale: [1, 1.25, 1, 1.25, 1, 1.15, 1] } : { opacity: 1, scale: 1 }}
      transition={celebrating ? { duration: 1.8 } : { duration: 0.25 }}
      className={cn("rounded-lg border px-3 py-2 text-left backdrop-blur-sm transition-shadow", selected ? "border-white shadow-[0_0_0_2px_rgba(255,255,255,0.5)]" : "border-white/20 hover:border-white/60")}
      style={{
        backgroundColor: celebrating ? "rgba(0, 120, 60, 0.95)" : "rgba(10, 15, 30, 0.85)",
        borderLeft: `3px solid ${TEMP_COLORS[client.temperature]}`,
      }}
      title="Advance, drop back or open this lead"
    >
      <p className="text-xs font-semibold text-white truncate max-w-[150px]">{client.name}</p>
      <div className="flex items-center gap-2 mt-0.5">
        <span className="text-[10px] font-mono font-bold text-white/90">
          {CUR()}{client.annualValue.toLocaleString()}
        </span>
        {client.daysInStage > 0 && <span className="text-[9px] text-white/50">{client.daysInStage}d</span>}
        {ads > 0 && <Mic size={9} className="text-[#00FF96]" />}
        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: TEMP_COLORS[client.temperature] }} />
      </div>
    </motion.button>
  );
}

export function RepPitchView({ filterRepId, prospects, adCounts = {}, onMove, onOpen, onAdd }: RepPitchViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const repClients = filterRepId ? prospects.filter((c) => c.assignedRep === filterRepId) : prospects;
  const rep = filterRepId ? SALES_REPS.find((r) => r.id === filterRepId) : null;
  const selected = repClients.find((c) => c.id === selectedId) || null;

  const active = repClients.filter((c) => c.pipelineStage !== "closed");
  const landed = repClients.filter((c) => c.pipelineStage === "closed");
  const pipelineValue = active.reduce((s, c) => s + c.annualValue, 0);
  const landedValue = landed.reduce((s, c) => s + c.annualValue, 0);

  const clientsByStage = (stageId: PipelineStageId) => repClients.filter((c) => c.pipelineStage === stageId);
  const zoneOf = (stageId: PipelineStageId) => PITCH_ZONES.find((z) => z.stageId === stageId);

  async function move(direction: 1 | -1) {
    if (!selected || busy) return;
    const idx = STAGE_ORDER.indexOf(selected.pipelineStage);
    const next = STAGE_ORDER[idx + direction];
    if (!next) return;
    setBusy(true);
    try {
      await onMove(selected, direction);
      if (next === "closed") {
        setCelebrating(selected.id);
        setTimeout(() => setCelebrating((cur) => (cur === selected.id ? null : cur)), 2200);
        setToast(`GOOOAL! ${selected.name} landed!`);
      } else {
        setToast(`${selected.name} ${direction === 1 ? "advances to" : "drops back to"} ${zoneOf(next)?.pitchLabel.toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}`);
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That move could not be saved");
    } finally {
      setBusy(false);
    }
  }

  const stats = [
    { label: "Active leads", value: String(active.length) },
    { label: "Pipeline value", value: `${CUR()}${pipelineValue.toLocaleString()}` },
    { label: "Landed", value: String(landed.length) },
    { label: "Landed value", value: `${CUR()}${landedValue.toLocaleString()}` },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
      {/* Scoreboard */}
      <div className="rounded-xl border border-border bg-bg-card px-6 py-5 flex flex-wrap items-center gap-4">
        {rep ? (
          <>
            <div className={cn("h-12 w-12 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0", rep.avatarColor)}>{rep.initials}</div>
            <div className="flex-1 min-w-0">
              <h2 className="font-heading text-lg font-bold text-text">{rep.name}&apos;s Pitch</h2>
              <p className="text-xs text-text-muted">{rep.role} · {rep.sectorFocus}</p>
            </div>
          </>
        ) : (
          <div className="flex-1 min-w-0">
            <h2 className="font-heading text-lg font-bold text-text">The Pitch</h2>
            <p className="text-xs text-text-muted">All reps · Move leads up the pitch to score</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-5">
          {stats.map((s) => (
            <div key={s.label} className="text-right">
              <p className="text-[9px] uppercase tracking-wider text-text-muted">{s.label}</p>
              <p className="font-mono text-base font-bold text-[#00FF96]">{s.value}</p>
            </div>
          ))}
          <button onClick={onAdd} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-bg hover:bg-accent-hover">
            <Plus size={13} /> Sign new player
          </button>
        </div>
      </div>

      {/* The selected lead */}
      {selected && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-bg-card px-5 py-4">
          <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: TEMP_COLORS[selected.temperature] }} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text">{selected.name}</p>
            <p className="truncate text-xs text-text-muted">
              {zoneOf(selected.pipelineStage)?.pitchLabel} · {zoneOf(selected.pipelineStage)?.subtitle} · {CUR()}{selected.annualValue.toLocaleString()}
              {selected.nextAction ? ` · ${selected.nextAction}` : ""}
            </p>
          </div>
          {selected.pipelineStage !== "closed" && (
            <button onClick={() => void move(1)} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-black hover:bg-emerald-400 disabled:opacity-50">
              <ArrowUp size={13} /> Advance
            </button>
          )}
          {selected.pipelineStage !== "first-contact" && (
            <button onClick={() => void move(-1)} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50">
              <ArrowDown size={13} /> Drop back
            </button>
          )}
          <button onClick={() => onOpen(selected)} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text hover:border-accent">
            <FolderOpen size={13} /> Open record
          </button>
          <button onClick={() => setSelectedId(null)} className="rounded-lg border border-border p-2 text-text-muted hover:text-text" aria-label="Close">
            <X size={13} />
          </button>
        </div>
      )}

      {toast && <p className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-center text-sm font-semibold text-accent">{toast}</p>}

      {/* Football Pitch */}
      <div
        className="relative rounded-xl overflow-hidden border-2 border-white/30"
        style={{
          background:
            "linear-gradient(180deg, #1a5c2a 0%, #1e6b30 15%, #1a5c2a 30%, #1e6b30 45%, #1a5c2a 60%, #1e6b30 75%, #1a5c2a 90%, #1e6b30 100%)",
        }}
      >
        {PITCH_ZONES.map((zone) => {
          const deals = clientsByStage(zone.stageId);
          const isGoal = zone.stageId === "closed";
          const isKickOff = zone.stageId === "first-contact";

          return (
            <div key={zone.stageId} className={cn("relative border-b border-white/20 last:border-b-0", isGoal ? "min-h-[100px] bg-emerald-400/10" : "min-h-[90px]")}>
              {isGoal && (
                <>
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[40%] h-[40px] border-b-2 border-x-2 border-white/30 rounded-b-lg" />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[20%] h-[20px] border-b-2 border-x-2 border-white/30 rounded-b-md" />
                </>
              )}
              {zone.stageId === "demo-booked" && (
                <>
                  <div className="absolute top-0 left-0 right-0 border-t-2 border-white/20" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80px] h-[80px] rounded-full border-2 border-white/20" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white/30" />
                </>
              )}
              {isKickOff && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[40%] h-[30px] border-t-2 border-x-2 border-white/30 rounded-t-lg" />}

              <div className="absolute top-2 left-3">
                <span className="text-[9px] font-bold uppercase tracking-widest text-white/40">{zone.pitchLabel}</span>
                <span className="ml-2 text-[9px] text-white/25">{zone.subtitle}</span>
              </div>

              <div className="relative z-10 flex flex-wrap gap-2 px-4 pt-7 pb-3 justify-center">
                {deals.map((client) => (
                  <DealCard
                    key={client.id}
                    client={client}
                    selected={client.id === selectedId}
                    celebrating={client.id === celebrating}
                    ads={adCounts[client.id] ?? 0}
                    onClick={() => setSelectedId(client.id === selectedId ? null : client.id)}
                  />
                ))}
                {deals.length === 0 && <span className="text-[10px] text-white/20 italic py-2">{isGoal ? "No goals yet" : "No leads"}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="rounded-xl border border-border bg-bg-card px-6 py-3 flex items-center gap-4 flex-wrap">
        {(["hot", "warm", "cool", "landed"] as const).map((temp) => (
          <div key={temp} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: TEMP_COLORS[temp] }} />
            <span className="text-[10px] text-text-muted capitalize">{temp}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <Mic size={10} className="text-[#00FF96]" />
          <span className="text-[10px] text-text-muted">Has a demo ad</span>
        </div>
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-text-muted"><TrendingUp size={11} /> Click a lead to advance it or drop it back</span>
      </div>
    </motion.div>
  );
}
