// Pitches a rep has built for a prospect. Each has an unguessable token that opens the deck.

export const runtime = "nodejs";

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const TOKEN = /^[a-f0-9]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function cleanPackage(input: unknown) {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const lines = Array.isArray(o.lines) ? o.lines : [];
  return {
    headline: str(o.headline, 160),
    lines: lines
      .slice(0, 12)
      .map((l) => {
        const row = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
        return { label: str(row.label, 160), price: str(row.price, 60) };
      })
      .filter((l) => l.label || l.price),
    total: str(o.total, 80),
    note: str(o.note, 800),
  };
}

export async function GET(request: Request) {
  const station = new URL(request.url).searchParams.get("station") || "";
  if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
  const s = store();
  if (!s) return Response.json({ pitches: [] });
  try {
    const res = await fetch(`${s.base}/rest/v1/radio_pitches?station_id=eq.${station}&order=created_at.desc&limit=300`, { headers: s.headers, cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return Response.json({ pitches: await res.json() });
  } catch (e) {
    console.error("[pitches] load", e);
    return Response.json({ error: "Could not load pitches" }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const s = store();
  if (!s) return Response.json({ error: "Saving is not set up on this server" }, { status: 503 });
  try {
    const b = await request.json();
    const station = String(b?.station || "");
    const prospectId = String(b?.prospectId || "");
    if (!SAFE_ID.test(station) || !SAFE_ID.test(prospectId)) return Response.json({ error: "Unknown station or prospect" }, { status: 400 });
    const prospectName = str(b?.prospectName, 120);
    if (!prospectName) return Response.json({ error: "A pitch needs the prospect's name" }, { status: 400 });

    const token = typeof b?.token === "string" && TOKEN.test(b.token) ? b.token : crypto.randomUUID().replace(/-/g, "");
    const row = {
      token,
      station_id: station,
      station_name: str(b?.stationName, 120) || null,
      prospect_id: prospectId,
      prospect_name: prospectName,
      spec_ad_id: typeof b?.specAdId === "string" && UUID.test(b.specAdId) ? b.specAdId : null,
      rep_id: str(b?.repId, 64) || null,
      rep_name: str(b?.repName, 120) || null,
      package: cleanPackage(b?.package),
      updated_at: new Date().toISOString(),
    };
    const res = await fetch(`${s.base}/rest/v1/radio_pitches?on_conflict=token`, {
      method: "POST",
      headers: { ...s.headers, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      console.error("[pitches] save", res.status, await res.text().catch(() => ""));
      return Response.json({ error: "Could not save the pitch" }, { status: 502 });
    }
    const rows = await res.json();
    return Response.json({ pitch: rows[0] });
  } catch (e) {
    console.error("[pitches] save", e);
    return Response.json({ error: "Could not save the pitch" }, { status: 500 });
  }
}
