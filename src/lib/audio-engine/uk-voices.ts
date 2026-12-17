// Curated British voice roster for UK stations.
// `style` drives the tags shown in the picker; nothing here names the underlying engine.

import type { RosterVoice } from "@/lib/audio-engine/irish-voices";

export const UK_VOICES: RosterVoice[] = [
  { id: "llNlEi50DSCIEuoOIaH7", name: "Jamie", gender: "male", style: "Upbeat British ad voice, bright and confident", tags: ["broadcaster", "upbeat"], featured: true },
  { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily", gender: "female", style: "Velvety, warm, premium ads", tags: ["premium", "warm"], featured: true },
  { id: "hoSRtERLhFa8UfJ6P1JP", name: "Chris", gender: "male", style: "Warm, friendly, made for adverts", tags: ["warm", "trustworthy"], featured: true },
  { id: "Xb7hH8MSUJpSbSDYk0k2", name: "Alice", gender: "female", style: "Clear, friendly, engaging", tags: ["clear", "friendly"], featured: true },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", gender: "male", style: "Steady broadcaster, calm authority", tags: ["broadcaster", "trustworthy"], featured: true },
  { id: "xtw8E1CXDMtNKx4sgP7u", name: "Connor", gender: "male", style: "Energetic and youthful — sport and promotions", tags: ["young", "upbeat"] },
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", gender: "male", style: "Warm, resonant storyteller", tags: ["deep", "story"] },
  { id: "TUupbYgkrwMXwMB2cmVJ", name: "Robert", gender: "male", style: "Natural Northern accent, clear and engaging", tags: ["northern", "clear"] },
  { id: "c8MZcZcr0JnMAwkwnTIu", name: "Jay", gender: "male", style: "Down-to-earth Mancunian, enthusiastic", tags: ["northern", "character"] },
  { id: "DfE5EkknFF950NR6OMui", name: "Bob", gender: "male", style: "Cheeky London character", tags: ["character", "london"] },
  { id: "bPwYieWFNPo6MSKrfS6j", name: "Miles", gender: "male", style: "Relaxed, neutral London voice", tags: ["calm", "conversational"] },
  { id: "yZ3w1DL4ZAxIdOscv2t8", name: "Wilf", gender: "male", style: "Cheerful, quirky and Northern — great for comedy", tags: ["character", "northern"] },
  { id: "a1TnjruAs5jTzdrjL8Vd", name: "Frank", gender: "male", style: "Warm, intimate and clear", tags: ["warm", "soft"] },
  { id: "aHCytOTnUOgfGPn5n89j", name: "Bea", gender: "female", style: "Polished, informative and trustworthy", tags: ["premium", "clear"] },
  { id: "K4k9n8oWj5s31gNdXhwZ", name: "Effy", gender: "female", style: "Clear, professional, neutral English", tags: ["clear", "calm"] },
  { id: "dHZt8yoqTSDwjElzgqey", name: "Jenny", gender: "female", style: "Upbeat and professional", tags: ["upbeat", "clear"] },
  { id: "1fJsn9RpA4AlXZdB4px9", name: "Olivia", gender: "female", style: "Articulate, luxury brands", tags: ["premium", "warm"] },
];

/** Same voices in the shape the sales portal uses. */
export const UK_VOICE_ROSTER = UK_VOICES.map((v) => ({
  id: v.id,
  name: v.name,
  description: v.style,
  gender: v.gender,
}));

export const UK_TONE_VOICE_MAP: Record<string, string[]> = {
  friendly: ["Chris", "Alice", "Jamie", "Frank"],
  urgent: ["Jamie", "Connor", "Jenny"],
  professional: ["Daniel", "Bea", "Effy", "Olivia"],
  humorous: ["Bob", "Wilf", "Jay", "Jamie"],
  emotional: ["Lily", "George", "Frank", "Alice"],
};
