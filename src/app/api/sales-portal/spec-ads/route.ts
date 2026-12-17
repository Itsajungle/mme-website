// Save a finished spec ad against a prospect.

export const runtime = "nodejs";

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const AUDIO_URL = /^\/api\/audio\/serve\?file=[a-zA-Z0-9._-]+$/;

const text = (v: unknown, max: number): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim().slice(0, max);
  return s || null;
};

export async function POST(request: Request) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return Response.json({ error: "Saving is not set up on this server" }, { status: 503 });

  try {
    const b = await request.json();
    const station = String(b?.station || "");
    const prospectId = String(b?.prospectId || "");
    if (!SAFE_ID.test(station) || !SAFE_ID.test(prospectId)) {
      return Response.json({ error: "Unknown station or prospect" }, { status: 400 });
    }
    const audioUrl = typeof b?.audioUrl === "string" && AUDIO_URL.test(b.audioUrl) ? b.audioUrl : null;
    const advertiser = text(b?.advertiserName, 120);
    if (!advertiser || !audioUrl) {
      return Response.json({ error: "A spec ad needs a business name and finished audio" }, { status: 400 });
    }

    const row = {
      station_id: station,
      prospect_id: prospectId,
      rep_id: text(b?.repId, 64),
      advertiser_name: advertiser,
      key_message: text(b?.keyMessage, 600),
      script: text(b?.script, 6000),
      audio_url: audioUrl,
      duration: Math.max(0, Math.min(Number(b?.duration) || 0, 600)),
      tone: text(b?.tone, 40),
      score: Number.isFinite(Number(b?.score)) ? Math.round(Number(b.score)) : null,
    };

    const res = await fetch(`${base}/rest/v1/radio_spec_ads`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      console.error("[spec-ads] save", res.status, await res.text().catch(() => ""));
      return Response.json({ error: "Could not save the spec ad" }, { status: 502 });
    }
    const rows = await res.json();
    return Response.json({ ad: rows[0] });
  } catch (e) {
    console.error("[spec-ads] save", e);
    return Response.json({ error: "Could not save the spec ad" }, { status: 500 });
  }
}
