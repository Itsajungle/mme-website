// The Desk: turn a rep's brief into a finished pack (demo ad, social pack, pitch deck).
// Runs on the server after the brief is accepted. Nothing here publishes anything.

import { randomUUID } from "crypto";
import { runGenerate } from "@/lib/desk/run-generate";
import { loadStationProfile } from "@/lib/radio/station-profile";
import { brandIdent, countAd, holdingSheet, loadSheet, sheetSummary } from "@/lib/desk/client-sheet";
import { cleanBrand, makePostPicture, makeVideo, writeSocialPack, type Brand, type SocialPost } from "@/lib/radio/social-pack";

export interface DeskBrief {
  business: string;
  sector: string;
  offer: string;
  audience: string;
  sound: string;
  tone: "friendly" | "urgent" | "professional" | "humorous" | "emotional";
  location: string;
  style: "one" | "two";
  repName: string;
  changeNote?: string;
  briefType?: string;
  prospectId?: string;
}

export interface DeskResult {
  business: string;
  line: string;
  audioUrl: string;
  script: string;
  posts: { where: string; title: string; caption: string; imageUrl: string }[];
  videoUrl: string;
  deckUrl: string;
  identUrl?: string;
  identProposed?: boolean;
  bedUrl?: string | null;
}

export function deskStore() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

const serve = (f?: string | null) => (f ? `/api/audio/serve?file=${f}` : "");

async function patchJob(id: string, fields: Record<string, unknown>, onlyIfStatus?: string): Promise<Record<string, unknown> | null> {
  const s = deskStore();
  if (!s) return null;
  const filter = onlyIfStatus ? `&status=eq.${onlyIfStatus}` : "";
  const res = await fetch(`${s.base}/rest/v1/radio_desk_jobs?id=eq.${id}${filter}`, {
    method: "PATCH",
    headers: { ...s.headers, Prefer: "return=representation" },
    body: JSON.stringify({ ...fields, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows[0] || null;
}

/** Make the pack for one job. Safe to call twice: only the first call takes the job. */
export async function runDeskJob(jobId: string): Promise<void> {
  const s = deskStore();
  if (!s) return;
  const job = await patchJob(jobId, { status: "making", started_at: new Date().toISOString() }, "queued");
  if (!job) return; // someone else has it, or it is already done

  const fail = async (message: string) => {
    console.error("[desk] job failed", jobId, message);
    await patchJob(jobId, { status: "failed", error: message.slice(0, 300) });
  };

  try {
    const brief = job.brief as DeskBrief;
    const station = String(job.station_id);
    const lr = await fetch(`${s.base}/rest/v1/radio_desk_links?token=eq.${job.token}&limit=1`, { headers: s.headers, cache: "no-store" });
    const link = lr.ok ? (await lr.json())[0] : null;
    const stationName = String(link?.station_name || "");

    // 1. The prospect record, so the pack also appears in the station's pipeline.
    const prospectId = brief.prospectId || `d-${randomUUID().slice(0, 8)}`;
    if (!brief.prospectId) {
      await fetch(`${s.base}/rest/v1/radio_prospects?on_conflict=station_id,id`, {
        method: "POST",
        headers: { ...s.headers, Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          station_id: station, id: prospectId, name: brief.business.slice(0, 120), sector: brief.sector.slice(0, 60) || null,
          pipeline_stage: "first-contact", temperature: "warm", location: brief.location.slice(0, 160) || null,
          offer: brief.offer.slice(0, 600) || null,
          notes: [brief.audience && `Who it is for: ${brief.audience}`, brief.sound && `How they sound: ${brief.sound}`, brief.repName && `Brief taken by the Desk for ${brief.repName}`].filter(Boolean).join("\n").slice(0, 4000) || null,
          updated_at: new Date().toISOString(),
        }),
      });
      await patchJob(jobId, { prospect_id: prospectId });
    }

    // 2. The demo ad. A confirmed client sheet shapes it; an unconfirmed one is not used.
    const found = await loadSheet(station, prospectId);
    const sheet = found?.status === "confirmed" ? found : null;
    // 19 Dec 2026 (Peter): every ad closes on a brand ident, including a "just make it" ad with no research.
    const identHolder = found ?? (await holdingSheet(station, prospectId, brief.business));
    const ident = identHolder ? await brandIdent(identHolder, brief.tone) : null;
    const KIND: Record<string, string> = {
      carry_on: "This continues their current advertising: keep the same style, voice and feel as before.",
      one_off: "This is a one-off offer or event: lead with it, and keep their established sound.",
      new_campaign: "This starts a new kind of campaign for them: a fresh idea, still recognisably their sound.",
    };
    const keyMessage = [
      brief.offer,
      KIND[brief.briefType || ""] && sheet ? KIND[brief.briefType || ""] : "",
      sheet ? `WHAT THE STATION KNOWS ABOUT THIS CLIENT (agreed with the rep; use it for tone, audience and angle, and state nothing as a claim that is not here or in the offer):\n${sheetSummary(sheet, true)}` : "",
      !sheet && found?.review_note ? `RULING FROM THE HEAD OF PRODUCTION ON THIS BRAND (final: follow it over anything else in this brief): ${found.review_note}` : "",
      brief.location && `Where: ${brief.location}.`,
      brief.audience && `Aimed at: ${brief.audience}.`,
      brief.sound && `How they like to sound: ${brief.sound}.`,
      brief.changeNote && `Change asked for on the last version: ${brief.changeNote}.`,
      ident ? "The ad closes on the brand's own short sung ident, which sings the brand name. So the spoken copy must be about four seconds shorter than usual, and must not finish by saying the brand name: lead into the ident instead." : "",
      "Never say a web address, phone number, price, date or place that is not written in this brief. If the brief gives no web address, do not say one.",
    ].filter(Boolean).join(" ").slice(0, sheet ? 3200 : 1100);
    const gen = await runGenerate({
      advertiserName: brief.business, businessType: brief.sector || "Local business", keyMessage, duration: 30,
      tone: brief.tone, mode: "automated", stationId: station, voices: brief.style === "one" ? "one" : "two",
      ...(sheet?.sound ? { musicStyle: sheet.sound.music_style, sfx: sheet.sound.sfx, voiceGender: sheet.sound.voice_gender } : {}),
      ...(ident ? { brandIdent: { url: ident.url, duration: ident.duration } } : {}),
      ...(identHolder?.bed_url ? { brandBed: { url: identHolder.bed_url, offset: Number(identHolder.bed_offset) || 0 } } : {}),
    } as Parameters<typeof runGenerate>[0]);
    const ad = await gen.json().catch(() => ({}));
    if (!gen.ok || !ad?.audioUrl) return fail(String(ad?.error || "The demo ad could not be made"));

    const ar = await fetch(`${s.base}/rest/v1/radio_spec_ads`, {
      method: "POST",
      headers: { ...s.headers, Prefer: "return=representation" },
      body: JSON.stringify({
        station_id: station, prospect_id: prospectId, advertiser_name: brief.business.slice(0, 120), key_message: brief.offer.slice(0, 600) || null,
        script: String(ad.script || "").slice(0, 6000), audio_url: ad.audioUrl, duration: 30, tone: brief.tone,
        score: Number.isFinite(Number(ad.comptrodScore)) ? Math.round(Number(ad.comptrodScore)) : null,
      }),
    });
    const adRow = ar.ok ? (await ar.json())[0] : null;
    if (!adRow) return fail("The demo ad could not be filed");

    // 3. The social pack: posts, pictures, then the video.
    const pr = await fetch(`${s.base}/rest/v1/radio_prospects?station_id=eq.${station}&id=eq.${prospectId}&limit=1`, { headers: s.headers, cache: "no-store" });
    const prospect = pr.ok ? (await pr.json())[0] : null;
    const profile = await loadStationProfile(station).catch(() => null);
    const given = cleanBrand(prospect?.brand);
    const draft = await writeSocialPack({
      business: brief.business, sector: brief.sector, offer: brief.offer, location: brief.location,
      script: String(ad.script || ""), stationName, area: profile?.coverage || "", brand: given,
    });
    let posts: SocialPost[] = [];
    let line = "";
    let video: string | null = null;
    if (draft) {
      line = draft.line;
      const brand: Brand = given || draft.suggestedBrand || { primary: "", accent: "", look: "", tone: "" };
      if (!given && draft.suggestedBrand) {
        await fetch(`${s.base}/rest/v1/radio_prospects?station_id=eq.${station}&id=eq.${prospectId}`, { method: "PATCH", headers: s.headers, body: JSON.stringify({ brand: draft.suggestedBrand }) }).catch(() => null);
      }
      const pictures = await Promise.all(draft.posts.map((p) => makePostPicture({ scene: p.picture || "", search: p.search || "", sector: brief.sector, line, business: brief.business, station: stationName, brand })));
      posts = draft.posts.map((p, i) => ({ ...p, image_file: pictures[i].file, image_source: pictures[i].source }));
      const files = posts.map((p) => p.image_file || "").filter(Boolean);
      video = files.length ? await makeVideo(files, String(ad.audioUrl)) : null;
      await fetch(`${s.base}/rest/v1/radio_social_packs`, {
        method: "POST",
        headers: s.headers,
        body: JSON.stringify({ station_id: station, prospect_id: prospectId, spec_ad_id: adRow.id, line, posts, card_file: files[0] || null, clip_file: video }),
      });
    }

    // 4. The pitch deck.
    const token = randomUUID().replace(/-/g, "");
    await fetch(`${s.base}/rest/v1/radio_pitches`, {
      method: "POST",
      headers: s.headers,
      body: JSON.stringify({
        token, station_id: station, station_name: stationName || null, prospect_id: prospectId, prospect_name: brief.business.slice(0, 120),
        spec_ad_id: adRow.id, rep_name: brief.repName.slice(0, 120) || null, package: { headline: "", lines: [], total: "", note: "" },
        updated_at: new Date().toISOString(),
      }),
    });

    const result: DeskResult = {
      business: brief.business,
      line,
      audioUrl: String(ad.audioUrl),
      script: String(ad.script || ""),
      posts: posts.map((p) => ({ where: p.where, title: p.title, caption: p.caption, imageUrl: serve(p.image_file) })),
      videoUrl: serve(video),
      deckUrl: `/pitch/${token}`,
      ...(ident ? { identUrl: ident.url, identProposed: ident.proposed } : {}),
      bedUrl: identHolder?.bed_url ?? null,
    };
    await patchJob(jobId, { status: "ready", ready_at: new Date().toISOString(), result, prospect_id: prospectId });
    if (sheet) await countAd(station, prospectId);
  } catch (e) {
    await fail(e instanceof Error ? e.message : "Something went wrong making the pack");
  }
}
