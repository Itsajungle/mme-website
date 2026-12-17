// Turn a script into a finished spot on the server: voice, music bed, one sound effect, mixed and levelled.
// Used by the sales team's spec ad builder.

import { generateSpeech, generateDialogue, generateMusic, generateSoundEffect } from "@/lib/audio-engine/elevenlabs-engine";
import { renderStudio, type RenderClip, type RenderTrack } from "@/lib/audio-engine/ffmpeg";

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

export interface ProducedSpot {
  audioUrl: string;
  mixed: boolean; // false when only the voice could be made
  duration: number;
}

export async function produceSpot(o: {
  script: string;
  voiceId: string;
  dialogue?: { text: string; voiceId: string }[]; // a conversation, voiced as one take
  duration: number;
  tone: string;
  businessType: string;
  musicStyle: string;
  sfx: string[];
  name: string;
}): Promise<ProducedSpot> {
  const text = spokenText(o.script);
  if (!text) throw new Error("There are no spoken words in the script");

  // The voice is required. Music and effects are added when they can be made.
  const [voice, music, sfx] = await Promise.all([
    o.dialogue && o.dialogue.length >= 2
      ? generateDialogue(o.dialogue, { stability: 0.75 })
      : generateSpeech(text, o.voiceId, { stability: 0.75 }),
    generateMusic(
      `Instrumental background music bed, no vocals, no singing, ${o.musicStyle}, for a ${o.tone} ${o.businessType} radio ad, ${o.duration} seconds, gentle underscore`,
      o.duration + 4
    ).catch((e) => { console.error("[produce-spot] music", e); return null; }),
    o.sfx[0]
      ? generateSoundEffect(`${o.sfx[0]} sound effect for radio ad`, 3).catch((e) => { console.error("[produce-spot] sfx", e); return null; })
      : Promise.resolve(null),
  ]);

  if (!music && !sfx) return { audioUrl: voice.url, mixed: false, duration: voice.duration };

  const voiceStart = sfx ? 1.5 : 0.8;
  const total = Math.max(o.duration, voiceStart + voice.duration + 1.2);
  const clips: RenderClip[] = [
    { audioUrl: voice.url, track: "voice-1", role: "voice", start: voiceStart, offset: 0, duration: voice.duration, gain: 1, fadeIn: 0, fadeOut: 0.05 },
  ];
  if (music) clips.push({ audioUrl: music.url, track: "bed", role: "bed", start: 0, offset: 0, duration: total, gain: 0.4, fadeIn: 0, fadeOut: 1 });
  if (sfx) clips.push({ audioUrl: sfx.url, track: "sfx-1", role: "sfx", start: 0.2, offset: 0, duration: Math.min(3, sfx.duration || 3), gain: 0.5, fadeIn: 0, fadeOut: 0.1 });
  const tracks: RenderTrack[] = [
    { id: "voice-1", gain: 1 },
    { id: "bed", gain: 0.6, duckUnderVoice: true, duckDepth: 0.7 },
    { id: "sfx-1", gain: 1 },
  ];

  try {
    const out = await renderStudio({ clips, tracks, totalDuration: total, loudness: -16, formats: ["mp3"], name: o.name });
    if (out.mp3Url) return { audioUrl: out.mp3Url, mixed: true, duration: total };
  } catch (e) {
    console.error("[produce-spot] mix", e);
  }
  return { audioUrl: voice.url, mixed: false, duration: voice.duration };
}
