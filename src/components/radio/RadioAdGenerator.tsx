"use client";

import { useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic,
  ChevronDown,
  Clock,
  Sparkles,
  Volume2,
  Loader2,
  Music,
  CheckCircle2,
  Users,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Brand } from "@/lib/demo-data";
import { useAudioEngine } from "@/lib/audio-engine/engine-provider";
import { generateScript, generateScriptAI, type GeneratedScript } from "@/lib/audio-engine/script-generator";
import { ScriptEditor } from "./ScriptEditor";
import { AudioPreview } from "./AudioPreview";
import { ComProdScore } from "./ComProdScore";
import type { TimelineSegment } from "./ProductionTimeline";
import { IRISH_VOICES } from "@/lib/audio-engine/irish-voices";
import { VoicePicker } from "./VoicePicker";
import { DEFAULT_DELIVERY, applyDelivery, type Delivery } from "./Delivery";

const TRIGGER_TYPES = [
  "Weather", "Sport", "News", "Culture", "Traffic", "Seasonal", "Industry", "Breaking", "Other",
];

const DURATIONS = ["15s", "30s", "60s"];

const TONES = [
  { key: "friendly", label: "Friendly" },
  { key: "urgent", label: "Urgent" },
  { key: "professional", label: "Professional" },
  { key: "humorous", label: "Humorous" },
  { key: "emotional", label: "Emotional" },
] as const;

// Irish voice roster — shared with the studio
// Read at render time: the roster follows the station's market.
const getVoiceRoster = () => IRISH_VOICES.map((v) => ({ id: v.id, name: v.name, description: v.style, gender: v.gender }));

type Tone = typeof TONES[number]["key"];

interface CastMember {
  name: string;
  gender?: string;
  age?: string;
  character?: string;
  voiceId: string;
}

interface DialogueLine {
  speaker: string;
  delivery: string;
  text: string;
}

// A conversation script labels every line "VOICE — NAME (how it is said):" followed by the words.
function parseDialogue(script: string): DialogueLine[] {
  const out: DialogueLine[] = [];
  const re = /VOICE\s*[\u2014\u2013-]\s*([^:(\n]+?)\s*(?:\(([^)\n]*)\))?\s*:\s*\n\s*"?([^\n]*?)"?\s*(?=\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(script))) {
    const text = m[3]
      .replace(/\[.*?\]/g, "")
      .replace(/\((?:sung|singing|sings|spoken)\)\s*/gi, "")
      .replace(/"/g, "")
      .trim();
    if (text) out.push({ speaker: m[1].trim().toUpperCase(), delivery: (m[2] || "").trim(), text });
  }
  return out;
}

const speakersOf = (lines: DialogueLine[]) => Array.from(new Set(lines.map((l) => l.speaker)));

// Production pipeline status
type PipelineStep = "idle" | "script" | "voice" | "music" | "sfx" | "mixing" | "complete";

const PIPELINE_LABELS: Record<PipelineStep, string> = {
  idle: "",
  script: "Generating Script...",
  voice: "Synthesising Voice...",
  music: "Placing Music...",
  sfx: "Adding Sound Effects...",
  mixing: "Mixing Final Production...",
  complete: "Complete",
};

interface RadioAdGeneratorProps {
  brand: Brand;
  mode: "automated" | "hybrid";
  onAudioGenerated?: (segments: TimelineSegment[], duration: string) => void;
  initialPromotion?: string; // start with the brief filled in (sales demo ads)
}

export function RadioAdGenerator({ brand, mode, onAudioGenerated, initialPromotion }: RadioAdGeneratorProps) {
  const [extraVoices, setExtraVoices] = useState<{ id: string; name: string; description: string; gender: "male" | "female" }[]>([]);
  const VOICE_ROSTER = [...getVoiceRoster(), ...extraVoices.filter((x) => !getVoiceRoster().some((v) => v.id === x.id))];
  const engine = useAudioEngine();

  // Step wizard state
  const [step, setStep] = useState(initialPromotion && initialPromotion.trim().length > 10 ? 3 : 1);
  const [promotion, setPromotion] = useState(initialPromotion ?? "");
  const [triggerType, setTriggerType] = useState("");
  const [triggerOpen, setTriggerOpen] = useState(false);
  const [triggerOther, setTriggerOther] = useState("");
  // What the writer is told: the chosen type, or the client's own words when they pick "Other".
  const effectiveTrigger = triggerType === "Other" ? triggerOther.trim() || "Other" : triggerType;
  const [duration, setDuration] = useState("30s");
  const [tone, setTone] = useState<Tone>("friendly");

  // Generation state
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>("idle");
  const [script, setScript] = useState<GeneratedScript | null>(null);
  const [scriptText, setScriptText] = useState("");
  const [scriptApproved, setScriptApproved] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioGenerated, setAudioGenerated] = useState(false);
  const [selectedVoiceId, setSelectedVoiceId] = useState(
    VOICE_ROSTER.some(v => v.id === brand.audioBrandKit.voiceId)
      ? brand.audioBrandKit.voiceId
      : VOICE_ROSTER[0].id // Default: Paul, Irish broadcaster
  );
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>(DEFAULT_DELIVERY);
  const deliveryRef = useRef(delivery);

  // One presenter, or a conversation between characters
  const [voiceMode, setVoiceMode] = useState<"one" | "two">("one");
  const [cast, setCast] = useState<CastMember[]>([]);
  const castRef = useRef(cast);
  castRef.current = cast;
  const castHints = useRef<Record<string, { gender?: string; age?: string; character?: string }>>({});

  // Give every speaker in the script a voice: keep choices already made, cast the rest by gender.
  const castFor = (names: string[], current: CastMember[]): CastMember[] => {
    const used = new Set<string>();
    const kept = names.map((name) => current.find((c) => c.name === name) || null);
    kept.forEach((c) => c && used.add(c.voiceId));
    return names.map((name, i) => {
      if (kept[i]) return kept[i] as CastMember;
      const hint = castHints.current[name] || {};
      const gender = (hint.gender || "").toLowerCase().startsWith("f") ? "female" : (hint.gender || "").toLowerCase().startsWith("m") ? "male" : "";
      const pick =
        (name === "ANNOUNCER" && !used.has(selectedVoiceId) ? VOICE_ROSTER.find((v) => v.id === selectedVoiceId) : undefined) ||
        VOICE_ROSTER.find((v) => !used.has(v.id) && (!gender || v.gender === gender)) ||
        VOICE_ROSTER.find((v) => !used.has(v.id)) ||
        VOICE_ROSTER[0];
      used.add(pick.id);
      return { name, ...hint, voiceId: pick.id };
    });
  };

  const dialogueLines = parseDialogue(scriptText);
  const dialogueSpeakers = speakersOf(dialogueLines);
  const isConversation = dialogueSpeakers.length >= 2;
  const speakerKey = dialogueSpeakers.join("|");
  // Keep the cast in step with the script as it is edited.
  if (isConversation && cast.map((c) => c.name).join("|") !== speakerKey) {
    const next = castFor(dialogueSpeakers, cast);
    castRef.current = next;
    setCast(next);
  }

  // What voices read when auditioned: the opening of the script once there is one,
  // otherwise a few chatty sentences. Short lines hide a voice's accent.
  const voiceSampleLine = (() => {
    const spoken = scriptText
      .replace(/\[.*?\]/g, "")
      .replace(/VOICE.*?:\n/g, "")
      .replace(/"/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (spoken.length > 60) {
      const sentences = spoken.match(/[^.!?]+[.!?]+/g) ?? [spoken];
      let out = "";
      for (const sentence of sentences) {
        if (out.length > 140) break;
        out += sentence;
      }
      return out.trim();
    }
    return `Right then. Pop down to ${brand.name} this weekend, have a proper look round, and we'll put the kettle on while you make your mind up. ${brand.logoLine || ""}`.trim();
  })();
  deliveryRef.current = delivery;
  const [musicUrl, setMusicUrl] = useState("");
  const [sfxUrls, setSfxUrls] = useState<string[]>([]);
  const [stemVoiceUrl, setStemVoiceUrl] = useState("");
  const [stemVoiceDuration, setStemVoiceDuration] = useState(0);
  const [regenerating, setRegenerating] = useState<"voice" | "music" | "sfx" | "remix" | null>(null);
  const [generationError, setGenerationError] = useState("");

  // Music & SFX selection (hybrid mode)
  const MUSIC_MOODS = [
    { key: "upbeat", label: "Upbeat", desc: "Feel-good, energetic" },
    { key: "warm", label: "Warm", desc: "Friendly, acoustic" },
    { key: "corporate", label: "Corporate", desc: "Professional, confident" },
    { key: "dramatic", label: "Dramatic", desc: "Cinematic, powerful" },
    { key: "relaxed", label: "Relaxed", desc: "Easy-going, mellow" },
  ];
  const [musicMood, setMusicMood] = useState("upbeat");
  const [musicPreviewUrl, setMusicPreviewUrl] = useState("");
  const [musicPreviewLoading, setMusicPreviewLoading] = useState(false);
  const [selectedSfx, setSelectedSfx] = useState<string[]>(brand.audioBrandKit.sfx?.slice(0, 2) || []);
  const [sfxPreviews, setSfxPreviews] = useState<Record<string, string>>({});
  const [sfxPreviewLoading, setSfxPreviewLoading] = useState<string | null>(null);

  const durationSeconds = parseInt(duration) || 30;

  // Preview music bed
  const handlePreviewMusic = useCallback(async () => {
    setMusicPreviewLoading(true);
    try {
      const res = await fetch("/api/audio/music-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Instrumental background music bed, no vocals, no singing, " + musicMood + " mood, for a " + tone + " " + brand.sectorName + " radio ad, 15 seconds,  mood, gentle underscore",
          durationSeconds: 15,
        }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setMusicPreviewUrl(data.url);
        setMusicUrl(data.url);
        const audio = new Audio(data.url);
        audio.play().catch(() => {});
        setTimeout(() => audio.pause(), 12000);
      }
    } catch { /* silent */ }
    setMusicPreviewLoading(false);
  }, [musicMood, tone, brand.sectorName]);

  // Preview SFX
  const handlePreviewSfx = useCallback(async (sfxName: string) => {
    setSfxPreviewLoading(sfxName);
    try {
      const res = await fetch("/api/audio/sfx-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: sfxName + " sound effect for radio ad",
          durationSeconds: 3,
        }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setSfxPreviews((prev: Record<string, string>) => ({ ...prev, [sfxName]: data.url }));
        const audio = new Audio(data.url);
        audio.play().catch(() => {});
      }
    } catch { /* silent */ }
    setSfxPreviewLoading(null);
  }, []);

  // Generate script — AI primary, template fallback
  const handleGenerateScript = useCallback(async () => {
    setPipelineStep("script");
    setGenerationError("");

    const scriptInput = {
      brand: {
        name: brand.name,
        locations: brand.locations,
        logoLine: brand.logoLine,
        sector: brand.sectorName,
        voiceName: brand.audioBrandKit.voiceName,
        voiceDescription: brand.audioBrandKit.voiceDescription,
      },
      promotion,
      triggerType: effectiveTrigger,
      duration: durationSeconds,
      tone,
      voices: voiceMode,
      stationId: brand.stationSlug,
    };

    let result: GeneratedScript;
    try {
      result = await generateScriptAI(scriptInput);
    } catch (err) {
      console.warn("[RadioAdGenerator] AI script generation failed, using template fallback:", err);
      result = generateScript(scriptInput);
    }

    castHints.current = Object.fromEntries(
      (result.cast || []).map((c) => [String(c.name || "").toUpperCase().trim(), { gender: c.gender, age: c.age, character: c.character }])
    );
    const scriptSpeakers = speakersOf(parseDialogue(result.fullText));
    const nextCast = scriptSpeakers.length >= 2 ? castFor(scriptSpeakers, []) : [];
    castRef.current = nextCast;
    setCast(nextCast);

    setScript(result);
    setScriptText(result.fullText);
    setPipelineStep("idle");

    if (mode === "automated") {
      setScriptApproved(true);
      handleGenerateAudio(result.fullText);
    }
  }, [brand, promotion, triggerType, effectiveTrigger, durationSeconds, tone, mode, voiceMode]);

  // Generate audio
  const handleGenerateAudio = useCallback(
    async (overrideScript?: string) => {
      const scriptToUse = overrideScript || scriptText;
      setGenerationError("");

      // Extract voice-only text (remove directions)
      let voiceOnlyText = scriptToUse
        .replace(/\[.*?\]/g, "")
        .replace(/\((?:sung|singing|sings|spoken)\)\s*/gi, "")
        .replace(/VOICE.*?:\n/g, "")
        .replace(/"/g, "")
        .replace(/\n{2,}/g, " ")
        .trim();

      // Fallback: if regex extraction produced empty/very short result, use raw script
      if (!voiceOnlyText || voiceOnlyText.length < 5) {
        voiceOnlyText = scriptToUse.trim();
        if (!voiceOnlyText) return;
      }

      // A conversation: every line has a named speaker, and there are at least two of them.
      const convo = parseDialogue(scriptToUse);
      const convoSpeakers = speakersOf(convo);
      const conversation = convoSpeakers.length >= 2;
      const voiceOf = (name: string) => castRef.current.find((c) => c.name === name)?.voiceId || selectedVoiceId;
      let lineTimes: { index: number; voiceId: string; start: number; end: number }[] = [];

      // Step 1: Voice synthesis (required — blocks on failure)
      setPipelineStep("voice");
      let voiceUrl: string;
      let voiceDuration: number;
      try {
        let voiceResult: { url: string; duration: number };
        if (conversation) {
          // One performed take for the whole scene, so the voices react to each other.
          const res = await fetch("/api/audio/dialogue-generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lines: convo.map((l) => ({ text: (l.delivery ? `[${l.delivery}] ` : "") + l.text, voiceId: voiceOf(l.speaker) })),
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.url) throw new Error(data.details ? `${data.error}: ${data.details}` : data.error || "Conversation voicing failed");
          voiceResult = { url: data.url, duration: data.duration };
          lineTimes = Array.isArray(data.lines) ? data.lines : [];
        } else {
          voiceResult = await engine.generateSpeech(applyDelivery(voiceOnlyText, deliveryRef.current).text, selectedVoiceId, applyDelivery(voiceOnlyText, deliveryRef.current).settings);
        }
        voiceUrl = voiceResult.url;
        voiceDuration = voiceResult.duration;
        setAudioUrl(voiceUrl);
        setStemVoiceUrl(voiceUrl);
        setStemVoiceDuration(voiceDuration);
      } catch (err) {
        console.error('[RadioAdGenerator] Voice gen error:', err);
        console.error('[RadioAdGenerator] Error type:', typeof err, 'isError:', err instanceof Error);
        console.error('[RadioAdGenerator] selectedVoiceId:', selectedVoiceId);
        console.error('[RadioAdGenerator] voiceOnlyText length:', typeof voiceOnlyText !== 'undefined' ? voiceOnlyText?.length : 'N/A');
        const msg = err instanceof Error ? err.message : (typeof err === 'string' ? err : 'Voice generation failed: ' + JSON.stringify(err));
        setGenerationError(msg);
        setPipelineStep("idle");
        if (!audioGenerated) setScriptApproved(false);
        return;
      }

      // Step 2: Music generation (non-blocking — continue without if it fails)
      setPipelineStep("music");
      let generatedMusicUrl = "";
      let musicFailed = false;
      try {
        const musicRes = await fetch("/api/audio/music-generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: `Instrumental background music bed, no vocals, no singing, ${musicMood} mood, for a ${tone} ${brand.sectorName} radio ad, ${durationSeconds} seconds, gentle underscore`,
            durationSeconds: durationSeconds + 4,
          }),
        });
        const musicData = await musicRes.json();
        if (musicRes.ok && musicData.url) {
          generatedMusicUrl = musicData.url;
          setMusicUrl(musicData.url);
        } else {
          musicFailed = true;
        }
      } catch (err) {
        // Music generation failed — continue without music but log the issue
        console.warn('[RadioAdGenerator] Music generation failed, continuing with voice-only:', err);
        musicFailed = true;
      }

      // Step 3: SFX generation — generate ALL selected SFX in parallel
      setPipelineStep("sfx");
      const sfxToGenerate = selectedSfx.length > 0 ? selectedSfx : [];
      const generatedSfxList: Array<{ name: string; url: string }> = [];
      if (sfxToGenerate.length > 0) {
        const sfxPromises = sfxToGenerate.map(async (sfxName) => {
          try {
            const sfxRes = await fetch("/api/audio/sfx-generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                prompt: `${sfxName} sound effect for radio ad`,
                durationSeconds: 3,
              }),
            });
            const sfxData = await sfxRes.json();
            if (sfxRes.ok && sfxData.url) {
              return { name: sfxName, url: sfxData.url };
            }
          } catch (err) {
            // Individual SFX failed — skip it but log
            console.warn(`[RadioAdGenerator] SFX generation failed for "${sfxName}":`, err);
          }
          return null;
        });
        const results = await Promise.all(sfxPromises);
        results.forEach(r => { if (r) generatedSfxList.push(r); });
        setSfxUrls(generatedSfxList.map(s => s.url));
      }

      // Step 4: Mix all tracks together
      setPipelineStep("mixing");
      try {
        const segments: Array<{
          audioUrl: string;
          startTime: number;
          duration: number;
          volume: number;
          track: "voice" | "music" | "sfx";
          ducking?: { underVoice: boolean; duckLevel: number; fadeMs: number };
        }> = [
          {
            audioUrl: voiceUrl,
            startTime: 2,
            duration: voiceDuration,
            volume: 100,
            track: "voice",
          },
        ];

        if (generatedMusicUrl) {
          segments.push({
            audioUrl: generatedMusicUrl,
            startTime: 0,
            duration: durationSeconds + 4,
            volume: 40,
            track: "music",
            ducking: { underVoice: true, duckLevel: 50, fadeMs: 500 },
          });
        }

        // Add all generated SFX to the mix, spaced across the ad
        const sfxSpacing = generatedSfxList.length > 1 ? (durationSeconds - 4) / (generatedSfxList.length - 1) : 0;
        generatedSfxList.forEach((sfx, idx) => {
          const startPos = generatedSfxList.length === 1 ? 0.5 : 0.5 + (idx * sfxSpacing);
          segments.push({
            audioUrl: sfx.url,
            startTime: startPos,
            duration: 3,
            volume: 50,
            track: "sfx",
          });
        });

        const mixResult = await engine.mixAudio({
          segments,
          totalDuration: durationSeconds,
          loudnessTarget: -23,
          outputFormat: "mp3",
        });

        if (mixResult.mp3Url) {
          setAudioUrl(mixResult.mp3Url);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Audio mixing failed";
        setGenerationError(msg);
        // Voice-only audio is still set from step 1
      }

      setAudioGenerated(true);

      // Provide feedback if music generation failed
      if (musicFailed && generatedSfxList.length === 0) {
        setGenerationError("Music generation unavailable — proceeding with voice-only");
      } else if (musicFailed) {
        setGenerationError("Music generation unavailable — using voice and sound effects");
      }

      setPipelineStep("complete");

      // Send stems to Production Timeline
      if (onAudioGenerated) {
        let timelineSegs: TimelineSegment[] = [{
          id: "voice-1", label: "Voice", start: 2,
          end: 2 + voiceDuration, volume: 100, track: "voice",
          audioUrl: voiceUrl, text: voiceOnlyText, voiceId: selectedVoiceId,
        }];
        if (conversation && lineTimes.length >= 2) {
          // The take is one file. Each line becomes its own clip on its speaker's track,
          // cut in the gaps between lines, so any line can be slid, trimmed or re-voiced.
          timelineSegs = lineTimes.map((t, k) => {
            const line = convo[t.index] || { speaker: "VOICE", delivery: "", text: "" };
            const from = k === 0 ? 0 : (lineTimes[k - 1].end + t.start) / 2;
            const to = k === lineTimes.length - 1 ? voiceDuration : (t.end + lineTimes[k + 1].start) / 2;
            const who = Math.max(0, convoSpeakers.indexOf(line.speaker));
            return {
              id: `voice-${k + 1}`,
              label: `${line.speaker}: ${line.text.split(/\s+/).slice(0, 4).join(" ")}`,
              start: 2 + from,
              end: 2 + Math.max(to, from + 0.05),
              volume: 100,
              track: "voice" as const,
              audioUrl: voiceUrl,
              text: line.text,
              voiceId: t.voiceId,
              offset: from,
              trackId: who % 2 === 0 ? "voice-1" : "voice-2",
              fadeIn: k === 0 ? 0 : 0.02,
            };
          });
        }
        if (generatedMusicUrl) {
          timelineSegs.push({
            id: "music-1", label: "Music Bed", start: 0,
            end: durationSeconds, volume: 40, track: "music",
            audioUrl: generatedMusicUrl,
            ducking: { underVoice: true, duckLevel: 50, fadeMs: 500 },
          });
        }
        // Add all SFX to timeline, spaced across the ad
        generatedSfxList.forEach((sfx, idx) => {
          const startPos = generatedSfxList.length === 1 ? 0.5 : 0.5 + (idx * ((durationSeconds - 4) / Math.max(1, generatedSfxList.length - 1)));
          timelineSegs.push({
            id: `sfx-${idx + 1}`, label: sfx.name, start: startPos,
            end: startPos + 3, volume: 50, track: "sfx",
            audioUrl: sfx.url,
          });
        });
        onAudioGenerated(timelineSegs, duration);
      }
    },
    [scriptText, selectedVoiceId, engine, durationSeconds, brand, tone, triggerType, duration, onAudioGenerated, selectedSfx, musicMood]
  );

  // Remix with current stems
  const handleRemix = useCallback(async (
    vUrl?: string, vDur?: number, mUrl?: string, sUrl?: string
  ) => {
    const useVoiceUrl = vUrl || stemVoiceUrl;
    const useVoiceDur = vDur || stemVoiceDuration;
    const useMusicUrl = mUrl !== undefined ? mUrl : musicUrl;
    const useSfxUrl = sUrl !== undefined ? sUrl : (sfxUrls[0] || "");
    if (!useVoiceUrl) {
      setGenerationError("Voice audio is required to remix — please generate voice first");
      return;
    }

    setRegenerating("remix");
    try {
      const segments: Array<{
        audioUrl: string; startTime: number; duration: number;
        volume: number; track: "voice" | "music" | "sfx";
        ducking?: { underVoice: boolean; duckLevel: number; fadeMs: number };
      }> = [{
        audioUrl: useVoiceUrl, startTime: 2,
        duration: useVoiceDur, volume: 100, track: "voice",
      }];
      if (useMusicUrl) {
        segments.push({
          audioUrl: useMusicUrl, startTime: 0,
          duration: durationSeconds + 4, volume: 40, track: "music",
          ducking: { underVoice: true, duckLevel: 50, fadeMs: 500 },
        });
      }
      if (useSfxUrl) {
        segments.push({
          audioUrl: useSfxUrl, startTime: 0.5,
          duration: 3, volume: 50, track: "sfx",
        });
      }
      const mixResult = await engine.mixAudio({
        segments, totalDuration: durationSeconds,
        loudnessTarget: -23, outputFormat: "mp3",
      });
      if (mixResult.mp3Url) setAudioUrl(mixResult.mp3Url);

      // Send stems to timeline
      if (onAudioGenerated) {
        const timelineSegs: TimelineSegment[] = [{
          id: "voice-1", label: "Voice", start: 2,
          end: 2 + useVoiceDur, volume: 100, track: "voice",
          audioUrl: useVoiceUrl,
        }];
        if (useMusicUrl) {
          timelineSegs.push({
            id: "music-1", label: "Music Bed", start: 0,
            end: durationSeconds, volume: 40, track: "music",
            audioUrl: useMusicUrl,
            ducking: { underVoice: true, duckLevel: 50, fadeMs: 500 },
          });
        }
        if (useSfxUrl) {
          timelineSegs.push({
            id: "sfx-1", label: "SFX", start: 0.5,
            end: 3.5, volume: 50, track: "sfx",
            audioUrl: useSfxUrl,
          });
        }
        onAudioGenerated(timelineSegs, duration);
      }
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : "Remix failed");
    }
    setRegenerating(null);
  }, [stemVoiceUrl, stemVoiceDuration, musicUrl, sfxUrls, durationSeconds, engine, duration, onAudioGenerated]);

  // Regenerate just the voice
  const handleRegenerateVoice = useCallback(async () => {
    // A conversation is voiced as one take, cast included: run the whole voice step again.
    if (speakersOf(parseDialogue(scriptText)).length >= 2) { await handleGenerateAudio(); return; }
    const voiceOnlyText = scriptText
      .replace(/\[.*?\]/g, "").replace(/VOICE.*?:\n/g, "")
      .replace(/"/g, "").replace(/\n{2,}/g, " ").trim();
    if (!voiceOnlyText) return;
    setRegenerating("voice");
    try {
      const result = await engine.generateSpeech(applyDelivery(voiceOnlyText, deliveryRef.current).text, selectedVoiceId, applyDelivery(voiceOnlyText, deliveryRef.current).settings);
      setStemVoiceUrl(result.url);
      setStemVoiceDuration(result.duration);
      await handleRemix(result.url, result.duration);
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : "Voice regeneration failed");
    }
    setRegenerating(null);
  }, [scriptText, selectedVoiceId, engine, handleRemix, handleGenerateAudio]);

  // Regenerate just the music
  const handleRegenerateMusic = useCallback(async () => {
    setRegenerating("music");
    try {
      const res = await fetch("/api/audio/music-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Instrumental background music bed, no vocals, no singing, ${musicMood} mood, for a ${tone} ${brand.sectorName} radio ad, ${durationSeconds} seconds, gentle underscore`,
          durationSeconds: durationSeconds + 4,
        }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setMusicUrl(data.url);
        await handleRemix(undefined, undefined, data.url);
      }
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : "Music regeneration failed");
    }
    setRegenerating(null);
  }, [musicMood, tone, brand.sectorName, durationSeconds, handleRemix]);

  // Regenerate just the SFX
  const handleRegenerateSfx = useCallback(async () => {
    setRegenerating("sfx");
    try {
      const res = await fetch("/api/audio/sfx-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `${selectedSfx[0] || brand.sectorName} sound effect for radio ad`,
          durationSeconds: 3,
        }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setSfxUrls([data.url]);
        await handleRemix(undefined, undefined, undefined, data.url);
      }
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : "SFX regeneration failed");
    }
    setRegenerating(null);
  }, [selectedSfx, brand.sectorName, handleRemix]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10">
          <Mic size={20} className="text-accent" />
        </div>
        <div>
          <h2 className="font-heading text-xl font-bold text-text">
            Radio Ad Generator
          </h2>
          <p className="text-sm text-text-muted">
            Create broadcast-ready ads for {brand.name}
            <span className={cn(
              "ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold",
              mode === "automated" ? "bg-accent/10 text-accent" : "bg-blue-500/10 text-blue-400"
            )}>
              {mode === "automated" ? "Automated" : "Hybrid"}
            </span>
          </p>
        </div>
      </div>

      {/* Pipeline Status */}
      {pipelineStep !== "idle" && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "flex items-center gap-3 rounded-xl border px-5 py-3",
            pipelineStep === "complete" ? "border-accent/30 bg-accent/5" : "border-border bg-bg-card"
          )}
        >
          {pipelineStep === "complete" ? (
            <CheckCircle2 size={18} className="text-accent" />
          ) : (
            <Loader2 size={18} className="animate-spin text-accent" />
          )}
          <span className="text-sm font-medium text-text">
            {PIPELINE_LABELS[pipelineStep]}
          </span>
        </motion.div>
      )}

      {/* Generation Error */}
      {generationError && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 px-5 py-3"
        >
          <span className="text-sm font-medium text-red-400">{generationError}</span>
        </motion.div>
      )}

      {/* Step Indicators */}
      <div className="flex items-center gap-2">
        {[1, 2, 3, 4].map((s) => (
          <button
            key={s}
            onClick={() => s <= step && setStep(s)}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full text-xs font-mono font-bold transition-all",
              step >= s
                ? "bg-accent text-bg"
                : "border border-border text-text-muted"
            )}
          >
            {s}
          </button>
        ))}
        <div className="ml-2 text-sm text-text-secondary">
          {step === 1 && "Describe your promotion"}
          {step === 2 && "Select trigger type"}
          {step === 3 && "Choose duration & tone"}
          {step === 4 && "Generate"}
        </div>
      </div>

      {/* Step 1: Promotion Description */}
      <AnimatePresence mode="wait">
        {step >= 1 && (
          <motion.div
            key="step-1"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-xl border border-border bg-bg-card p-5"
          >
            <label className="mb-2 block text-sm font-medium text-text">
              What are you promoting?
            </label>
            <textarea
              value={promotion}
              onChange={(e) => {
                setPromotion(e.target.value);
                if (e.target.value.length > 10 && step === 1) setStep(2);
              }}
              placeholder="e.g. Spring sale — zero deposit finance on all pre-owned cars this weekend only. Free first service included."
              rows={3}
              className="w-full rounded-lg border border-border bg-bg-input px-4 py-3 text-sm text-text placeholder:text-text-muted focus:border-border-focus focus:outline-none resize-none"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Step 2: Trigger Type */}
      {step >= 2 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-xl border border-border bg-bg-card p-5"
        >
          <label className="mb-2 block text-sm font-medium text-text">
            Trigger Type
          </label>
          <div className="relative">
            <button
              onClick={() => setTriggerOpen(!triggerOpen)}
              className="flex w-full items-center justify-between rounded-lg border border-border bg-bg-input px-4 py-3 text-sm text-text hover:border-border-hover transition-colors"
            >
              <span className={triggerType ? "text-text" : "text-text-muted"}>
                {triggerType === "Other" ? (triggerOther.trim() ? `Other: ${triggerOther.trim()}` : "Other") : triggerType || "Select a trigger type..."}
              </span>
              <ChevronDown
                size={16}
                className={cn("text-text-muted transition-transform", triggerOpen && "rotate-180")}
              />
            </button>
            <AnimatePresence>
              {triggerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-bg-card shadow-xl"
                >
                  {TRIGGER_TYPES.map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setTriggerType(t);
                        setTriggerOpen(false);
                        if (step === 2) setStep(3);
                      }}
                      className={cn(
                        "block w-full px-4 py-2.5 text-left text-sm transition-colors first:rounded-t-lg last:rounded-b-lg",
                        triggerType === t
                          ? "bg-accent/10 text-accent"
                          : "text-text-secondary hover:bg-bg-card-hover hover:text-text"
                      )}
                    >
                      {t === "Other" ? "Other (describe your own)" : t}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {triggerType === "Other" && (
            <div className="mt-3">
              <input
                autoFocus
                value={triggerOther}
                onChange={(e) => setTriggerOther(e.target.value)}
                maxLength={160}
                placeholder="What is the trigger? e.g. Leeds Christmas market opens Friday, new store opening, school results day"
                className="w-full rounded-lg border border-border bg-bg-input px-4 py-3 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
              />
              <p className="mt-1 text-xs text-text-muted">The writer uses this as the way in to the ad.</p>
            </div>
          )}
        </motion.div>
      )}

      {/* Step 3: Duration & Tone */}
      {step >= 3 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-xl border border-border bg-bg-card p-5 space-y-4"
        >
          <div>
            <label className="mb-3 block text-sm font-medium text-text">Ad Duration</label>
            <div className="grid grid-cols-3 gap-3">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => setDuration(d)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border p-4 transition-all",
                    duration === d
                      ? "border-accent bg-accent/5 shadow-[0_0_20px_rgba(0,255,150,0.08)]"
                      : "border-border bg-bg-deep hover:border-border-hover"
                  )}
                >
                  <Clock
                    size={20}
                    className={duration === d ? "text-accent" : "text-text-muted"}
                  />
                  <span className={cn("text-lg font-heading font-bold", duration === d ? "text-accent" : "text-text")}>
                    {d}
                  </span>
                  <span className="text-xs text-text-muted">
                    {d === "15s" && "Quick spot"}
                    {d === "30s" && "Standard"}
                    {d === "60s" && "Feature"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-text">Tone</label>
            <div className="flex flex-wrap gap-2">
              {TONES.map((t) => (
                <button
                  key={t.key}
                  onClick={() => {
                    setTone(t.key);
                    if (step === 3) setStep(4);
                  }}
                  className={cn(
                    "rounded-lg border px-4 py-2 text-sm font-medium transition-all",
                    tone === t.key
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border text-text-muted hover:border-border-hover hover:text-text"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* One presenter or a conversation */}
          <div>
            <label className="mb-2 block text-sm font-medium text-text">Voices</label>
            <div className="grid grid-cols-2 gap-3">
              {([
                ["one", "One voice", "A single presenter reads the ad", User],
                ["two", "Conversation", "Two characters play a scene, with an announcer if it needs one", Users],
              ] as const).map(([key, title, hint, Icon]) => (
                <button
                  key={key}
                  onClick={() => setVoiceMode(key)}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-all",
                    voiceMode === key ? "border-accent bg-accent/5" : "border-border bg-bg-deep hover:border-border-hover"
                  )}
                >
                  <Icon size={18} className={cn("mt-0.5 shrink-0", voiceMode === key ? "text-accent" : "text-text-muted")} />
                  <span>
                    <span className={cn("block text-sm font-medium", voiceMode === key ? "text-accent" : "text-text")}>{title}</span>
                    <span className="block text-xs text-text-muted">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
            {voiceMode === "two" && (
              <p className="mt-2 text-xs text-text-muted">
                {script && !isConversation
                  ? "Press Regenerate Script to have this ad rewritten as a conversation."
                  : "Once the script is written you choose and audition a voice for each character, just below it."}
              </p>
            )}
            {voiceMode === "one" && script && isConversation && (
              <p className="mt-2 text-xs text-text-muted">Press Regenerate Script to have this ad rewritten for one voice.</p>
            )}
          </div>

          {/* Voice Selection: listen first, then choose */}
          {voiceMode === "one" && !isConversation && (
          <VoicePicker
            roster={VOICE_ROSTER}
            value={selectedVoiceId}
            sampleLine={voiceSampleLine}
            delivery={delivery}
            onDeliveryChange={setDelivery}
            onChange={(v) => {
              if (!VOICE_ROSTER.some((r) => r.id === v.id)) {
                setExtraVoices((xs) => [...xs, { id: v.id, name: v.name, description: v.description, gender: v.gender === "female" ? "female" : "male" }]);
              }
              setSelectedVoiceId(v.id);
              if (step === 3) setStep(4);
            }}
          />
          )}
        
          {/* Music Bed Selection (Hybrid) */}
          {mode === "hybrid" && (
            <div>
              <label className="mb-2 block text-sm font-medium text-text">
                <Music size={14} className="inline mr-1.5 text-blue-400" />
                Music Bed
              </label>
              <div className="flex flex-wrap gap-2">
                {MUSIC_MOODS.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => { setMusicMood(m.key); setMusicPreviewUrl(""); }}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm transition-all",
                      musicMood === m.key
                        ? "border-blue-500 bg-blue-500/10 text-blue-400"
                        : "border-border text-text-muted hover:border-border-hover hover:text-text"
                    )}
                  >
                    <span className="font-medium">{m.label}</span>
                    <span className="text-xs text-text-muted ml-1">{m.desc}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={handlePreviewMusic}
                disabled={musicPreviewLoading}
                className="mt-2 flex items-center gap-1.5 rounded-lg border border-blue-500/30 px-3 py-1.5 text-xs text-blue-400 hover:bg-blue-500/5 transition-colors disabled:opacity-50"
              >
                {musicPreviewLoading ? (
                  <><Loader2 size={12} className="animate-spin" /> Generating...</>
                ) : musicPreviewUrl ? (
                  <><Volume2 size={12} /> Regenerate Preview</>
                ) : (
                  <><Volume2 size={12} /> Preview Music</>
                )}
              </button>
              {musicPreviewUrl && (
                <p className="mt-1 text-[10px] text-accent font-mono">Music bed ready</p>
              )}
            </div>
          )}

          {/* SFX Selection (Hybrid) */}
          {mode === "hybrid" && brand.audioBrandKit.sfx && brand.audioBrandKit.sfx.length > 0 && (
            <div>
              <label className="mb-2 block text-sm font-medium text-text">
                <Sparkles size={14} className="inline mr-1.5 text-amber-400" />
                Sound Effects
              </label>
              <div className="space-y-1.5">
                {brand.audioBrandKit.sfx.map((sfxName: string) => (
                  <div key={sfxName} className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setSelectedSfx((prev: string[]) =>
                          prev.includes(sfxName) ? prev.filter((s: string) => s !== sfxName) : [...prev, sfxName]
                        );
                      }}
                      className={cn(
                        "flex-1 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-left transition-all",
                        selectedSfx.includes(sfxName)
                          ? "border-amber-500/50 bg-amber-500/10 text-amber-300"
                          : "border-border text-text-muted hover:border-border-hover"
                      )}
                    >
                      <div className={cn(
                        "h-3.5 w-3.5 rounded border flex items-center justify-center",
                        selectedSfx.includes(sfxName)
                          ? "border-amber-500 bg-amber-500"
                          : "border-border"
                      )}>
                        {selectedSfx.includes(sfxName) && (
                          <CheckCircle2 size={10} className="text-bg" />
                        )}
                      </div>
                      {sfxName}
                    </button>
                    <button
                      onClick={() => handlePreviewSfx(sfxName)}
                      disabled={sfxPreviewLoading === sfxName}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-text-muted hover:text-text hover:border-border-hover transition-colors disabled:opacity-50"
                    >
                      {sfxPreviewLoading === sfxName ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Volume2 size={12} />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

        </motion.div>
      )}

      {/* Generate Script Button */}
      {step >= 3 && !script && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <button
            onClick={handleGenerateScript}
            disabled={pipelineStep !== "idle"}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 py-4 text-sm font-bold text-bg transition-all hover:bg-accent-hover",
              pipelineStep !== "idle" && "opacity-60 cursor-not-allowed"
            )}
          >
            <Sparkles size={18} />
            Generate Script
          </button>
        </motion.div>
      )}

      {/* Script Output */}
      {script && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="space-y-4"
        >
          {/* Script Editor — always visible and editable */}
          <ScriptEditor
            script={scriptText}
            onChange={setScriptText}
            duration={duration}
            brandName={brand.name}
            triggerType={triggerType}
            onRegenerateScript={() => {
              setScript(null);
              setScriptText("");
              setScriptApproved(false);
              setAudioGenerated(false);
              handleGenerateScript();
            }}
            onRegenerateAudio={scriptApproved || audioGenerated ? () => handleGenerateAudio() : undefined}
            isGenerating={pipelineStep !== "idle" && pipelineStep !== "complete"}
          />

          {/* Cast: a voice for each character in a conversation */}
          {isConversation && (
            <div className="rounded-xl border border-border bg-bg-card p-5 space-y-4">
              <div>
                <h3 className="font-heading text-sm font-bold text-text">
                  <Users size={14} className="mr-1.5 inline text-accent" />
                  Cast
                  <span className="ml-2 text-xs font-normal text-text-muted">A voice for each character. “Hear it” plays that character&apos;s own lines.</span>
                </h3>
                <p className="mt-1 text-xs text-text-muted">
                  The scene is performed as one take so the voices react to each other, then each line lands on its own clip in the Studio.
                </p>
              </div>
              {cast.map((member) => (
                <VoicePicker
                  key={member.name}
                  label={member.name}
                  note={[member.character, member.age].filter(Boolean).join(" · ")}
                  hideDelivery
                  roster={VOICE_ROSTER}
                  value={member.voiceId}
                  sampleLine={dialogueLines.filter((l) => l.speaker === member.name).map((l) => l.text).join(" ")}
                  delivery={DEFAULT_DELIVERY}
                  onDeliveryChange={() => {}}
                  onChange={(v) => {
                    if (!VOICE_ROSTER.some((r) => r.id === v.id)) {
                      setExtraVoices((xs) => [...xs, { id: v.id, name: v.name, description: v.description, gender: v.gender === "female" ? "female" : "male" }]);
                    }
                    setCast((cs) => cs.map((c) => (c.name === member.name ? { ...c, voiceId: v.id } : c)));
                  }}
                />
              ))}
            </div>
          )}

          {generationError && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-2 text-sm text-red-400">
              {generationError} Press the button again to retry.
            </p>
          )}

          {/* Approve Script Button (shown before first audio generation) */}
          {mode === "hybrid" && !scriptApproved && (
            <button
              onClick={() => {
                setScriptApproved(true);
                handleGenerateAudio();
              }}
              disabled={pipelineStep !== "idle"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 py-4 text-sm font-bold text-bg transition-all hover:bg-accent-hover disabled:opacity-50"
            >
              <CheckCircle2 size={18} />
              Approve Script &amp; Generate Audio
            </button>
          )}

          {/* ComProd Director Score */}
          <ComProdScore
            script={scriptText}
            duration={durationSeconds}
            triggerType={triggerType}
            logoLine={brand.logoLine}
            brandName={brand.name}
            hasMusic={true}
            hasSFX={true}
            onScriptChange={setScriptText}
          />

          {/* Audio Preview */}
          <AudioPreview
            title={`${brand.name} — ${triggerType} Ad`}
            duration={duration}
            isGenerated={audioGenerated}
            audioUrl={audioUrl}
          />

          {/* Individual Element Controls — shown after generation */}
          {audioGenerated && pipelineStep === "complete" && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-border bg-bg-card p-5 space-y-4"
            >
              <h3 className="font-heading text-sm font-bold text-text">
                Adjust Elements
                <span className="ml-2 text-xs font-normal text-text-muted">
                  Change any element and regenerate individually
                </span>
              </h3>

              {/* Voice */}
              <div className="flex items-center gap-3 rounded-lg border border-border bg-bg-deep px-4 py-3">
                <Mic size={14} className="text-accent shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-text">Voice</span>
                  <span className="ml-2 text-xs text-text-muted">
                    {VOICE_ROSTER.find(v => v.id === selectedVoiceId)?.name}
                  </span>
                </div>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => setSelectedVoiceId(e.target.value)}
                  className="rounded-md border border-border bg-bg-card px-2 py-1 text-xs text-text"
                >
                  <optgroup label="Female">
                    {VOICE_ROSTER.filter(v => v.gender === "female").map(v => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Male">
                    {VOICE_ROSTER.filter(v => v.gender === "male").map(v => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </optgroup>
                </select>
                <button
                  onClick={handleRegenerateVoice}
                  disabled={regenerating !== null}
                  className={cn(
                    "rounded-lg bg-accent/10 px-3 py-1.5 text-xs font-bold text-accent hover:bg-accent/20 transition-colors",
                    regenerating !== null && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {regenerating === "voice" ? "Generating..." : "Regen Voice"}
                </button>
              </div>

              {/* Music */}
              <div className="flex items-center gap-3 rounded-lg border border-border bg-bg-deep px-4 py-3">
                <Music size={14} className="text-blue-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-text">Music</span>
                  <span className="ml-2 text-xs text-text-muted">{musicMood} mood</span>
                </div>
                <select
                  value={musicMood}
                  onChange={(e) => setMusicMood(e.target.value)}
                  className="rounded-md border border-border bg-bg-card px-2 py-1 text-xs text-text"
                >
                  {MUSIC_MOODS.map(m => (
                    <option key={m.key} value={m.key}>{m.label}</option>
                  ))}
                </select>
                <button
                  onClick={handleRegenerateMusic}
                  disabled={regenerating !== null}
                  className={cn(
                    "rounded-lg bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-400 hover:bg-blue-500/20 transition-colors",
                    regenerating !== null && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {regenerating === "music" ? "Generating..." : "Regen Music"}
                </button>
              </div>

              {/* SFX */}
              <div className="flex items-center gap-3 rounded-lg border border-border bg-bg-deep px-4 py-3">
                <Volume2 size={14} className="text-amber-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-text">SFX</span>
                  <span className="ml-2 text-xs text-text-muted">
                    {selectedSfx[0] || brand.sectorName}
                  </span>
                </div>
                <button
                  onClick={handleRegenerateSfx}
                  disabled={regenerating !== null}
                  className={cn(
                    "rounded-lg bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-400 hover:bg-amber-500/20 transition-colors",
                    regenerating !== null && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {regenerating === "sfx" ? "Generating..." : "Regen SFX"}
                </button>
              </div>

              {/* Remixing indicator */}
              {regenerating === "remix" && (
                <div className="flex items-center justify-center gap-2 py-2 text-xs text-text-muted">
                  <div className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  Remixing audio...
                </div>
              )}
            </motion.div>
          )}

          {/* Schedule button */}
          {pipelineStep === "complete" && (
            <motion.button
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 py-4 text-sm font-bold text-bg transition-all hover:bg-accent-hover"
            >
              <CheckCircle2 size={18} />
              {mode === "automated" ? "Schedule to Air" : "Export & Schedule"}
            </motion.button>
          )}
        </motion.div>
      )}
    </div>
  );
}
