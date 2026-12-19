// Turn a script into a finished spot on the server: voice, music bed, one sound effect, mixed and levelled.
// Used by the sales team's demo ad builder.

import { generateSpeech, generateDialogue, generateMusic, generateSoundEffect } from "@/lib/audio-engine/elevenlabs-engine";
import { renderStudio, type RenderClip, type RenderTrack } from "@/lib/audio-engine/ffmpeg";
import { keepAudio } from "@/lib/audio-engine/store";
import { execFile } from "child_process";
import { promisify } from "util";
import { randomUUID } from "crypto";
import { join } from "path";
import { AUDIO_DIR, resolveAudioUrl, probeDuration } from "@/lib/audio-engine/ffmpeg";

const run = promisify(execFile);

/**
 * A copy of the voice at a slightly different pace, so an ad with a closing ident fills its slot exactly:
 * never more than 12% quicker when it runs long, never more than 7% slower when it runs short.
 */
async function fitVoice(voice: { url: string; duration: number }, longest: number, shortest: number): Promise<{ url: string; duration: number }> {
  const tempo = voice.duration > longest ? Math.min(1.12, voice.duration / Math.max(1, longest))
    : voice.duration < shortest ? Math.max(0.93, voice.duration / Math.max(1, shortest)) : 1;
  if (Math.abs(tempo - 1) <= 0.01) return voice;
  try {
    const src = await resolveAudioUrl(voice.url), name = `voice-fit-${randomUUID().slice(0, 8)}.mp3`, out = join(AUDIO_DIR, name);
    await run("ffmpeg", ["-y", "-i", src, "-filter:a", `atempo=${tempo.toFixed(4)}`, "-c:a", "libmp3lame", "-b:a", "192k", out], { timeout: 60000 });
    const d = await probeDuration(out);
    console.log("[produce-spot] voice fitted", tempo.toFixed(3), voice.duration.toFixed(2), "->", d);
    return { url: `/api/audio/serve?file=${name}`, duration: d ?? voice.duration / tempo };
  } catch (e) {
    console.error("[produce-spot] fit", e);
    return voice;
  }
}

/** Store a finished ad the moment it is made, so a site restart cannot lose it. */
async function keep(url: string): Promise<void> {
  const name = decodeURIComponent((url.split("file=")[1] || "").split("&")[0]);
  if (name) await keepAudio(name).catch(() => false);
}

/** The words a voice should read: production cues, labels and quote marks removed. */
export function spokenText(script: string): string {
  return script
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:sung|singing|sings|spoken)\)\s*/gi, "")
    .replace(/^\s*VOICE[^\n]*:\s*$/gm, " ")
    .replace(/"/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The effects the SCRIPT asks for (19 Dec 2026): one ambience under the whole ad and one spot effect before the
 * first word. Nothing is added that the script did not write, so every sound belongs to the brand and the scene.
 */
export function scriptSfx(segments: { type: string; direction?: string }[]): { spot: string; spotSeconds: number; ambience: string } {
  const isAmb = (d: string) => /^\s*\[?\s*(AMBIENCE|ATMOS|ATMOSPHERE|BACKGROUND)\b/i.test(d) || /under throughout|throughout|in the background/i.test(d);
  const clean = (d: string) => d.replace(/^\s*\[\s*/, "").replace(/\]\s*$/, "").replace(/^(SFX|AMBIENCE|ATMOS|ATMOSPHERE|BACKGROUND)\s*:?\s*/i, "")
    .replace(/\s*[—–-]\s*(\d+(\.\d+)?\s*s(ec(ond)?s?)?|under\b.*|throughout\b.*)\s*$/i, "").trim().slice(0, 200);
  const firstVoice = segments.findIndex((s) => s.type === "voice");
  const cues = segments.map((s, i) => ({ i, d: String(s.direction ?? "") })).filter((c) => segments[c.i].type === "sfx" && c.d.trim());
  const amb = cues.find((c) => isAmb(c.d));
  const spot = cues.find((c) => !isAmb(c.d) && (firstVoice < 0 || c.i < firstVoice));
  const secs = spot ? Number((spot.d.match(/(\d+(?:\.\d+)?)\s*s/i) || [])[1]) : 0;
  return { spot: spot ? clean(spot.d) : "", spotSeconds: Math.min(4, Math.max(1, secs || 2.5)), ambience: amb ? clean(amb.d) : "" };
}

export interface ProducedSpot {
  audioUrl: string;
  mixed: boolean; // false when only the voice could be made
  duration: number;
}

export async function produceSpot(o: {
  script: string;
  voiceId: string;
  dialogue?: { text: string; voiceId: string }[]; // a conversation, voiced as one take
  bed?: { url: string; offset?: number };          // the brand's own music bed; used instead of making one
  sonicLogo?: { url: string; duration: number };   // the station's own jingle, to close the spot
  duration: number;
  tone: string;
  businessType: string;
  musicStyle: string;
  sfx: string[];
  sfxSeconds?: number;   // length of the opening spot effect
  ambience?: string;     // a sound that runs quietly under the whole ad
  name: string;
}): Promise<ProducedSpot> {
  const text = spokenText(o.script);
  const conversation = !!o.dialogue && o.dialogue.length >= 2;
  if (!text && !conversation) throw new Error("There are no spoken words in the script");

  // The voice is required. Music and effects are added when they can be made.
  const [voiceRaw, music, sfx, amb] = await Promise.all([
    conversation
      ? generateDialogue(o.dialogue as { text: string; voiceId: string }[], { stability: 0.75 })
      : generateSpeech(text, o.voiceId, { stability: 0.75 }),
    o.bed?.url ? Promise.resolve({ url: o.bed.url, duration: o.duration + 4 }) : generateMusic(
      `Instrumental background music bed, no vocals, no singing, ${o.musicStyle}, for a ${o.tone} ${o.businessType} radio ad, ${o.duration} seconds, gentle underscore`,
      o.duration + 4
    ).catch((e) => { console.error("[produce-spot] music", e); return null; }),
    o.sfx[0]
      ? generateSoundEffect(`${o.sfx[0]}. A clean, realistic recording of exactly that sound. No music, no speech.`, o.sfxSeconds ?? 3).catch((e) => { console.error("[produce-spot] sfx", e); return null; })
      : Promise.resolve(null),
    o.ambience
      ? generateSoundEffect(`${o.ambience}. Continuous realistic background ambience, steady level, no music, no words that can be made out.`, Math.min(22, o.duration)).catch((e) => { console.error("[produce-spot] ambience", e); return null; })
      : Promise.resolve(null),
  ]);

  const logo = o.sonicLogo && o.sonicLogo.url ? o.sonicLogo : null;
  console.log("[produce-spot] effects", JSON.stringify({ spot: o.sfx[0] || null, spotMade: !!sfx, ambience: o.ambience || null, ambienceMade: !!amb, ambienceSeconds: amb?.duration ?? 0 }));
  // With a closing ident, the voice must end in time for the ident to finish inside the slot.
  const lead = sfx ? 1.5 : 0.8;
  // 19 Dec 2026 (Peter): the ident must follow the last word at once. Spare time goes at the FRONT as a longer lead-in.
  const JOIN = 0.2, LEAD_MAX = 3.5;
  const identLen = logo ? Math.max(1, logo.duration || 4) : 0;
  // Without an ident the last word still lands close to the end, leaving a short musical tail.
  const longest = logo ? o.duration - lead - JOIN - identLen - 0.1 : o.duration - lead - 1.2;
  const voice = await fitVoice(voiceRaw, longest, longest - (LEAD_MAX - lead));
  if (!music && !sfx && !logo && !amb) { await keep(voice.url); return { audioUrl: voice.url, mixed: false, duration: voice.duration }; }

  const logoLength = identLen;
  const spare = longest - voice.duration;
  const voiceStart = lead + Math.max(0, Math.min(spare, LEAD_MAX - lead));
  const voiceEnd = voiceStart + voice.duration;
  const logoStart = voiceEnd + (logo ? JOIN : 0.15);
  if (logo) console.log("[produce-spot] ident join", `voice ${voice.duration.toFixed(2)}s starts ${voiceStart.toFixed(2)}, ident at ${logoStart.toFixed(2)} for ${logoLength.toFixed(2)}, slot ${o.duration}`);
  // With an ident the ad ends when the ident ends: never dead air after it.
  const total = logo ? logoStart + logoLength + 0.1 : Math.max(o.duration, voiceEnd + 1.2);

  const clips: RenderClip[] = [
    { audioUrl: voice.url, track: "voice-1", role: "voice", start: voiceStart, offset: 0, duration: voice.duration, gain: 1, fadeIn: 0, fadeOut: 0.05 },
  ];
  // With a sonic logo the bed bows out as the logo comes in, so the two pieces of music never fight.
  if (music) clips.push({ audioUrl: music.url, track: "bed", role: "bed", start: 0, offset: Math.max(0, o.bed?.offset ?? 0), duration: logo ? logoStart + 0.6 : total, gain: o.bed?.url ? 0.5 : 0.4, fadeIn: 0, fadeOut: 1 });
  if (sfx) clips.push({ audioUrl: sfx.url, track: "sfx-1", role: "sfx", start: 0.2, offset: 0, duration: Math.min(o.sfxSeconds ?? 3, sfx.duration || 3), gain: 0.5, fadeIn: 0, fadeOut: 0.1 });
  if (amb) {
    // The ambience sits low under everything and bows out as the ident (or the end) arrives. It repeats with a soft overlap if the ad is longer than it.
    const until = logo ? logoStart + 0.3 : total, len = Math.max(2, amb.duration || 10);
    for (let t = 0; t < until - 0.5; t += len - 0.8) {
      clips.push({ audioUrl: amb.url, track: "amb", role: "sfx", start: t, offset: 0, duration: Math.min(len, until - t), gain: 0.32, fadeIn: t === 0 ? 0.3 : 0.8, fadeOut: 0.8 });
    }
  }
  if (logo) clips.push({ audioUrl: logo.url, track: "jingle", role: "jingle", start: logoStart, offset: 0, duration: logoLength, gain: 1, fadeIn: 0, fadeOut: 0.1 });

  const tracks: RenderTrack[] = [
    { id: "voice-1", gain: 1 },
    // Peter, 19 Dec 2026, on the first ad with a brand bed: "The underscore music was a little low in the mix." A brand's own bed is part of its identity, so it sat higher and ducked less. He then found that "a little too dominant": the standard ducking was right ("all other ads have been great"). So a brand bed is only a touch louder than a generated one, and ducks the same.
    { id: "bed", gain: 0.6, duckUnderVoice: true, duckDepth: 0.7 },
    { id: "sfx-1", gain: 1 },
    { id: "amb", gain: 1, duckUnderVoice: true, duckDepth: 0.4 },
    { id: "jingle", gain: 1 },
  ];

  try {
    const out = await renderStudio({ clips, tracks, totalDuration: total, loudness: -16, formats: ["mp3"], name: o.name });
    if (out.mp3Url) { await keep(out.mp3Url); return { audioUrl: out.mp3Url, mixed: true, duration: total }; }
  } catch (e) {
    console.error("[produce-spot] mix", e);
  }
  await keep(voice.url);
  return { audioUrl: voice.url, mixed: false, duration: voice.duration };
}
