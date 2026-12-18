// Social packs: the posts and video clip that go with a prospect's spec ad.
// Server-side access only: the table has no public policies.

import { loadStationProfile } from "@/lib/radio/station-profile";
import { makeCard, makeClip, writeSocialPack, type SocialPost } from "@/lib/radio/social-pack";

export const runtime = "nodejs";
export const maxDuration = 180;

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

export async function GET(request: Request) {
  const station = new URL(request.url).searchParams.get("station") || "";
  if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
  const s = store();
  if (!s) return Response.json({ packs: [] });
  try {
    const res = await fetch(`${s.base}/rest/v1/radio_social_packs?station_id=eq.${station}&order=created_at.desc&limit=300`, { headers: s.headers, cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return Response.json({ packs: await res.json() });
  } catch (e) {
    console.error("[social-pack] load", e);
    return Response.json({ error: "Could not load the social packs" }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const s = store();
  if (!s) return Response.json({ error: "Saving is not set up on this server" }, { status: 503 });
  try {
    const b = await request.json();
    const station = String(b?.station || "");
    if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });

    // Approve or un-approve one post in a pack.
    if (b?.action === "approve") {
      const id = String(b?.id || "");
      const index = Number(b?.index);
      if (!UUID.test(id) || !Number.isInteger(index) || index < 0) return Response.json({ error: "Unknown post" }, { status: 400 });
      const cur = await fetch(`${s.base}/rest/v1/radio_social_packs?id=eq.${id}&station_id=eq.${station}&limit=1`, { headers: s.headers, cache: "no-store" });
      const row = cur.ok ? (await cur.json())[0] : null;
      const posts: SocialPost[] = Array.isArray(row?.posts) ? row.posts : [];
      if (!row || !posts[index]) return Response.json({ error: "Unknown post" }, { status: 404 });
      posts[index] = { ...posts[index], approved: b?.approved !== false };
      const up = await fetch(`${s.base}/rest/v1/radio_social_packs?id=eq.${id}`, {
        method: "PATCH",
        headers: { ...s.headers, Prefer: "return=representation" },
        body: JSON.stringify({ posts, updated_at: new Date().toISOString() }),
      });
      if (!up.ok) return Response.json({ error: "Could not save that" }, { status: 502 });
      return Response.json({ pack: (await up.json())[0] });
    }

    // Make a new pack from a spec ad.
    const prospectId = String(b?.prospectId || "");
    const specAdId = String(b?.specAdId || "");
    if (!SAFE_ID.test(prospectId) || !UUID.test(specAdId)) return Response.json({ error: "Choose a spec ad first" }, { status: 400 });

    const [ar, pr] = await Promise.all([
      fetch(`${s.base}/rest/v1/radio_spec_ads?id=eq.${specAdId}&station_id=eq.${station}&limit=1`, { headers: s.headers, cache: "no-store" }),
      fetch(`${s.base}/rest/v1/radio_prospects?station_id=eq.${station}&id=eq.${prospectId}&limit=1`, { headers: s.headers, cache: "no-store" }),
    ]);
    const ad = ar.ok ? (await ar.json())[0] : null;
    const prospect = pr.ok ? (await pr.json())[0] : null;
    if (!ad || !ad.script) return Response.json({ error: "That spec ad has no script to work from" }, { status: 400 });

    const stationName = typeof b?.stationName === "string" ? b.stationName.trim().slice(0, 120) : "";
    const profile = await loadStationProfile(station).catch(() => null);
    const business = String(prospect?.name || ad.advertiser_name || "").slice(0, 120);

    const draft = await writeSocialPack({
      business,
      sector: String(prospect?.sector || ""),
      offer: String(prospect?.offer || ad.key_message || ""),
      location: String(prospect?.location || ""),
      script: String(ad.script),
      stationName,
      area: profile?.coverage || "",
    });
    if (!draft) return Response.json({ error: "The posts could not be written this time. Try again." }, { status: 502 });

    const [card, clip] = await Promise.all([
      makeCard({ business, line: draft.line, station: stationName }),
      makeClip({ business, line: draft.line, station: stationName, audioUrl: String(ad.audio_url) }),
    ]);

    const res = await fetch(`${s.base}/rest/v1/radio_social_packs`, {
      method: "POST",
      headers: { ...s.headers, Prefer: "return=representation" },
      body: JSON.stringify({ station_id: station, prospect_id: prospectId, spec_ad_id: specAdId, line: draft.line, posts: draft.posts, card_file: card, clip_file: clip }),
    });
    if (!res.ok) {
      console.error("[social-pack] save", res.status, await res.text().catch(() => ""));
      return Response.json({ error: "Could not save the social pack" }, { status: 502 });
    }
    return Response.json({ pack: (await res.json())[0], clipMade: !!clip, cardMade: !!card });
  } catch (e) {
    console.error("[social-pack]", e);
    return Response.json({ error: "Could not make the social pack" }, { status: 500 });
  }
}
