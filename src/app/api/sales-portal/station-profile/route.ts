import { cleanProfile, loadStationProfile, saveStationProfile, EMPTY_PROFILE } from "@/lib/radio/station-profile";

export const runtime = "nodejs";

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export async function GET(request: Request) {
  const station = new URL(request.url).searchParams.get("station") || "";
  if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
  const profile = await loadStationProfile(station);
  return Response.json({ profile: profile ?? EMPTY_PROFILE, saved: !!profile });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const station = String(body?.station || "");
    if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
    const profile = cleanProfile(body?.profile);
    const ok = await saveStationProfile(station, profile);
    if (!ok) return Response.json({ error: "Could not save the station profile" }, { status: 502 });
    return Response.json({ profile });
  } catch (e) {
    console.error("[station-profile]", e);
    return Response.json({ error: "Could not save the station profile" }, { status: 500 });
  }
}
