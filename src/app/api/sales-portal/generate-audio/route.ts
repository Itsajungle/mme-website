import type { GenerateAudioRequest, GenerateAudioResponse } from "@/lib/sales-portal/types";
import { produceSpot } from "@/lib/radio/produce-spot";
import { loadStationProfile } from "@/lib/radio/station-profile";
import { reviewScript, scoreFromReview } from "@/lib/radio/review-script";

export const runtime = "nodejs";
export const maxDuration = 120;

const MUSIC: Record<string, string> = {
  friendly: "Warm acoustic, feel-good",
  urgent: "Driving, energetic beat",
  professional: "Smooth, confident corporate",
  humorous: "Playful, bouncy riff",
  emotional: "Heartfelt strings and piano",
};

function calculateComProdScore(
  script: string,
  duration: number,
  tone: string,
  businessType: string,
  sfxCount: number
): { score: number; reason: string } {
  let score = 60;
  const wordCount = script.split(/\s+/).filter(Boolean).length;
  const wordsPerSecond = wordCount / duration;
  if (wordsPerSecond >= 2 && wordsPerSecond <= 3) score += 10;
  else if (wordsPerSecond >= 1.5 && wordsPerSecond <= 3.5) score += 5;
  if (sfxCount >= 1) score += 5;
  if (sfxCount >= 2) score += 5;
  score += 5; // tone alignment
  if (script.toLowerCase().includes("visit") || script.toLowerCase().includes("call") || script.toLowerCase().includes("pop in")) {
    score += 5;
  }
  score += 5; // brand mention
  score += Math.floor(Math.random() * 6);
  score = Math.min(100, Math.max(0, score));

  const reason =
    score >= 85
      ? "Excellent script density and production value"
      : score >= 70
        ? "Good balance of message and production elements"
        : "Solid foundation — consider enriching with more SFX or tighter CTA";

  return { score, reason };
}

export async function POST(request: Request) {
  try {
    const body: GenerateAudioRequest = await request.json();

    if (!body.adId || !body.editedScript || !body.voiceId) {
      return Response.json(
        { success: false, error: "Missing required fields: adId, editedScript, voiceId" },
        { status: 400 }
      );
    }

    // Generate voice audio from edited script
    let audioUrl: string | null = null;
    // The score comes from the same review the creative director screen uses. It runs while the audio is made.
    const reviewing = reviewScript(body.editedScript, "the advertiser");

    try {
      const stationProfile = await loadStationProfile(String(body.stationId || ""));
      const spot = await produceSpot({
        sonicLogo: stationProfile?.sonicLogoOnSpecAds && stationProfile.sonicLogoUrl ? { url: stationProfile.sonicLogoUrl, duration: stationProfile.sonicLogoDuration } : undefined,
        script: body.editedScript,
        voiceId: body.voiceId,
        duration: body.duration ?? 30,
        tone: body.tone ?? "friendly",
        businessType: body.businessType ?? "Other",
        musicStyle: MUSIC[body.tone ?? "friendly"] ?? "Upbeat, bright music bed",
        sfx: [],
        name: "demo ad",
      });
      audioUrl = spot.audioUrl;
    } catch (audioErr) {
      console.error("[sales-portal/generate-audio] Voice generation failed:", audioErr);
    }

    // Calculate metrics
    const { score, reason } = scoreFromReview(await reviewing);

    if (!audioUrl) {
      // Say so plainly: a placeholder tone passed off as the ad helps nobody.
      return Response.json({ success: false, error: "The audio could not be made. Please try again." }, { status: 502 });
    }

    const response: GenerateAudioResponse = {
      success: true,
      adId: body.adId,
      audioUrl,
      comptrodScore: score,
      scoreReason: reason,
    };

    return Response.json(response);
  } catch (error) {
    console.error("[sales-portal/generate-audio] Error:", error);
    return Response.json(
      { success: false, error: "Audio generation failed", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
