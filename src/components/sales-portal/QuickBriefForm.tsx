"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Loader2, ChevronDown, Zap, Clock, MessageSquare, Building2, Mic } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BUSINESS_TYPES,
  TONES,
  DURATIONS,
  VOICE_ROSTER,
  type DemoAdBrief,
  type BusinessType,
  type Tone,
  type GenerationMode,
} from "@/lib/sales-portal/types";

interface QuickBriefFormProps {
  stationId: string;
  repId: string;
  onSubmit: (brief: DemoAdBrief) => Promise<void>;
  loading?: boolean;
  disabled?: boolean;
  seed?: { advertiserName?: string; businessType?: string; keyMessage?: string }; // start filled in for a prospect
}

export function QuickBriefForm({ stationId, repId, onSubmit, loading, disabled, seed }: QuickBriefFormProps) {
  const [advertiserName, setAdvertiserName] = useState(seed?.advertiserName ?? "");
  const [businessType, setBusinessType] = useState<BusinessType | "">(() => {
    const s = seed?.businessType ?? "";
    if (!s) return "";
    return (BUSINESS_TYPES as readonly string[]).includes(s) ? (s as BusinessType) : "Other";
  });
  const [keyMessage, setKeyMessage] = useState(seed?.keyMessage ?? "");
  const [duration, setDuration] = useState(30);
  const [tone, setTone] = useState<Tone>("friendly");
  const [mode, setMode] = useState<GenerationMode>("automated");
  const [voices, setVoices] = useState<"one" | "two">("one");
  const [voiceId, setVoiceId] = useState("");
  const [showBusinessDropdown, setShowBusinessDropdown] = useState(false);

  const canSubmit =
    advertiserName.trim().length > 0 &&
    businessType !== "" &&
    keyMessage.trim().length > 0 &&
    !loading &&
    !disabled;

  async function handleSubmit() {
    if (!canSubmit) return;
    await onSubmit({
      advertiserName: advertiserName.trim(),
      businessType: businessType as BusinessType,
      keyMessage: keyMessage.trim(),
      duration,
      tone,
      mode: voices === "two" ? "automated" : mode,
      stationId,
      repId,
      voices,
      voiceId: voiceId || undefined,
    });
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-border bg-bg-card p-6"
    >
      <div className="flex items-center gap-3 mb-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10">
          <Zap size={18} className="text-accent" />
        </div>
        <div>
          <h3 className="font-heading text-base font-semibold text-text">Quick Brief</h3>
          <p className="text-xs text-text-muted">Fill in the details and generate a demo ad</p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Advertiser Name */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            <Building2 size={12} className="inline mr-1" />
            Advertiser Name
          </label>
          <input
            type="text"
            value={advertiserName}
            onChange={(e) => setAdvertiserName(e.target.value)}
            placeholder="e.g. Tadg Riordan Motors"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30"
            disabled={loading}
          />
        </div>

        {/* Business Type Dropdown */}
        <div className="relative">
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            Business Type
          </label>
          <button
            onClick={() => setShowBusinessDropdown(!showBusinessDropdown)}
            disabled={loading}
            className={cn(
              "w-full flex items-center justify-between rounded-lg border border-border bg-bg px-3 py-2 text-sm text-left transition-colors",
              businessType ? "text-text" : "text-text-muted",
              "hover:border-border-hover focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30"
            )}
          >
            {businessType || "Select business type"}
            <ChevronDown size={14} className={cn("transition-transform", showBusinessDropdown && "rotate-180")} />
          </button>
          <AnimatePresence>
            {showBusinessDropdown && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-bg-card shadow-lg max-h-48 overflow-y-auto"
              >
                {BUSINESS_TYPES.map((bt) => (
                  <button
                    key={bt}
                    onClick={() => {
                      setBusinessType(bt);
                      setShowBusinessDropdown(false);
                    }}
                    className={cn(
                      "w-full text-left px-3 py-2 text-sm transition-colors hover:bg-white/5",
                      bt === businessType ? "text-accent bg-accent/5" : "text-text-secondary"
                    )}
                  >
                    {bt}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Key Message */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            <MessageSquare size={12} className="inline mr-1" />
            Key Message
          </label>
          <textarea
            value={keyMessage}
            onChange={(e) => setKeyMessage(e.target.value.slice(0, 200))}
            placeholder="What's the main offer or message? e.g. '20% off all servicing this March'"
            rows={3}
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30 resize-none"
            disabled={loading}
          />
          <p className="text-[10px] text-text-muted mt-1">{keyMessage.length}/200</p>
        </div>

        {/* Duration pills */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            <Clock size={12} className="inline mr-1" />
            Duration
          </label>
          <div className="flex gap-2">
            {DURATIONS.map((d) => (
              <button
                key={d.value}
                onClick={() => setDuration(d.value)}
                disabled={loading}
                className={cn(
                  "flex-1 rounded-lg border px-3 py-2 text-xs font-medium transition-all",
                  d.value === duration
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border text-text-secondary hover:border-border-hover hover:text-text"
                )}
              >
                <span className="block font-semibold">{d.label}</span>
                <span className="block text-[10px] opacity-60">{d.description}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tone selector */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            <Mic size={12} className="inline mr-1" />
            Tone
          </label>
          <div className="grid grid-cols-5 gap-1.5">
            {TONES.map((t) => (
              <button
                key={t.key}
                onClick={() => setTone(t.key)}
                disabled={loading}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-xs font-medium transition-all text-center",
                  t.key === tone
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border text-text-secondary hover:border-border-hover hover:text-text"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Voices */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            <Mic size={12} className="inline mr-1" />
            Voices
          </label>
          <div className="flex rounded-lg border border-border overflow-hidden">
            {([["one", "One voice"], ["two", "Conversation"]] as const).map(([key, title], i) => (
              <button
                key={key}
                onClick={() => setVoices(key)}
                disabled={loading}
                className={cn(
                  "flex-1 px-3 py-2 text-xs font-medium transition-all",
                  i > 0 && "border-l border-border",
                  voices === key ? "bg-accent/10 text-accent" : "text-text-secondary hover:text-text hover:bg-white/5"
                )}
              >
                {title}
              </button>
            ))}
          </div>
          <select
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            disabled={loading}
            className="mt-2 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
          >
            <option value="">{voices === "two" ? "Announcer: chosen automatically" : "Voice: chosen automatically to suit the tone"}</option>
            <optgroup label="Female">
              {VOICE_ROSTER.filter((v) => v.gender === "female").map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}
            </optgroup>
            <optgroup label="Male">
              {VOICE_ROSTER.filter((v) => v.gender === "male").map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}
            </optgroup>
          </select>
          <p className="text-[10px] text-text-muted mt-1">
            {voices === "two"
              ? "Two characters play a scene and are cast automatically. To hear and choose every voice, or edit line by line, use Full studio."
              : "To audition voices before choosing, use Full studio."}
          </p>
        </div>

        {/* Mode toggle */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">Generation Mode</label>
          <div className="flex rounded-lg border border-border overflow-hidden">
            <button
              onClick={() => setMode("automated")}
              disabled={loading}
              className={cn(
                "flex-1 px-3 py-2 text-xs font-medium transition-all",
                mode === "automated"
                  ? "bg-accent/10 text-accent"
                  : "text-text-secondary hover:text-text hover:bg-white/5"
              )}
            >
              <Sparkles size={12} className="inline mr-1" />
              Automated
            </button>
            <button
              onClick={() => setMode("hybrid")}
              disabled={loading}
              className={cn(
                "flex-1 px-3 py-2 text-xs font-medium transition-all border-l border-border",
                mode === "hybrid"
                  ? "bg-accent/10 text-accent"
                  : "text-text-secondary hover:text-text hover:bg-white/5"
              )}
            >
              <MessageSquare size={12} className="inline mr-1" />
              Hybrid
            </button>
          </div>
          <p className="text-[10px] text-text-muted mt-1">
            {mode === "automated"
              ? "Script and audio are made automatically"
              : "Edit the script before audio generation"}
          </p>
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className={cn(
            "w-full flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all",
            canSubmit
              ? "bg-accent text-bg hover:bg-accent-hover shadow-lg shadow-accent/20"
              : "bg-white/5 text-text-muted cursor-not-allowed"
          )}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Sparkles size={16} />
              Generate Demo Ad
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}
