// The demonstration behind the "How it works" walkthrough: a made-up station, a made-up business,
// and the real ad and pitch the platform produced for them.

import { loadStationProfile } from "@/lib/radio/station-profile";

export const runtime = "nodejs";

const DEMO_STATION = "demo-saltgate";

export async function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return Response.json({ ready: false });
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const get = async (path: string) => {
    const r = await fetch(`${base}/rest/v1${path}`, { headers, cache: "no-store" });
    return r.ok ? ((await r.json()) as Record<string, unknown>[]) : [];
  };

  try {
    const [profile, prospects, ads, pitches] = await Promise.all([
      loadStationProfile(DEMO_STATION),
      get(`/radio_prospects?station_id=eq.${DEMO_STATION}&order=created_at.asc&limit=1`),
      get(`/radio_spec_ads?station_id=eq.${DEMO_STATION}&order=created_at.desc&limit=1`),
      get(`/radio_pitches?station_id=eq.${DEMO_STATION}&order=created_at.desc&limit=1`),
    ]);
    const p = prospects[0];
    const ad = ads[0];
    const pitch = pitches[0];
    return Response.json({
      ready: !!(profile && p && ad),
      stationName: "Saltgate Sound",
      station: profile,
      prospect: p
        ? { name: p.name, sector: p.sector, location: p.location, website: p.website, contactName: p.contact_name, contactRole: p.contact_role, offer: p.offer, notes: p.notes }
        : null,
      ad: ad ? { audioUrl: ad.audio_url, script: ad.script, duration: ad.duration, score: ad.score } : null,
      pitch: pitch ? { token: pitch.token, package: pitch.package } : null,
    });
  } catch (e) {
    console.error("[how-it-works]", e);
    return Response.json({ ready: false });
  }
}
