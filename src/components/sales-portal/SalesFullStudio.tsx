"use client";

// The whole production desk for one prospect: the ad generator (voice choice, conversations),
// the Jingle Studio and the multitrack Studio. Every export is filed on the prospect's record.

import { useMemo, useRef } from "react";
import { RadioAdGenerator } from "@/components/radio/RadioAdGenerator";
import { JingleStudio } from "@/components/radio/JingleStudio";
import { Studio } from "@/components/radio/studio/Studio";
import { sendToStudio } from "@/components/radio/studio/bus";
import type { TimelineSegment } from "@/components/radio/ProductionTimeline";
import { AudioEngineProvider } from "@/lib/audio-engine/engine-provider";
import type { Brand } from "@/lib/demo-data";
import type { Prospect } from "@/lib/sales-portal/prospects";

// A couple of fitting sound effects to offer for each kind of business.
const SFX_BY_SECTOR: Record<string, string[]> = {
  Automotive: ["Engine start", "Car door closing", "Keys jingle"],
  Hospitality: ["Sizzling pan", "Cork pop", "Busy restaurant"],
  Retail: ["Shop door bell", "Shopping bag rustle", "Till beep"],
  "Financial Services": ["Pen on paper", "Notification chime"],
  Tourism: ["Seagulls and waves", "Suitcase wheels"],
  "Health & Wellness": ["Calm waiting room", "Soft chime"],
  Property: ["Key in a front door", "Doorbell"],
  Education: ["School bell", "Pages turning"],
  "Professional Services": ["Office ambience", "Pen click"],
  Entertainment: ["Crowd cheer", "Applause"],
  "Food & Drink": ["Kettle boiling", "Cutlery on a plate", "Pouring a drink"],
  Technology: ["Notification chime", "Keyboard typing"],
  Agriculture: ["Tractor starting", "Birdsong"],
};

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "prospect";

export function SalesFullStudio({
  prospect,
  stationId,
  onFinished,
}: {
  prospect: Prospect;
  stationId: string;
  onFinished: (ad: { audioUrl: string; duration?: number; script?: string }) => void;
}) {
  const script = useRef("");
  const length = useRef(30);

  // The generator works on a brand. Build one from what the rep knows about the prospect; nothing is invented.
  const brand = useMemo<Brand>(() => ({
    slug: slugify(prospect.name),
    name: prospect.name,
    sectorId: "prospect",
    sectorName: prospect.sector || "local business",
    stationSlug: stationId,
    status: "onboarding",
    epAgentId: "",
    brandAgentId: "",
    logoLine: prospect.name,
    locations: prospect.location ? [{ name: prospect.name, address: prospect.location }] : [],
    overview: { description: prospect.notes || "", yearsInBusiness: 0, peakTimes: [], targetAudience: [], revenueModel: [] },
    audioBrandKit: {
      voiceName: "",
      voiceDescription: "",
      voiceId: "",
      brandMusic: "",
      additionalMusic: [],
      sfx: SFX_BY_SECTOR[prospect.sector] ?? ["Door opening", "Soft chime"],
      logoLine: prospect.name,
    },
    campaigns: [],
    moments: [],
    lastActivity: "",
  }), [prospect, stationId]);

  const loadIntoStudio = (segs: TimelineSegment[], dur: string) => {
    length.current = parseInt(dur, 10) || 30;
    script.current = segs
      .filter((s) => s.track === "voice" && s.text)
      .map((s) => (s.label.includes(":") ? `${s.label.split(":")[0]}: ${s.text}` : (s.text as string)))
      .join("\n");
    sendToStudio({
      replace: true,
      length: length.current,
      clips: segs
        .filter((s) => s.audioUrl)
        .map((s) => ({
          url: s.audioUrl as string,
          name: s.label,
          text: s.text,
          voiceId: s.voiceId,
          role: s.track === "voice" ? "voice" : s.track === "music" ? "bed" : "sfx",
          start: s.start,
          gain: Math.max(0.05, s.volume / 100),
          duration: s.track === "music" ? Math.max(1, s.end - s.start) : s.offset !== undefined ? Math.max(0.05, s.end - s.start) : undefined,
          offset: s.offset,
          trackId: s.trackId,
          fadeIn: s.fadeIn,
        })),
    });
  };

  return (
    <AudioEngineProvider>
      <div className="space-y-6">
        <div className="rounded-xl border border-border bg-bg-card p-6">
          <RadioAdGenerator brand={brand} mode="hybrid" initialPromotion={prospect.offer} onAudioGenerated={loadIntoStudio} />
        </div>
        <div className="rounded-xl border border-fuchsia-500/20 bg-bg-card p-6">
          <JingleStudio brandName={prospect.name} />
        </div>
        <div className="rounded-xl border border-border bg-bg-card p-6">
          <Studio
            adName={`${brand.slug}-spec-ad`}
            onExported={(r) => {
              if (r.mp3Url) onFinished({ audioUrl: r.mp3Url, duration: Math.round(r.duration || length.current), script: script.current || undefined });
            }}
          />
        </div>
      </div>
    </AudioEngineProvider>
  );
}
