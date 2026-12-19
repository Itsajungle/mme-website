// The demo ad maker as a function, for the Desk. Copied from the sales portal's generate route on 18 Dec 2026;
// the two should be brought back together into one after the Nation demo.

import { evaluateConcept } from "@/lib/kova";
import { generateScript, type GeneratedScript, type ScriptSegment } from "@/lib/audio-engine/script-generator";
import { localeForStation } from "@/lib/demo-locale";
import { writeRadioScript } from "@/lib/radio/write-script";
import { produceSpot, scriptSfx } from "@/lib/radio/produce-spot";
import { loadStationProfile } from "@/lib/radio/station-profile";
import { reviewScript, scoreFromReview } from "@/lib/radio/review-script";
import { UK_VOICE_ROSTER, UK_TONE_VOICE_MAP } from "@/lib/audio-engine/uk-voices";
import type { GenerateRequest, GenerateResponse } from "@/lib/sales-portal/types";
import { VOICE_ROSTER, TONE_VOICE_MAP } from "@/lib/sales-portal/types";

// ── Helpers ─────────────────────────────────────────────────

function generateId(): string {
  return `ad-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function selectVoice(tone: string, uk: boolean): (typeof VOICE_ROSTER)[number] {
  const roster = uk ? UK_VOICE_ROSTER : VOICE_ROSTER;
  const toneMap = uk ? UK_TONE_VOICE_MAP : TONE_VOICE_MAP;
  const preferred = toneMap[tone] ?? toneMap.friendly;
  const name = preferred[Math.floor(Math.random() * preferred.length)];
  return (roster.find((v) => v.name === name) ?? roster[0]) as (typeof VOICE_ROSTER)[number];
}

function selectMusicGenre(tone: string, businessType: string): string {
  const genreMap: Record<string, string> = {
    friendly: "Warm acoustic, feel-good",
    urgent: "Driving, energetic beat",
    professional: "Smooth, confident corporate",
    humorous: "Playful, bouncy riff",
    emotional: "Heartfelt strings & piano",
  };
  return genreMap[tone] ?? "Upbeat, bright music bed";
}

function selectSfxSpots(businessType: string): string[] {
  const sfxMap: Record<string, string[]> = {
    Automotive: ["Engine start", "Keys jingle"],
    Hospitality: ["Sizzling pan", "Cork pop"],
    Retail: ["Shopping bag rustle", "Cash register"],
    "Financial Services": ["Pen on paper", "Notification chime"],
    Tourism: ["Bird call", "Water splash"],
    "Food & Drink": ["Sizzling grill", "Pour drink"],
    "Health & Wellness": ["Gentle chime", "Water flowing"],
    Entertainment: ["Crowd cheer", "Spotlight buzz"],
  };
  return sfxMap[businessType] ?? ["Whoosh transition", "Soft chime"];
}

function calculateComProdScore(
  script: string,
  duration: number,
  tone: string,
  businessType: string,
  sfxCount: number
): { score: number; reason: string } {
  let score = 60;

  // Word density scoring
  const wordCount = script.split(/\s+/).filter(Boolean).length;
  const wordsPerSecond = wordCount / duration;
  if (wordsPerSecond >= 2 && wordsPerSecond <= 3) score += 10;
  else if (wordsPerSecond >= 1.5 && wordsPerSecond <= 3.5) score += 5;

  // SFX enrichment
  if (sfxCount >= 1) score += 5;
  if (sfxCount >= 2) score += 5;

  // Tone alignment
  score += 5;

  // CTA presence
  if (script.toLowerCase().includes("visit") || script.toLowerCase().includes("call") || script.toLowerCase().includes("pop in")) {
    score += 5;
  }

  // Brand mention
  score += 5;

  // Variation bonus
  score += Math.floor(Math.random() * 6);

  score = Math.min(100, Math.max(0, score));

  const reasons = [];
  if (score >= 85) reasons.push("Excellent script density and production value");
  else if (score >= 70) reasons.push("Good balance of message and production elements");
  else reasons.push("Solid foundation — consider enriching with more SFX or tighter CTA");

  return { score, reason: reasons[0] };
}

// ── POST Handler ────────────────────────────────────────────

export async function runGenerate(body: GenerateRequest): Promise<Response> {
  try {

    // Step 1: Validate
    if (!body.advertiserName || !body.businessType || !body.keyMessage || !body.duration || !body.tone || !body.mode) {
      return Response.json(
        { success: false, error: "Missing required fields: advertiserName, businessType, keyMessage, duration, tone, mode" },
        { status: 400 }
      );
    }

    if (![15, 30, 45, 60].includes(body.duration)) {
      return Response.json(
        { success: false, error: "Duration must be 15, 30, 45, or 60 seconds" },
        { status: 400 }
      );
    }

    const adId = generateId();
    const advertiserId = body.advertiserId ?? `adv-${Date.now()}`;

    // Step 2: Concept Gate
    const conceptResult = evaluateConcept({
      brandSlug: body.advertiserName.toLowerCase().replace(/\s+/g, "-"),
      title: `Demo Ad: ${body.advertiserName}`,
      description: body.keyMessage,
      targetAudience: "Local radio listeners",
      tone: body.tone,
      medium: "audio",
      duration: body.duration * 1000,
    });

    if (conceptResult.status === "rejected") {
      return Response.json(
        { success: false, error: "Concept did not pass creative review. Please refine your key message.", conceptFeedback: conceptResult.feedback },
        { status: 400 }
      );
    }

    // Step 3: Generate Script
    const scriptDuration = body.duration <= 15 ? 15 : body.duration <= 30 ? 30 : 60;
    const templateScript = () => generateScript({
      brand: {
        name: body.advertiserName,
        locations: [{ name: body.advertiserName, address: "your local branch" }],
        logoLine: body.advertiserName,
        sector: body.businessType.toLowerCase(),
      },
      promotion: body.keyMessage,
      triggerType: "Seasonal",
      duration: scriptDuration,
      tone: body.tone,
    });

    // The book-driven writer is the first choice. The template is the safety net.
    const uk = localeForStation(body.stationId) === "uk";
    let generated: GeneratedScript = templateScript();
    let aiCast: { name?: string; gender?: string }[] = [];
    try {
      const aiRes = await writeRadioScript({
        promotion: body.keyMessage,
        duration: scriptDuration,
        tone: body.tone,
        triggerType: "general",
        brandName: body.advertiserName,
        businessType: body.businessType,
        locations: [],
        logoLine: body.advertiserName,
        market: uk ? "uk" : "ie",
        voices: body.voices === "two" ? "two" : "one",
        stationId: body.stationId,
        closingIdentSeconds: Number((body as { brandIdent?: { url?: string; duration?: number } }).brandIdent?.url ? (body as { brandIdent?: { duration?: number } }).brandIdent?.duration || 4 : 0),
      });
      if (aiRes.status === 200) {
        const ai = aiRes.data;
        if (Array.isArray(ai.segments) && ai.segments.some((seg: { type: string }) => seg.type === "voice")) {
          const segments: ScriptSegment[] = ai.segments.map(
            (seg: { type: string; text?: string; direction?: string; speaker?: string; delivery?: string }) => {
              if (seg.type === "voice") {
                const text = String(seg.text ?? "");
                const speaker = seg.speaker ? String(seg.speaker).toUpperCase().replace(/[^A-Z0-9 '-]/g, "").trim() || undefined : undefined;
                const delivery = seg.delivery ? String(seg.delivery).replace(/[()\[\]:\n"]/g, "").trim() || undefined : undefined;
                return { type: "voice" as const, text, duration: text.split(/\s+/).filter(Boolean).length / 2.5, speaker, delivery };
              }
              const direction = String(seg.direction ?? "");
              return { type: seg.type === "sfx" ? ("sfx" as const) : ("music" as const), text: "", duration: 2, direction };
            }
          );
          const fullText = segments
            .map((seg) => (seg.type === "voice" ? `VOICE${seg.speaker ? ` — ${seg.speaker}${seg.delivery ? ` (${seg.delivery})` : ""}` : ""}:\n"${seg.text}"` : seg.direction ?? ""))
            .filter(Boolean)
            .join("\n\n");
          generated = {
            ...generated,
            segments,
            fullText,
            wordCount: Number(ai.wordCount) || generated.wordCount,
            estimatedDuration: Number(ai.estimatedDuration) || generated.estimatedDuration,
          };
          aiCast = Array.isArray(ai.cast) ? ai.cast : [];
        }
      }
    } catch (aiErr) {
      console.error("[sales-portal] Writer unavailable, using template script:", aiErr);
    }

    // Step 4: Select voice based on tone
    const roster = (uk ? UK_VOICE_ROSTER : VOICE_ROSTER) as { id: string; name: string; gender: string }[];
    const chosenVoice = body.voiceId ? roster.find((v) => v.id === body.voiceId) : undefined;
    // A client sheet may ask for a voice of one gender, a music style and its own effects.
    const wants = body as GenerateRequest & { musicStyle?: string; sfx?: string[]; voiceGender?: string; brandIdent?: { url: string; duration: number }; brandBed?: { url: string; offset?: number } };
    const g = wants.voiceGender === "female" || wants.voiceGender === "male" ? wants.voiceGender[0] : "";
    const ofGender = g ? roster.filter((v) => String(v.gender).toLowerCase().startsWith(g)) : [];
    const byTone = selectVoice(body.tone, uk);
    const sheetVoice = ofGender.length ? (ofGender.find((v) => v.id === byTone.id) ?? ofGender[Math.floor(Math.random() * ofGender.length)]) : undefined;
    const voice = (chosenVoice ?? sheetVoice ?? byTone) as (typeof VOICE_ROSTER)[number];
    const musicStyle = wants.musicStyle?.trim() || selectMusicGenre(body.tone, body.businessType);
    const fromScript = scriptSfx(generated.segments);
    const sfxSpots = [fromScript.ambience, fromScript.spot].filter(Boolean);
    void selectSfxSpots;

    // For HYBRID mode: return script only, no audio
    if (body.mode === "hybrid") {
      const response: GenerateResponse = {
        success: true,
        adId,
        advertiserId,
        advertiserName: body.advertiserName,
        businessType: body.businessType,
        keyMessage: body.keyMessage,
        duration: body.duration,
        tone: body.tone,
        mode: "hybrid",
        script: generated.fullText,
        voiceId: voice.id,
        musicStyle,
        sfxSpots,
        audioUrl: null,
        comptrodScore: 0,
        scoreReason: "Pending audio generation",
        status: "script-ready",
      };
      return Response.json(response);
    }

    // AUTOMATED mode: generate full audio pipeline
    // Steps 5-8: Voice → Music → SFX → Mix (simulated for demo)
    let audioUrl: string | null = null;
    // The score comes from the same review the creative director screen uses. It runs while the audio is made.
    const reviewing = reviewScript(generated.fullText, body.advertiserName);

    try {
      // Voice, music bed and a sound effect, mixed into a finished spot.
      // Made directly here: this route calling its own site over the network failed silently.
      // A conversation: cast each character by gender, with the announcer on the chosen voice.
      const spokenSegs = generated.segments.filter((s) => s.type === "voice");
      const names = Array.from(new Set(spokenSegs.map((s) => s.speaker).filter(Boolean))) as string[];
      let dialogue: { text: string; voiceId: string }[] | undefined;
      if (names.length >= 2) {
        const used = new Set<string>();
        const castVoice = new Map<string, string>();
        for (const name of names) {
          const hint = aiCast.find((c) => String(c.name || "").trim().toUpperCase() === name);
          const g = String(hint?.gender || "").toLowerCase();
          const gender = g.startsWith("f") ? "female" : g.startsWith("m") ? "male" : "";
          const pick =
            (name === "ANNOUNCER" && !used.has(voice.id) ? roster.find((v) => v.id === voice.id) : undefined) ||
            roster.find((v) => !used.has(v.id) && v.id !== voice.id && (!gender || v.gender === gender)) ||
            roster.find((v) => !used.has(v.id)) ||
            roster[0];
          used.add(pick.id);
          castVoice.set(name, pick.id);
        }
        dialogue = spokenSegs.map((s) => ({
          text: (s.delivery ? `[${s.delivery}] ` : "") + s.text,
          voiceId: castVoice.get(s.speaker || names[0]) || voice.id,
        }));
      }

      const spot = await produceSpot({
        dialogue,
        // 19 Dec 2026 (Peter): an ad closes on the BRAND's own short ident, never the station's jingle.
        bed: wants.brandBed?.url ? { url: wants.brandBed.url, offset: Number(wants.brandBed.offset) || 0 } : undefined,
        sonicLogo: wants.brandIdent?.url ? { url: wants.brandIdent.url, duration: Number(wants.brandIdent.duration) || 4 } : undefined,
        script: generated.segments.filter((s) => s.type === "voice").map((s) => s.text).join(" "),
        voiceId: voice.id,
        duration: body.duration,
        tone: body.tone,
        businessType: body.businessType,
        musicStyle,
        sfx: fromScript.spot ? [fromScript.spot] : [],
        sfxSeconds: fromScript.spotSeconds,
        ambience: fromScript.ambience,
        name: `${body.advertiserName} demo ad`,
      });
      audioUrl = spot.audioUrl;
    } catch (audioErr) {
      console.error("[sales-portal] Audio generation failed, returning script-only:", audioErr);
    }

    if (!audioUrl) {
      // Say so plainly instead of reporting a finished ad with nothing to play.
      return Response.json({ success: false, error: "The script was written but the audio could not be made. Please try again." }, { status: 502 });
    }

    // Step 9: Calculate ComProd Score
    const voiceText = generated.segments.filter((s) => s.type === "voice").map((s) => s.text).join(" ");
    void voiceText;
    const { score, reason } = scoreFromReview(await reviewing);

    const response: GenerateResponse = {
      success: true,
      adId,
      advertiserId,
      advertiserName: body.advertiserName,
      businessType: body.businessType,
      keyMessage: body.keyMessage,
      duration: body.duration,
      tone: body.tone,
      mode: "automated",
      script: generated.fullText,
      voiceId: voice.id,
      musicStyle,
      sfxSpots,
      audioUrl,
      comptrodScore: score,
      scoreReason: reason,
      status: "complete",
    };

    return Response.json(response);
  } catch (error) {
    console.error("[sales-portal/generate] Error:", error);
    return Response.json(
      { success: false, error: "Generation failed", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
