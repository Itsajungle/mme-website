// The social side of a radio campaign: posts that carry the same idea and the same line as the ad,
// each with its own picture in the advertiser's colours and look, plus a short video cut from those
// pictures with the radio ad as its soundtrack. Pictures come from the core engine's picture maker,
// which makes a picture and nothing else: nothing is queued and nothing can be published from here.

import Anthropic from "@anthropic-ai/sdk";
import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { writeFile } from "fs/promises";
import { join } from "path";
import { promisify } from "util";
import { AUDIO_DIR, ensureAudioDir, probeDuration, resolveAudioUrl } from "@/lib/audio-engine/ffmpeg";
import { keepAudio, restoreAudio } from "@/lib/audio-engine/store";
import { renderPostPicture, renderSocialCard } from "@/lib/radio/social-card";

const run = promisify(execFile);

export interface Brand {
  primary: string;
  accent: string;
  look: string;
  tone: string;
  suggested?: boolean;
}

export interface SocialPost {
  where: "client" | "station";
  title: string;
  caption: string;
  hashtags: string[];
  useClip: boolean;
  approved: boolean;
  picture?: string; // what the picture shows
  search?: string; // words to find a stand-in in the picture libraries
  image_file?: string | null;
  image_source?: "made" | "library" | "card";
}

export interface SocialPackDraft {
  line: string;
  posts: SocialPost[];
  suggestedBrand: Brand | null;
}

export interface SocialBrief {
  business: string;
  sector: string;
  offer: string;
  location: string;
  script: string;
  stationName: string;
  area: string;
  brand: Brand | null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function cleanBrand(input: unknown): Brand | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const hex = (v: unknown) => {
    const t = s(v, 9).replace(/^#?/, "#");
    return HEX.test(t) ? t : "";
  };
  const brand: Brand = {
    primary: hex(o.primary),
    accent: hex(o.accent),
    look: s(o.look, 400),
    tone: s(o.tone, 400),
    suggested: o.suggested === true,
  };
  return brand.primary || brand.accent || brand.look || brand.tone ? brand : null;
}

const SYSTEM = `You plan the social media posts that run alongside a local radio advertisement, so the advertiser says one thing, the same way, everywhere. You are given the radio script, the facts the advertiser supplied, and their brand guidelines if they have given any.

RULES FOR THE WORDS
- The posts carry the SAME idea and the SAME offer as the radio ad. Lift the campaign line from the script: the single phrase a listener would remember. Keep its wording.
- Use only facts that are in the script or the brief. Never invent a price, saving, date, opening time, phone number, address, award or claim. If a detail is missing, leave it out.
- Write for people scrolling: the first line must earn the stop. Short paragraphs. One thing to do at the end.
- Follow the brand's tone of voice if one is given. Otherwise plain, warm British English.
- No exclamation-mark shouting, no emoji, no jargon. Punctuate with full stops and commas. A dash may appear once across all the posts at most.
- At most three hashtags per post, and only ones a local person would actually use.
- Never name any software, tool or supplier.

RULES FOR THE PICTURES
- Every post has its own picture. Describe each as one photograph: who or what is in it, where, the light, the mood. 25 to 45 words.
- The four pictures must be clearly different from each other and each must fit its own post.
- Pictures show the world of the business and the moment in the ad: real places, objects, hands, people seen naturally. British setting.
- No text, lettering, signs, logos or screens in any picture. Never describe a recognisable real person or a real brand.
- Follow the brand's picture style if one is given.
- For each picture also give "search": two to four plain words someone would type into a photo library to find a picture like it, naming the actual thing (for example "fish and chips", "dentist smiling patient"), never an abstract idea.

WRITE FOUR POSTS
1. where "client", title "Launch post": goes on the advertiser's own pages with the video. Tells followers they are on the radio and gives the offer.
2. where "client", title "Offer reminder": the offer on its own, for later in the week.
3. where "client", title "Behind the ad": a friendly, human post about the business that leads back to the same line.
4. where "station", title "On the station's pages": written in the STATION's voice, introducing the advertiser to the station's followers with the video. It is a paid partnership and must read honestly as the station recommending a listen, not as news.

IF NO BRAND GUIDELINES WERE GIVEN, also suggest some that suit this kind of business: "suggestedBrand" with "primary" and "accent" as six-digit hex colours (a strong main colour and a contrasting second colour, never pure black or white), "look" (one sentence on the style of their photographs) and "tone" (one sentence on how they talk). If guidelines were given, set "suggestedBrand" to null.

Return ONLY valid JSON:
{"line":"the campaign line, 60 characters at most","suggestedBrand":{"primary":"#RRGGBB","accent":"#RRGGBB","look":"...","tone":"..."},"posts":[{"where":"client|station","title":"...","caption":"...","hashtags":["#..."],"useClip":true|false,"picture":"...","search":"..."}]}
("suggestedBrand" is null when brand guidelines were given.)`;

/** Plan the posts. Returns null when the writer cannot be reached or returns nothing usable. */
export async function writeSocialPack(b: SocialBrief): Promise<SocialPackDraft | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const client = new Anthropic({ apiKey: key });
    const brandLines = b.brand
      ? [
          "Brand guidelines:",
          (b.brand.primary || b.brand.accent) && `- Colours: ${[b.brand.primary, b.brand.accent].filter(Boolean).join(" and ")}`,
          b.brand.look && `- Picture style: ${b.brand.look}`,
          b.brand.tone && `- Tone of voice: ${b.brand.tone}`,
        ]
      : ["Brand guidelines: none given."];
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 2200,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            `Advertiser: ${b.business}`,
            b.sector && `Type of business: ${b.sector}`,
            b.location && `Where they trade: ${b.location}`,
            b.offer && `What they are advertising: ${b.offer}`,
            `Radio station: ${b.stationName || "the local station"}`,
            b.area && `Area the station serves: ${b.area}`,
            ...brandLines,
            "\nThe radio script:",
            b.script.slice(0, 5000),
          ].filter(Boolean).join("\n"),
        },
      ],
    });
    const text = msg.content.map((c) => ("text" in c ? c.text : "")).join("");
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const raw: Array<Record<string, unknown>> = Array.isArray(json.posts) ? json.posts : [];
    const posts: SocialPost[] = raw
      .filter((p) => p && typeof p.caption === "string" && p.caption.trim())
      .slice(0, 6)
      .map((p) => ({
        where: p.where === "station" ? "station" : "client",
        title: String(p.title || "Post").slice(0, 60),
        caption: String(p.caption).trim().slice(0, 1200),
        hashtags: (Array.isArray(p.hashtags) ? p.hashtags : [])
          .map((h) => String(h).trim().replace(/\s+/g, ""))
          .filter((h) => /^#[\p{L}\p{N}_]{2,40}$/u.test(h))
          .slice(0, 3),
        useClip: p.useClip === true,
        approved: false,
        picture: String(p.picture || "").trim().slice(0, 500),
        search: String(p.search || "").trim().slice(0, 60),
      }));
    const line = String(json.line || "").trim().slice(0, 110);
    if (posts.length === 0 || !line) return null;
    const suggested = b.brand ? null : cleanBrand(json.suggestedBrand);
    return { line, posts, suggestedBrand: suggested ? { ...suggested, suggested: true } : null };
  } catch (e) {
    console.error("[social-pack] write", e);
    return null;
  }
}

function engine(): { base: string; headers: Record<string, string> } | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

async function asDataAddress(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!type.startsWith("image/")) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000 || bytes.length > 12 * 1024 * 1024) return null;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/** A photograph from the core engine's picture maker. It makes a picture and nothing else. */
async function madePicture(scene: string, look: string): Promise<string | null> {
  const e = engine();
  if (!e || !scene) return null;
  try {
    const res = await fetch(`${e.base}/functions/v1/ai-image-generate`, {
      method: "POST",
      headers: e.headers,
      body: JSON.stringify({
        prompt: `${scene} ${look ? `Style: ${look}. ` : ""}Photograph, natural light, true to life. No text, lettering, signs, logos or watermarks anywhere in the picture.`,
        aspect_ratio: "1:1",
      }),
      signal: AbortSignal.timeout(60000),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d?.image_url) {
      console.error("[social-pack] picture maker", res.status, String(d?.error || "").slice(0, 200));
      return null;
    }
    return asDataAddress(String(d.image_url));
  } catch (err) {
    console.error("[social-pack] picture maker", err);
    return null;
  }
}

/** A photograph from the free picture libraries, when one cannot be made. */
async function libraryPicture(query: string): Promise<string | null> {
  const e = engine();
  if (!e || !query) return null;
  try {
    const res = await fetch(`${e.base}/functions/v1/image-search`, {
      method: "POST",
      headers: e.headers,
      body: JSON.stringify({ query: query.slice(0, 80), per_page: 3, orientation: "landscape" }),
      signal: AbortSignal.timeout(20000),
    });
    const d = await res.json().catch(() => ({}));
    const first = Array.isArray(d?.images) ? d.images.find((i: { url_large?: string }) => i?.url_large) : null;
    return first ? asDataAddress(String(first.url_large)) : null;
  } catch {
    return null;
  }
}

/** Make the picture for one post and keep it. */
export async function makePostPicture(input: {
  scene: string;
  search: string;
  sector: string;
  line: string;
  business: string;
  station: string;
  brand: Brand;
}): Promise<{ file: string | null; source: "made" | "library" | "card" }> {
  try {
    await ensureAudioDir();
    const name = `social-post-${randomUUID().slice(0, 8)}.png`;
    let source: "made" | "library" | "card" = "made";
    let photo = await madePicture(input.scene, input.brand.look);
    if (!photo) {
      source = "library";
      photo = (await libraryPicture(input.search)) || (await libraryPicture(input.sector || input.business));
    }
    const primary = HEX.test(input.brand.primary) ? input.brand.primary : "#0B1220";
    const accent = HEX.test(input.brand.accent) ? input.brand.accent : "#00E08A";
    let bytes: Buffer;
    if (photo) {
      bytes = await renderPostPicture({ image: photo, line: input.line, business: input.business, station: input.station, primary, accent });
    } else {
      source = "card";
      bytes = await renderSocialCard({ business: input.business, line: input.line, station: input.station });
    }
    await writeFile(join(AUDIO_DIR, name), bytes);
    await keepAudio(name);
    return { file: name, source };
  } catch (e) {
    console.error("[social-pack] post picture", e);
    return { file: null, source: "card" };
  }
}

/** The video: the posts' pictures, slowly moving and fading one into the next, with the radio ad as the soundtrack. */
export async function makeVideo(files: string[], audioUrl: string): Promise<string | null> {
  const use = files.filter(Boolean).slice(0, 6);
  if (use.length === 0) return null;
  try {
    await ensureAudioDir();
    for (const f of use) if (!(await restoreAudio(f))) return null;
    const audio = await resolveAudioUrl(audioUrl);
    const total = (await probeDuration(audio)) || 30;
    const fade = use.length > 1 ? 0.6 : 0;
    const seg = (total + (use.length - 1) * fade) / use.length;
    const frames = Math.max(25, Math.round(seg * 25) + 2);
    const args: string[] = ["-v", "error", "-y"];
    for (const f of use) args.push("-i", join(AUDIO_DIR, f));
    args.push("-i", audio);
    const parts = use.map(
      (_, i) =>
        `[${i}:v]scale=1296:1296,zoompan=z='min(zoom+0.0005,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1080:fps=25,setsar=1[a${i}]`
    );
    let last = "a0";
    for (let i = 1; i < use.length; i++) {
      const out = `x${i}`;
      parts.push(`[${last}][a${i}]xfade=transition=fade:duration=${fade}:offset=${(i * (seg - fade)).toFixed(3)}[${out}]`);
      last = out;
    }
    parts.push(`[${last}]format=yuv420p[v]`);
    const name = `social-video-${randomUUID().slice(0, 8)}.mp4`;
    args.push(
      "-filter_complex", parts.join(";"),
      "-map", "[v]", "-map", `${use.length}:a`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
      "-c:a", "aac", "-b:a", "160k",
      "-t", total.toFixed(2),
      "-movflags", "+faststart",
      join(AUDIO_DIR, name)
    );
    await run("ffmpeg", args, { timeout: 150000, maxBuffer: 4 * 1024 * 1024 });
    await keepAudio(name);
    return name;
  } catch (e) {
    console.error("[social-pack] video", e);
    return null;
  }
}
