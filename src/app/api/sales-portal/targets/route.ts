// Monthly revenue targets and actuals for a station's sales reps.

export const runtime = "nodejs";

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

const money = (v: unknown) => Math.max(0, Math.min(Math.round(Number(v) || 0), 1000000000));

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const station = q.get("station") || "";
  const year = Number(q.get("year")) || new Date().getFullYear();
  if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
  const s = store();
  if (!s) return Response.json({ rows: [] });
  try {
    const res = await fetch(`${s.base}/rest/v1/radio_sales_targets?station_id=eq.${station}&year=eq.${year}`, { headers: s.headers, cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return Response.json({ rows: await res.json() });
  } catch (e) {
    console.error("[targets] load", e);
    return Response.json({ error: "Could not load targets" }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const s = store();
  if (!s) return Response.json({ error: "Saving is not set up on this server" }, { status: 503 });
  try {
    const b = await request.json();
    const station = String(b?.station || "");
    const rep = String(b?.repId || "");
    const year = Number(b?.year);
    const month = Number(b?.month);
    if (!SAFE_ID.test(station) || !SAFE_ID.test(rep)) return Response.json({ error: "Unknown station or rep" }, { status: 400 });
    if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 0 || month > 11) {
      return Response.json({ error: "Unknown month" }, { status: 400 });
    }
    const row = { station_id: station, rep_id: rep, year, month, target: money(b?.target), actual: money(b?.actual), updated_at: new Date().toISOString() };
    const res = await fetch(`${s.base}/rest/v1/radio_sales_targets?on_conflict=station_id,rep_id,year,month`, {
      method: "POST",
      headers: { ...s.headers, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      console.error("[targets] save", res.status, await res.text().catch(() => ""));
      return Response.json({ error: "Could not save the target" }, { status: 502 });
    }
    const rows = await res.json();
    return Response.json({ row: rows[0] });
  } catch (e) {
    console.error("[targets] save", e);
    return Response.json({ error: "Could not save the target" }, { status: 500 });
  }
}
