// Everything a pitch deck shows, gathered for one token. Open to anyone holding the link,
// so it returns only what belongs on the deck: no contact details and nothing about other prospects.

import { loadStationProfile } from "@/lib/radio/station-profile";

export const runtime = "nodejs";

const TOKEN = /^[a-f0-9]{32}$/;

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return Response.json({ error: "This pitch link is not valid" }, { status: 404 });

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return Response.json({ error: "Pitches are not available on this server" }, { status: 503 });
  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  try {
    const pr = await fetch(`${base}/rest/v1/radio_pitches?token=eq.${token}&limit=1`, { headers, cache: "no-store" });
    const pitches = pr.ok ? await pr.json() : [];
    const pitch = Array.isArray(pitches) ? pitches[0] : null;
    if (!pitch) return Response.json({ error: "This pitch link is not valid" }, { status: 404 });

    // The chosen demo ad, or the newest one for this prospect.
    const adQuery = pitch.spec_ad_id
      ? `id=eq.${pitch.spec_ad_id}`
      : `station_id=eq.${pitch.station_id}&prospect_id=eq.${pitch.prospect_id}&order=created_at.desc`;
    const ar = await fetch(`${base}/rest/v1/radio_spec_ads?${adQuery}&limit=1`, { headers, cache: "no-store" });
    const ads = ar.ok ? await ar.json() : [];
    const ad = Array.isArray(ads) ? ads[0] : null;

    const profile = await loadStationProfile(pitch.station_id);

    // The social pack that goes with the ad, if one has been made.
    const sr = await fetch(`${base}/rest/v1/radio_social_packs?station_id=eq.${pitch.station_id}&prospect_id=eq.${pitch.prospect_id}&order=created_at.desc&limit=10`, { headers, cache: "no-store" });
    const packs: Array<{ spec_ad_id: string | null; line: string | null; card_file: string | null; clip_file: string | null; posts: Array<{ where: string; caption: string; image_file?: string | null }> | null }> = sr.ok ? await sr.json() : [];
    const pack = Array.isArray(packs) ? packs.find((x) => ad && x.spec_ad_id === ad.id) || packs[0] || null : null;
    const serve = (f: string | null) => (f ? `/api/audio/serve?file=${f}` : "");
    const pick = (where: string) => (pack && Array.isArray(pack.posts) ? pack.posts.find((x) => x.where === where) : undefined);

    return Response.json({
      stationName: pitch.station_name || "",
      prospectName: pitch.prospect_name,
      repName: pitch.rep_name || "",
      date: pitch.updated_at,
      package: pitch.package || {},
      ad: ad ? { audioUrl: ad.audio_url, script: ad.script || "", duration: ad.duration || null } : null,
      social: pack
        ? {
            line: pack.line || "",
            cardUrl: serve(pack.card_file),
            clipUrl: serve(pack.clip_file),
            posts: [pick("client"), pick("station")]
              .filter((x): x is { where: string; caption: string; image_file?: string | null } => !!x)
              .map((x) => ({ where: x.where, caption: String(x.caption || "").slice(0, 600), imageUrl: serve(x.image_file ?? null) })),
          }
        : null,
      station: profile
        ? {
            strapline: profile.strapline,
            sound: profile.sound,
            coverage: profile.coverage,
            towns: profile.towns,
            audienceAge: profile.audienceAge,
            audience: profile.audience,
            weeklyReach: profile.weeklyReach,
            listeningHours: profile.listeningHours,
            figuresSource: profile.figuresSource,
            sonicLogoUrl: profile.sonicLogoUrl,
            salesContact: profile.salesContact,
          }
        : null,
    });
  } catch (e) {
    console.error("[pitch]", e);
    return Response.json({ error: "Could not open this pitch" }, { status: 502 });
  }
}
