// The client sheet: what the assistant knows about an advertiser, kept once and reused for every ad.
// Its sections are Peter Stone's Audio Briefing Form. Research fills what it can from the client's own
// website and what the rep said; the rep confirms it before any of it is used in an ad.

import Anthropic from "@anthropic-ai/sdk";
import { ensureWork } from "./royalties";
import { randomUUID } from "crypto";
import { generateJingle, generateSoundEffect, generateSpeech, listVoices } from "@/lib/audio-engine/elevenlabs-engine";
import { renderStudio, resolveAudioUrl, saveCleanAudio, type RenderClip } from "@/lib/audio-engine/ffmpeg";
import { execFile } from "child_process";
import { keepAudio } from "@/lib/audio-engine/store";
import { CRA_SONIC_BRANDING } from "@/lib/radio/creative-principles";

export const FORM_FIELDS = {
  description: "What the business is and sells, in a sentence or two",
  locations: "Where they trade",
  tone_of_voice: "How they want to come over, in brief",
  existing_sound: "Any existing jingle, sonic logo, brand voice, music or strapline they already use",
  mandatory_inclusions: "Things an ad must include (website, phone number, strapline, legal line)",
  role_of_advertising: "What advertising is for: awareness, shifting image, sales, loyalty",
  other_advertising: "Other advertising or communication the brand uses now",
  market_position: "The position the brand holds in its market",
  competitors: "Closest competitors and how this business differs",
  current_customers: "Who buys from them now",
  want_to_reach: "Who they would like to appeal to",
  audience_in_real_terms: "The people in real terms, not demographics: how they feel, what they like, what motivates them",
  why_not_buying: "Why those people do not buy now",
  right_moment: "When those people are in the right frame of mind to buy",
  seasonality: "Where the market lives, the purchase cycle and any seasonality",
  the_challenge: "How they want the product or service to be seen",
  unique_qualities: "The unique qualities that will help meet the challenge",
} as const;
export type FormKey = keyof typeof FORM_FIELDS;

export interface Sound {
  tone: "friendly" | "urgent" | "professional" | "humorous" | "emotional";
  voice_gender: "female" | "male" | "either";
  voice_style: string;
  music_style: string;
  sfx: string[];
  ad_style: "one" | "two";
  reasoning: string;
}
export interface ClientSheet {
  station_id: string; prospect_id: string; business: string; website: string | null;
  form: Partial<Record<FormKey, string>>; sound: Sound | null; gaps: string[];
  status: "draft" | "confirmed"; corrections: string | null; ads_made: number;
  ident_url: string | null; ident_duration: number | null; ident_source: "client" | "proposed" | null;
  ident_design?: { form?: string; music?: string; lyrics?: string; under?: string; ending?: string } | null;
  bed_url?: string | null; bed_offset?: number | null; bed_seconds?: number | null;
  motif_url?: string | null; motif_at?: string | null; motif_seconds?: number | null;
  review_status?: string; review_note?: string | null; review_locked?: boolean; rep_requests?: { at: string; text: string }[];
  ident_previous?: { url: string; duration: number | null; source: "client" | "proposed" | null; at: string }[];
  ident_words?: string | null; ident_words_at?: string | null; signature_at?: string | null;
}

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}
const TONES = ["friendly", "urgent", "professional", "humorous", "emotional"] as const;
const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function loadSheet(stationId: string, prospectId: string): Promise<ClientSheet | null> {
  const st = store();
  if (!st || !/^[a-zA-Z0-9-]{1,60}$/.test(prospectId)) return null;
  const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}&limit=1`, { headers: st.headers, cache: "no-store" });
  return r.ok ? ((await r.json())[0] as ClientSheet | undefined) ?? null : null;
}

/** Businesses this station already has on record whose name matches. */
export async function findClients(stationId: string, name: string): Promise<{ prospect_id: string; name: string; sector: string | null; location: string | null; is_client: boolean; sheet: ClientSheet | null }[]> {
  const st = store();
  const q = name.replace(/[^\p{L}\p{N} '&.-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!st || q.length < 2) return [];
  const words = q.split(" ").filter((w) => w.length > 1 && !/^(the|and|ltd|limited|co)$/i.test(w)).slice(0, 4);
  if (!words.length) return [];
  const filter = words.map((w) => `name.ilike.*${encodeURIComponent(w.replace(/[.&']/g, "_"))}*`).join(",");
  const r = await fetch(`${st.base}/rest/v1/radio_prospects?station_id=eq.${encodeURIComponent(stationId)}&and=(${filter})&select=id,name,sector,location,is_client&limit=5`, { headers: st.headers, cache: "no-store" });
  const rows = r.ok ? ((await r.json()) as { id: string; name: string; sector: string | null; location: string | null; is_client: boolean | null }[]) : [];
  return Promise.all(rows.map(async (p) => ({ prospect_id: p.id, name: p.name, sector: p.sector, location: p.location, is_client: p.is_client === true, sheet: await loadSheet(stationId, p.id) })));
}

/** The visible words of a public web page. Refuses anything that is not an ordinary public site. */
async function readWebsite(raw: string): Promise<{ url: string; text: string } | null> {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || !host.includes(".") || /^(localhost|.*\.(local|internal|lan|home|test))$/.test(host) || /^[\d.]+$/.test(host) || host.includes(":") || u.port) return null;
  const grab = async (url: string): Promise<string> => {
    try {
      const res = await fetch(url, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(12000), headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-GB,en;q=0.9" } });
      if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) { console.error("[desk] website", url, res.status, res.headers.get("content-type")); return ""; }
      const html = (await res.text()).slice(0, 400000);
      return html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
    } catch (e) { console.error("[desk] website", url, e instanceof Error ? `${e.name}: ${e.message}` : e); return ""; }
  };
  const home = await grab(u.origin + (u.pathname === "/" ? "" : u.pathname));
  if (!home) return null;
  const about = await grab(u.origin + "/about");
  return { url: u.origin, text: (home.slice(0, 9000) + (about && about !== home ? "\n\nABOUT PAGE:\n" + about.slice(0, 5000) : "")).slice(0, 14000) };
}

export interface ResearchInput { stationId: string; stationName: string; area: string; business: string; sector: string; location: string; website: string; repNotes: string; existingSound: string; prospectId?: string }
export interface ResearchResult { sheet: ClientSheet; websiteRead: boolean; found: string[] }

/** Research a new client and save a draft sheet with a proposed sound. Nothing here is used in an ad until the rep confirms it. */
export async function researchClient(inp: ResearchInput): Promise<ResearchResult | { error: string }> {
  const st = store(), key = process.env.ANTHROPIC_API_KEY;
  if (!st || !key) return { error: "Research is not available at the moment." };
  const site = inp.website ? await readWebsite(inp.website) : null;
  const fields = Object.entries(FORM_FIELDS).map(([k, d]) => `  "${k}": "${d}"`).join(",\n");
  const system = `You prepare a radio station's creative brief for a new advertiser. You are given what the sales rep said and, if there is one, the words from the advertiser's own website.

Reply with JSON only, in this shape:
{
 "form": {
${fields}
 },
 "found": ["three to five short plain statements of what you learned about the business, each one supported by the material"],
 "sound": {
  "tone": "friendly | urgent | professional | humorous | emotional",
  "voice_gender": "female | male | either",
  "voice_style": "a few words: age feel, warmth, pace, accent only if the material supports it",
  "music_style": "a few words for a music bed, no artist or song names",
  "sfx": ["up to two sound effects that belong to this business, or none"],
  "ad_style": "one (a single voice) | two (a short scene between characters)",
  "reasoning": "two or three sentences: why this sound suits this business, its customers and its competition"
 },
 "gaps": ["up to three short questions for the rep, only for things that matter to the ad and that you could not find"]
}

RULES
- FORM: fill a field only from the rep's words or the website. If the material does not say, use an empty string. Never invent names, prices, dates, awards, claims, competitors or statistics.
- existing_sound: only what the rep said or the site states. If the rep said there is none, write "None yet".
- SOUND is your professional recommendation, not a fact. Base it on what kind of business this is, who buys from it and how its market usually advertises. If the business already has a jingle, voice or strapline, build on it and say so.
- A scene between characters suits everyday, relatable purchases; a single voice suits trust, expertise and anything serious.
- British English. No dashes used as punctuation. Never mention software, AI or any tool.`;
  const user = JSON.stringify({ business: inp.business, kind_of_business: inp.sector, where: inp.location, station: inp.stationName, station_area: inp.area,
    rep_said: inp.repNotes, existing_jingle_or_voice: inp.existingSound || "not said", website: site ? site.url : "none given or not readable", website_words: site ? site.text : "" });
  let out: Record<string, unknown>;
  try {
    const client = new Anthropic({ apiKey: key });
    const res = await client.messages.create({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6", max_tokens: 2200, system, messages: [{ role: "user", content: user }] });
    const text = res.content.map((c) => ("text" in c ? c.text : "")).join("");
    out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch (e) {
    console.error("[desk] research", e);
    return { error: "The research did not come back. Try again in a moment." };
  }
  const rawForm = (out.form ?? {}) as Record<string, unknown>, form: Partial<Record<FormKey, string>> = {};
  for (const k of Object.keys(FORM_FIELDS) as FormKey[]) { const v = s(rawForm[k], 700); if (v) form[k] = v; }
  if (inp.existingSound && !form.existing_sound) form.existing_sound = s(inp.existingSound, 400);
  const rs = (out.sound ?? {}) as Record<string, unknown>;
  const sound: Sound = {
    tone: (TONES as readonly string[]).includes(String(rs.tone)) ? (rs.tone as Sound["tone"]) : "friendly",
    voice_gender: rs.voice_gender === "female" || rs.voice_gender === "male" ? rs.voice_gender : "either",
    voice_style: s(rs.voice_style, 160), music_style: s(rs.music_style, 160),
    sfx: (Array.isArray(rs.sfx) ? rs.sfx : []).map((x) => s(x, 60)).filter(Boolean).slice(0, 2),
    ad_style: rs.ad_style === "one" ? "one" : "two", reasoning: s(rs.reasoning, 700),
  };
  const gaps = (Array.isArray(out.gaps) ? out.gaps : []).map((x) => s(x, 200)).filter(Boolean).slice(0, 3);
  const found = (Array.isArray(out.found) ? out.found : []).map((x) => s(x, 220)).filter(Boolean).slice(0, 5);

  const prospectId = inp.prospectId || `d-${randomUUID().slice(0, 8)}`;
  if (!inp.prospectId) {
    const pr = await fetch(`${st.base}/rest/v1/radio_prospects?on_conflict=station_id,id`, {
      method: "POST", headers: { ...st.headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ station_id: inp.stationId, id: prospectId, name: inp.business.slice(0, 120), sector: inp.sector.slice(0, 60) || null, pipeline_stage: "first-contact", temperature: "warm",
        location: inp.location.slice(0, 160) || null, website: site?.url ?? null, notes: "Brief taken by the production assistant.", updated_at: new Date().toISOString() }),
    });
    if (!pr.ok) { console.error("[desk] prospect", pr.status, (await pr.text()).slice(0, 200)); return { error: "The client could not be saved. Try again in a moment." }; }
  }
  const given = inp.website.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").slice(0, 120);
  const row = { station_id: inp.stationId, prospect_id: prospectId, business: inp.business.slice(0, 120), website: site?.url ?? (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(given) ? given : null), form, sound, gaps, status: "draft", updated_at: new Date().toISOString() };
  const sr = await fetch(`${st.base}/rest/v1/radio_client_sheets?on_conflict=station_id,prospect_id`, { method: "POST", headers: { ...st.headers, Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(row) });
  const saved = sr.ok ? ((await sr.json())[0] as ClientSheet | undefined) : undefined;
  if (!saved) { console.error("[desk] sheet", sr.status); return { error: "The client sheet could not be saved. Try again in a moment." }; }
  return { sheet: saved, websiteRead: !!site, found };
}

/** The rep has agreed the sheet (with any corrections). From here it can shape ads. */
export async function confirmSheet(stationId: string, prospectId: string, corrections: string): Promise<ClientSheet | null> {
  const st = store(), cur = await loadSheet(stationId, prospectId);
  if (!st || !cur) return null;
  const note = s(corrections, 1200);
  const merged = [cur.corrections, note].filter(Boolean).join(" | ").slice(-2000) || null;
  const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, {
    method: "PATCH", headers: { ...st.headers, Prefer: "return=representation" }, body: JSON.stringify({ status: "confirmed", corrections: merged, updated_at: new Date().toISOString() }) });
  return r.ok ? ((await r.json())[0] as ClientSheet | undefined) ?? null : null;
}

/**
 * The brand's own short ident, which closes every ad for them (the book: "End every ad on it").
 * A client's existing ident is used as it is. If they have none, one is proposed once and then reused,
 * so every ad for that client ends the same way.
 */
/**
 * A bare sheet for a business whose rep skipped the research, so that its ident has somewhere to live
 * and every later ad for it ends the same way. It holds no facts and is not "confirmed".
 */
export async function holdingSheet(stationId: string, prospectId: string, business: string): Promise<ClientSheet | null> {
  const st = store();
  if (!st || !/^[a-zA-Z0-9-]{1,60}$/.test(prospectId)) return null;
  await fetch(`${st.base}/rest/v1/radio_client_sheets?on_conflict=station_id,prospect_id`, {
    method: "POST", headers: { ...st.headers, Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify({ station_id: stationId, prospect_id: prospectId, business: business.slice(0, 120), form: {}, gaps: [], status: "draft" }) }).catch(() => null);
  return loadSheet(stationId, prospectId);
}

export async function brandIdent(sh: ClientSheet, toneHint = "friendly"): Promise<{ url: string; duration: number; proposed: boolean } | null> {
  if (sh.ident_url) return { url: sh.ident_url, duration: Number(sh.ident_duration) || 4, proposed: sh.ident_source !== "client" };
  const st = store();
  if (!st || !process.env.ELEVENLABS_API_KEY) return null;
  const r = await changeIdent(sh, "", toneHint);
  return "error" in r ? null : { url: r.url, duration: r.duration, proposed: true };
}

interface IdentPlan { form: string; music: string; lyrics: string; under: string; ending: string; claps: number[] }

/**
 * Designs the ident before anything is made, to the sonic branding chapter of the book: fit first. A football club
 * gets a terrace chant with claps, not a pleasant sung jingle. Peter, 19 Dec 2026: "Saltgate Town might have a
 * football-style chant with clapping (2 claps, 3 claps, 4 claps, Saltgate!) so much more like a football chant."
 */
async function designIdent(sh: ClientSheet, instruction: string, toneHint: string): Promise<IdentPlan> {
  const fallback: IdentPlan = { form: "sung name", music: `One clear, catchy sung phrase of the brand name. ${instruction || sh.sound?.music_style || "Warm and bright"}.`, lyrics: sh.business, under: "", ending: "", claps: [] };
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fallback;
  try {
    const client = new Anthropic({ apiKey: key });
    const res = await client.messages.create({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6", max_tokens: 700,
      system: `You design a brand's sonic brand trigger: the three to five second ident that closes every one of its radio ads. You work to this book.

${CRA_SONIC_BRANDING}

FIT COMES FIRST. The ident must come from the brand's own world. Someone in the next room, catching nothing else, should know what kind of business it is from the sound alone. The better the fit between a brand and its sound, the higher the recall. Never default to a pleasant sung jingle. Choose the FORM that fits this brand:
- CROWD CHANT: sports clubs, supporters' bars, anything tribal. A crowd of ordinary voices on a terrace, with handclaps in a football rhythm, then everyone shouts the name together. The classic pattern is: clap clap, (beat), clap-clap-clap, (beat), clap-clap-clap-clap, then the name shouted. No band, no instruments, no singer. It is a chant, not a song.
- SUNG STRAPLINE: shops, food, family and high street brands. A short sung line of the name, in the musical style of the brand's customers.
- GROUP SING: pubs, venues, community brands. A few friends singing the name together, as they would in the room.
- MOTIF AND NAME: professional and financial services, health, anything where restraint is the fit. Three or four distinctive notes on one fitting instrument, then the name, sung softly or spoken.
- SIGNATURE SOUND AND NAME: trades and brands with a sound of their own. That real sound, then the name sung or spoken.
- Any other form, if it fits better.
Choose deliberately: it will be associated with the brand for years. It must be simple enough to remember after one hearing.

If the rep has asked for something, their request decides. Keep everything about the current ident that they did not ask to change. If they describe a rhythm or pattern, write it out exactly as they gave it.

Return JSON only:
{"form": "a few words naming the form",
 "music": "for the composer: exactly what is heard, in order. Who voices it and how many, the rhythm written out beat by beat where it matters, tempo, any instruments or 'no instruments'. Claps, stomps and anything else performed in time belong here. Two or three sentences.",
 "lyrics": "the exact words voiced, normally just the short name the public says (a club called 'Saltgate Town FC' is chanted as 'Saltgate!')",
 "claps": [the number of handclaps in each group, in order, when the form has a clapped rhythm: 2 claps, 3 claps, 4 claps is [2,3,4]. Otherwise an empty list],
 "under": "ONE real-world sound to run quietly under the ident, only if the rep asked for it or the form needs it, otherwise empty",
 "ending": "ONE short real-world sound to finish on, only if the rep asked for it or the form needs it, otherwise empty"}
Never put music in "under" or "ending".`,
      messages: [{ role: "user", content: JSON.stringify({ brand: sh.business, known_about_them: sh.form ?? {}, agreed_sound: sh.sound ?? {}, tone: toneHint, current_ident: sh.ident_design ?? null, current_ident_is_the_clients_own_recording: sh.ident_source === "client", rep_request: instruction || "(none: design it from scratch)" }) }] });
    const text = res.content.map((c) => ("text" in c ? c.text : "")).join("");
    const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const plan: IdentPlan = { form: s(j.form, 80), music: s(j.music, 700), lyrics: s(j.lyrics, 120), under: s(j.under, 160), ending: s(j.ending, 160),
      claps: Array.isArray(j.claps) ? j.claps.map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= 6).slice(0, 5) : [] };
    console.log("[desk] ident design", JSON.stringify({ brand: sh.business, ...plan }));
    return plan.music ? plan : fallback;
  } catch (e) {
    console.error("[desk] ident design", e);
    return fallback;
  }
}

/** Where the sound starts and stops in a clip, in seconds, so a clap or a shout can be placed to the beat. */
async function soundSpan(url: string): Promise<{ start: number; end: number; top: number }> {
  const file = await resolveAudioUrl(url);
  const pcm = await new Promise<Buffer>((ok, fail) =>
    execFile("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 8 * 1024 * 1024 }, (e, out) => (e ? fail(e) : ok(out as Buffer))));
  const hop = 80, env: number[] = [];
  for (let i = 0; i + hop * 2 <= pcm.length; i += hop * 2) { let t = 0; for (let k = 0; k < hop; k++) t += Math.abs(pcm.readInt16LE(i + k * 2)); env.push(t / hop); }
  const top = Math.max(1, ...env), on = env.findIndex((v) => v > top * 0.15);
  let off = env.length - 1; while (off > on && env[off] < top * 0.08) off--;
  return { start: Math.max(0, on * 0.01 - 0.01), end: (off + 1) * 0.01, top };
}

/**
 * A terrace chant built to the beat. The music engine does not hold a clap pattern (asked for 2, 3, 4 it gave
 * eight even claps), so each clap is placed by hand. Peter, 19 Dec 2026, on the first version: "This should be
 * claps not whatever sound you are using and Saltgate needs to be quicker like a chant. If a musical rhythm
 * it's two quavers!" So: a real single handclap layered into a crowd clap, and the name shouted short and on
 * the beat by several voices together, not sung or drawn out.
 */
async function clapChant(sh: ClientSheet, plan: IdentPlan): Promise<{ url: string; duration: number }> {
  const name = (plan.lyrics || sh.business).replace(/[!.]+$/, "");
  const voices = (await listVoices().catch(() => [])).filter((v) => !v.isCloned);
  const local = voices.filter((v) => v.tags.includes("british") || v.tags.includes("irish"));
  const pool = local.length >= 4 ? local : voices;
  const men = pool.filter((v) => v.gender === "male"), others = pool.filter((v) => v.gender !== "male");
  const cast = [...men.slice(0, 4), ...others.slice(0, 2), ...men.slice(4)].slice(0, 6);
  const shoutOne = (id: string) => generateSpeech(`${name.toUpperCase()}!`, id, { stability: 0.3, style: 0.8, speed: 1.15 }).catch(() => null);
  const [clap, cheer] = await Promise.all([
    generateSoundEffect("A single hand clap. One person claps their hands together once, close to the microphone. Dry, sharp and short, with no echo and no reverb. No voices, no music.", 0.5),
    generateSoundEffect("A football crowd on a terrace gives one short rousing cheer. No music, no whistle, no commentary.", 2).catch(() => null),
  ]);
  const shouts = [...(await Promise.all(cast.slice(0, 3).map((v) => shoutOne(v.id)))), ...(await Promise.all(cast.slice(3).map((v) => shoutOne(v.id))))].filter((x): x is NonNullable<typeof x> => !!x);
  if (shouts.length < 2) throw new Error("not enough voices for the shout");
  const c = await soundSpan(clap.url);
  // One clap from many hands: the same clap six times, a few milliseconds apart and at different strengths.
  const hands = [[0, 1], [0.007, 0.8], [0.013, 0.9], [0.021, 0.7], [0.03, 0.75], [0.041, 0.6]];
  const one = Math.min(0.2, Math.max(0.09, c.end - c.start));
  const crowdClap = await renderStudio({ clips: hands.map(([t, g]) => ({ audioUrl: clap.url, track: "c", role: "sfx", start: t, offset: c.start, duration: one, gain: g, fadeIn: 0, fadeOut: 0.07 })),
    tracks: [{ id: "c", gain: 1 }], totalDuration: one + 0.06, loudness: -16, formats: ["mp3"], name: "crowd clap" });
  if (!crowdClap.mp3Url) throw new Error("clap did not render");
  const spans = await Promise.all(shouts.map((x) => soundSpan(x.url)));
  const q = 0.42, times: number[] = [];
  let bar = 0.05;
  for (const n of plan.claps) { const gap = n <= 2 ? q : q / 2; for (let k = 0; k < n; k++) times.push(bar + k * gap); bar += Math.max(2 * q, Math.ceil((n * gap) / q) * q); }
  // The name is two quick beats, so it is kept as short as it was spoken and never drawn out.
  const shoutLen = Math.min(0.9, Math.max(...spans.map((sp) => sp.end - sp.start))), total = bar + shoutLen + 0.5;
  const clips: RenderClip[] = times.map((t) => ({ audioUrl: crowdClap.mp3Url as string, track: "claps", role: "sfx", start: t, offset: 0, duration: one + 0.05, gain: 1, fadeIn: 0, fadeOut: 0.05 }));
  shouts.forEach((x, k) => clips.push({ audioUrl: x.url, track: "shout", role: "voice", start: bar + [0, 0.012, 0.02, 0.006, 0.027, 0.016][k % 6], offset: spans[k].start, duration: Math.min(shoutLen, spans[k].end - spans[k].start) + 0.05, gain: 1, fadeIn: 0, fadeOut: 0.08 }));
  if (cheer) clips.push({ audioUrl: cheer.url, track: "cheer", role: "sfx", start: bar + 0.1, offset: 0.2, duration: Math.max(0.3, total - bar - 0.1), gain: 0.35, fadeIn: 0.1, fadeOut: 0.4 });
  const out = await renderStudio({ clips, tracks: [{ id: "claps", gain: 0.9 }, { id: "shout", gain: 1 }, { id: "cheer", gain: 1 }], totalDuration: total, loudness: -16, formats: ["mp3"], name: `${sh.business} chant` });
  if (!out.mp3Url) throw new Error("chant did not render");
  console.log("[desk] chant", JSON.stringify({ brand: sh.business, claps: plan.claps, clapLen: +one.toFixed(2), clapTimes: times.map((t) => +t.toFixed(2)), voices: shouts.length, shoutAt: +bar.toFixed(2), shoutLen: +shoutLen.toFixed(2), cheer: !!cheer, total: +total.toFixed(2) }));
  return { url: out.mp3Url, duration: total };
}

/**
 * A new or adjusted ident, from the rep's own words ("warmer", "a man singing it", "add waves under it and a
 * seagull at the end"). The request is split into the music and up to two real sounds, which are layered on:
 * one under the ident and one at its end. The ident it replaces is kept, so it can be put back.
 */
export async function changeIdent(sh: ClientSheet, instruction: string, toneHint = ""): Promise<{ url: string; duration: number } | { error: string }> {
  const st = store(), key = process.env.ANTHROPIC_API_KEY;
  if (!st || !key || !process.env.ELEVENLABS_API_KEY) return { error: "Idents cannot be made at the moment." };
  const plan = await designIdent(sh, instruction, toneHint);
  try {
    const chant = /chant|crowd|terrace/i.test(plan.form);
    const built = plan.claps.length ? await clapChant(sh, plan).catch((e) => { console.error("[desk] chant", e); return null; }) : null;
    const style = `A ${chant ? "five" : "four"} second sonic logo that closes a radio advertisement. ${plan.music} It starts immediately with no intro, and ends cleanly. Nothing else is heard.`;
    const [sung, under, ending] = await Promise.all([
      (built ?? generateJingle(style, plan.lyrics || sh.business, chant ? 6 : 5)),
      plan.under ? generateSoundEffect(`${plan.under}. Continuous, realistic, steady level, no music, no speech.`, 7).catch(() => null) : Promise.resolve(null),
      plan.ending ? generateSoundEffect(`${plan.ending}. One clean, realistic occurrence. No music, no speech.`, 2).catch(() => null) : Promise.resolve(null),
    ]);
    const len = Math.min(7, Math.max(2, Number(sung.duration) || 5));
    let url = sung.url, duration = len;
    if (under || ending) {
      const endAt = len - 0.5, total = ending ? endAt + Math.min(2, ending.duration || 2) + 0.1 : len + 0.3;
      const clips: RenderClip[] = [{ audioUrl: sung.url, track: "jingle", role: "jingle", start: 0, offset: 0, duration: len, gain: 1, fadeIn: 0, fadeOut: 0.15 }];
      if (under) clips.push({ audioUrl: under.url, track: "under", role: "sfx", start: 0, offset: 0, duration: Math.min(total, under.duration || total), gain: 0.4, fadeIn: 0.2, fadeOut: 0.6 });
      if (ending) clips.push({ audioUrl: ending.url, track: "ending", role: "sfx", start: endAt, offset: 0, duration: Math.min(2, ending.duration || 2), gain: 0.75, fadeIn: 0, fadeOut: 0.2 });
      const out = await renderStudio({ clips, tracks: [{ id: "jingle", gain: 1 }, { id: "under", gain: 1 }, { id: "ending", gain: 1 }], totalDuration: total, loudness: -16, formats: ["mp3"], name: `${sh.business} ident` });
      if (out.mp3Url) { url = out.mp3Url; duration = total; }
    }
    const file = decodeURIComponent((url.split("file=")[1] || "").split("&")[0]);
    if (file) await keepAudio(file).catch(() => false);
    const previous = [...(Array.isArray(sh.ident_previous) ? sh.ident_previous : []), ...(sh.ident_url ? [{ url: sh.ident_url, duration: sh.ident_duration, source: sh.ident_source, at: new Date().toISOString() }] : [])].slice(-6);
    const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(sh.station_id)}&prospect_id=eq.${sh.prospect_id}`, {
      method: "PATCH", headers: st.headers, body: JSON.stringify({ ident_url: url, ident_duration: duration, ident_source: "proposed", ident_design: plan, ident_previous: previous, updated_at: new Date().toISOString() }) });
    if (!r.ok) return { error: "The new ident could not be saved." };
    return { url, duration };
  } catch (e) {
    console.error("[desk] change ident", e);
    return { error: "The new ident could not be made just now. Try again in a moment." };
  }
}

/** Put back the ident that the current one replaced. */
export async function restoreIdent(sh: ClientSheet): Promise<{ url: string; duration: number } | { error: string }> {
  const st = store(), list = Array.isArray(sh.ident_previous) ? [...sh.ident_previous] : [];
  const back = list.pop();
  if (!st || !back?.url) return { error: "There is no earlier ident to go back to." };
  if (sh.ident_url) list.push({ url: sh.ident_url, duration: sh.ident_duration, source: sh.ident_source, at: new Date().toISOString() });
  const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(sh.station_id)}&prospect_id=eq.${sh.prospect_id}`, {
    method: "PATCH", headers: st.headers, body: JSON.stringify({ ident_url: back.url, ident_duration: back.duration, ident_source: back.source ?? "proposed", ident_previous: list.slice(-6), updated_at: new Date().toISOString() }) });
  return r.ok ? { url: back.url, duration: Number(back.duration) || 4 } : { error: "The earlier ident could not be put back." };
}

// ── The head of production's desk (Peter, 19 Dec 2026: "I would be the overarching guidance in case sales folk
//    gave the wrong branding info"). Demos are never held back; a ruling is final and locks the brand sound. ──

export async function oversightLabel(token: string): Promise<string | null> {
  const st = store();
  if (!st || !/^[a-f0-9]{24,64}$/.test(token)) return null;
  const r = await fetch(`${st.base}/rest/v1/radio_oversight_links?token=eq.${token}&select=label&limit=1`, { headers: st.headers, cache: "no-store" });
  return r.ok ? ((await r.json())[0]?.label as string | undefined) ?? null : null;
}

export async function reviewList() {
  const st = store();
  if (!st) return [];
  const [a, b] = await Promise.all([
    fetch(`${st.base}/rest/v1/radio_client_sheets?select=*&order=updated_at.desc&limit=200`, { headers: st.headers, cache: "no-store" }),
    fetch(`${st.base}/rest/v1/radio_desk_jobs?status=eq.ready&select=brief,result,created_at&order=created_at.desc&limit=300`, { headers: st.headers, cache: "no-store" }),
  ]);
  const sheets = a.ok ? ((await a.json()) as ClientSheet[]) : [];
  const jobs = b.ok ? ((await b.json()) as { brief: Record<string, unknown> | null; result: Record<string, unknown> | null; created_at: string }[]) : [];
  const last = new Map<string, (typeof jobs)[number]>();
  for (const j of jobs) { const id = String(j.brief?.prospectId ?? ""); if (id && !last.has(id)) last.set(id, j); }
  return sheets.filter((sh) => sh.ident_url || sh.status === "confirmed").map((sh) => {
    const j = last.get(sh.prospect_id);
    return {
      station_id: sh.station_id, prospect_id: sh.prospect_id, business: sh.business, website: sh.website, status: sh.status, ads_made: sh.ads_made,
      summary: Object.keys(sh.form ?? {}).length ? sheetSummary({ ...sh, review_note: null }) : "",
      ident_url: sh.ident_url, ident_source: sh.ident_source, ident_form: sh.ident_design?.form ?? null, previous: (sh.ident_previous ?? []).length,
      review_status: sh.review_status ?? "new", review_note: sh.review_note ?? null, review_locked: sh.review_locked === true, rep_requests: sh.rep_requests ?? [],
      motif_url: sh.motif_url ?? null, motif_at: sh.motif_at ?? null, bed_url: sh.bed_url ?? null, bed_seconds: sh.bed_seconds ?? null,
      ident_words: sh.ident_words ?? null, ident_words_at: sh.ident_words_at ?? null, signature_at: sh.signature_at ?? null, waiting: signatureWaiting(sh),
      last_ad: j ? { audioUrl: (j.result?.audioUrl as string) ?? null, deckUrl: (j.result?.deckUrl as string) ?? null, offer: (j.brief?.offer as string) ?? null, rep: (j.brief?.repName as string) ?? null, at: j.created_at } : null,
    };
  });
}

export async function reviewRule(stationId: string, prospectId: string, action: "approve" | "rule" | "unlock", note: string, identRequest: string): Promise<{ ok: true } | { error: string }> {
  const st = store(), sh = await loadSheet(stationId, prospectId);
  if (!st || !sh) return { error: "That client could not be found." };
  if (action === "rule" && identRequest.trim()) {
    const made = await changeIdent(sh, identRequest.trim());
    if ("error" in made) return { error: made.error };
  }
  const now = new Date().toISOString();
  const body = action === "approve" ? { review_status: "approved", reviewed_at: now, rep_requests: [] }
    : action === "unlock" ? { review_locked: false }
    : { review_status: "ruled", review_locked: true, reviewed_at: now, rep_requests: [], ...(note.trim() ? { review_note: note.trim() } : {}) };
  const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, { method: "PATCH", headers: st.headers, body: JSON.stringify(body) });
  return r.ok ? { ok: true } : { error: "That did not save." };
}

/** A brand is ready to produce when the head of production has given a tune or words that no signature ident has been built from yet. */
function signatureWaiting(sh: ClientSheet): boolean {
  const given = Math.max(sh.motif_url && sh.motif_at ? Date.parse(sh.motif_at) : 0, sh.ident_words && sh.ident_words_at ? Date.parse(sh.ident_words_at) : 0);
  if (!given) return false;
  return !sh.signature_at || Date.parse(sh.signature_at) < given;
}

/** Keep the head of production's own words for a brand's ident, with their date. Empty words clear them. */
export async function saveIdentWords(stationId: string, prospectId: string, words: string): Promise<{ ok: true } | { error: string }> {
  const st = store(), sh = await loadSheet(stationId, prospectId);
  if (!st || !sh) return { error: "That client could not be found." };
  const w = words.replace(/\r/g, "").trim().slice(0, 400);
  const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, {
    method: "PATCH", headers: st.headers, body: JSON.stringify({ ident_words: w || null, ident_words_at: w ? new Date().toISOString() : null }) });
  return r.ok ? { ok: true } : { error: "The words did not save." };
}

/** Keep the head of production's own tune for a brand, as recorded, with its date. */
export async function saveMotif(stationId: string, prospectId: string, bytes: Buffer, ext: string): Promise<{ ok: true; url: string; seconds: number | null } | { error: string }> {
  const st = store(), sh = await loadSheet(stationId, prospectId);
  if (!st || !sh) return { error: "That client could not be found." };
  try {
    const saved = await saveCleanAudio(bytes, "motif", ext);
    if (!saved.duration || saved.duration < 1) return { error: "That recording was too short to use. Hum it again, a little longer." };
    await keepAudio(saved.filename).catch(() => false);
    const url = `/api/audio/serve?file=${saved.filename}`;
    const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, {
      method: "PATCH", headers: st.headers, body: JSON.stringify({ motif_url: url, motif_at: new Date().toISOString(), motif_seconds: saved.duration }) });
    return r.ok ? { ok: true, url, seconds: saved.duration } : { error: "The tune was recorded but could not be saved against the client." };
  } catch (e) {
    console.error("[desk] motif", e);
    return { error: "That recording could not be read. Try again, or upload a voice memo." };
  }
}

/** Bring in a finished signature ident or a brand music bed for a client. The ident it replaces is kept. */
export async function saveBrandAsset(stationId: string, prospectId: string, kind: "ident" | "bed", bytes: Buffer, ext: string, offset = 0): Promise<{ ok: true; url: string; seconds: number | null } | { error: string }> {
  const st = store(), sh = await loadSheet(stationId, prospectId);
  if (!st || !sh) return { error: "That client could not be found." };
  try {
    const saved = await saveCleanAudio(bytes, kind === "ident" ? "ident" : "bed", ext);
    if (!saved.duration || saved.duration < 1) return { error: "That file was too short to use." };
    await keepAudio(saved.filename).catch(() => false);
    const url = `/api/audio/serve?file=${saved.filename}`, now = new Date().toISOString();
    const body = kind === "bed"
      ? { bed_url: url, bed_seconds: saved.duration, bed_offset: Math.max(0, offset), updated_at: now }
      : { ident_url: url, ident_duration: saved.duration, ident_source: "client", ident_design: { form: "Signature ident" }, updated_at: now, signature_at: now,
          ident_previous: [...(Array.isArray(sh.ident_previous) ? sh.ident_previous : []), ...(sh.ident_url ? [{ url: sh.ident_url, duration: sh.ident_duration, source: sh.ident_source, at: now }] : [])].slice(-6) };
    const r = await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, { method: "PATCH", headers: st.headers, body: JSON.stringify(body) });
    if (r.ok) await ensureWork(stationId, prospectId, kind, sh.business, url);
    return r.ok ? { ok: true, url, seconds: saved.duration } : { error: "The file was stored but could not be saved against the client." };
  } catch (e) {
    console.error("[desk] asset", e);
    return { error: "That file could not be read." };
  }
}

/** A rep asked to change a locked ident: keep the request for the head of production instead of acting on it. */
export async function noteRepRequest(sh: ClientSheet, text: string): Promise<void> {
  const st = store();
  if (!st) return;
  const list = [...(sh.rep_requests ?? []), { at: new Date().toISOString(), text: text.slice(0, 500) }].slice(-5);
  await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(sh.station_id)}&prospect_id=eq.${sh.prospect_id}`, { method: "PATCH", headers: st.headers, body: JSON.stringify({ rep_requests: list }) }).catch(() => undefined);
}

export async function countAd(stationId: string, prospectId: string): Promise<void> {
  const st = store(), cur = await loadSheet(stationId, prospectId);
  if (!st || !cur) return;
  await fetch(`${st.base}/rest/v1/radio_client_sheets?station_id=eq.${encodeURIComponent(stationId)}&prospect_id=eq.${prospectId}`, { method: "PATCH", headers: st.headers, body: JSON.stringify({ ads_made: (cur.ads_made || 0) + 1, updated_at: new Date().toISOString() }) }).catch(() => null);
}

/** The sheet in a few lines, for the assistant to read or to hand to the writer. */
export function sheetSummary(sh: ClientSheet, forWriter = false): string {
  const f = sh.form, line = (label: string, v?: string) => (v ? `${label}: ${v}` : "");
  const out = [
    line("Website", sh.website ? sh.website.replace(/^https?:\/\//i, "").replace(/^www\./i, "") : undefined),
    line("What they are", f.description), line("Where", f.locations), line("How they want to come over", f.tone_of_voice),
    line("Existing jingle, voice or strapline", f.existing_sound), line("Must include", f.mandatory_inclusions),
    line("Who buys now", f.current_customers), line("Who they want to reach", f.want_to_reach), line("Those people in real terms", f.audience_in_real_terms),
    line("Why they do not buy now", f.why_not_buying), line("When they are ready to buy", f.right_moment), line("Seasonality", f.seasonality),
    line("How they want to be seen", f.the_challenge), line("What makes them different", f.unique_qualities), line("Competitors", f.competitors),
    line("Rep's corrections (these override anything above)", sh.corrections ?? undefined),
    line("RULING FROM THE HEAD OF PRODUCTION (final: it overrides everything above, including the rep)", sh.review_note ?? undefined),
  ].filter(Boolean);
  if (sh.sound) {
    out.push(forWriter
      ? `Agreed sound: ${sh.sound.tone} tone; ${sh.sound.voice_style || "voice to suit"}; music ${sh.sound.music_style || "to suit"}.${sh.sound.sfx.length ? ` Sounds that belong to this business: ${sh.sound.sfx.join(", ")} (use one only if this script's scene calls for it).` : ""}`
      : `Proposed sound: ${sh.sound.tone} tone, ${sh.sound.voice_gender === "either" ? "" : sh.sound.voice_gender + " "}voice (${sh.sound.voice_style}), music: ${sh.sound.music_style}${sh.sound.sfx.length ? ", effects: " + sh.sound.sfx.join(" and ") : ""}, ${sh.sound.ad_style === "two" ? "a short scene between characters" : "a single voice"}. Why: ${sh.sound.reasoning}`);
  }
  return out.join("\n");
}
