// The social side of a radio campaign: posts that carry the same idea and the same line as the ad,
// for the advertiser's own pages and for the station's pages, plus the ad itself as a short video clip.

import Anthropic from "@anthropic-ai/sdk";
import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { writeFile } from "fs/promises";
import { join } from "path";
import { promisify } from "util";
import { AUDIO_DIR, ensureAudioDir, probeDuration, resolveAudioUrl } from "@/lib/audio-engine/ffmpeg";
import { keepAudio } from "@/lib/audio-engine/store";
import { renderSocialCard } from "@/lib/radio/social-card";

const run = promisify(execFile);

export interface SocialPost {
  where: "client" | "station";
  title: string;
  caption: string;
  hashtags: string[];
  useClip: boolean;
  approved: boolean;
}

export interface SocialPackDraft {
  line: string;
  posts: SocialPost[];
}

export interface SocialBrief {
  business: string;
  sector: string;
  offer: string;
  location: string;
  script: string;
  stationName: string;
  area: string;
}

const SYSTEM = `You write the social media posts that run alongside a local radio advertisement, so the advertiser says one thing, the same way, everywhere. You are given the radio script and the facts the advertiser supplied.

RULES
- The posts carry the SAME idea and the SAME offer as the radio ad. Lift the campaign line from the script: the single phrase a listener would remember. Keep its wording.
- Use only facts that are in the script or the brief. Never invent a price, saving, date, opening time, phone number, address, award or claim. If a detail is missing, leave it out.
- Write for people scrolling: the first line must earn the stop. Short paragraphs. One thing to do at the end.
- Plain, warm British English. No exclamation-mark shouting, no emoji, no jargon.
- Punctuate with full stops and commas. A dash may appear once across all four posts at most.
- At most three hashtags per post, and only ones a local person would actually use.
- Never name any software, tool or supplier.

WRITE FOUR POSTS
1. where "client", title "Launch post": goes on the advertiser's own pages with the video clip of the radio ad. Tells followers they are on the radio and gives the offer.
2. where "client", title "Offer reminder": the offer on its own, for later in the week.
3. where "client", title "Behind the ad": a friendly, human post about the business that leads back to the same line.
4. where "station", title "On the station's pages": written in the STATION's voice, introducing the advertiser to the station's followers with the video clip. It is a paid partnership and must read honestly as the station recommending a listen, not as news.

Return ONLY valid JSON:
{"line":"the campaign line, 60 characters at most","posts":[{"where":"client|station","title":"...","caption":"...","hashtags":["#..."],"useClip":true|false}]}`;

/** Write the posts. Returns null when the writer cannot be reached or returns nothing usable. */
export async function writeSocialPack(b: SocialBrief): Promise<SocialPackDraft | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const client = new Anthropic({ apiKey: key });
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 1600,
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
      }));
    const line = String(json.line || "").trim().slice(0, 110);
    if (posts.length === 0 || !line) return null;
    return { line, posts };
  } catch (e) {
    console.error("[social-pack] write", e);
    return null;
  }
}

/** Draw the card for the posts and keep it. Returns the stored file name. */
export async function makeCard(input: { business: string; line: string; station: string }): Promise<string | null> {
  try {
    await ensureAudioDir();
    const name = `social-card-${randomUUID().slice(0, 8)}.png`;
    await writeFile(join(AUDIO_DIR, name), await renderSocialCard(input));
    await keepAudio(name);
    return name;
  } catch (e) {
    console.error("[social-pack] card", e);
    return null;
  }
}

/** The radio ad as a square video: the card, with the sound wave moving along the bottom. */
export async function makeClip(input: { business: string; line: string; station: string; audioUrl: string }): Promise<string | null> {
  try {
    await ensureAudioDir();
    const id = randomUUID().slice(0, 8);
    const still = join(AUDIO_DIR, `pre-social-${id}.png`);
    await writeFile(still, await renderSocialCard({ ...input, forClip: true }));
    const audio = await resolveAudioUrl(input.audioUrl);
    const seconds = (await probeDuration(audio)) || 30;
    const name = `social-clip-${id}.mp4`;
    await run(
      "ffmpeg",
      [
        "-v", "error", "-y",
        "-loop", "1", "-framerate", "25", "-i", still,
        "-i", audio,
        "-filter_complex",
        "[1:a]aformat=channel_layouts=mono,showwaves=s=920x180:mode=cline:rate=25:colors=0x00E08A:scale=sqrt:draw=full[w];[0:v][w]overlay=80:830:shortest=1,format=yuv420p[v]",
        "-map", "[v]", "-map", "1:a",
        "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "23",
        "-c:a", "aac", "-b:a", "160k",
        "-t", seconds.toFixed(2),
        "-movflags", "+faststart",
        join(AUDIO_DIR, name),
      ],
      { timeout: 110000, maxBuffer: 4 * 1024 * 1024 }
    );
    await keepAudio(name);
    return name;
  } catch (e) {
    console.error("[social-pack] clip", e);
    return null;
  }
}
