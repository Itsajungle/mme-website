// Prospect records and their demo ads for a station's sales team.
// Server-side access only: the tables have no public policies.

export const runtime = "nodejs";

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function configured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}

const rest = (path: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1${path}`;

const text = (v: unknown, max: number): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim().slice(0, max);
  return s || null;
};

const STAGES = ["first-contact", "discovery-call", "demo-booked", "proposal-sent", "negotiating", "closed"];
const TEMPS = ["hot", "warm", "cool", "landed"];

/** Everything the sales screens need for one station: saved prospects and their demo ads. */
export async function GET(request: Request) {
  const station = new URL(request.url).searchParams.get("station") || "";
  if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });
  if (!configured()) return Response.json({ prospects: [], ads: [], saved: false });

  try {
    const [p, a] = await Promise.all([
      fetch(rest(`/radio_prospects?station_id=eq.${station}&order=created_at.asc`), { headers: headers(), cache: "no-store" }),
      fetch(rest(`/radio_spec_ads?station_id=eq.${station}&order=created_at.desc&limit=500`), { headers: headers(), cache: "no-store" }),
    ]);
    if (!p.ok || !a.ok) throw new Error(`store ${p.status}/${a.status}`);
    return Response.json({ prospects: await p.json(), ads: await a.json(), saved: true });
  } catch (e) {
    console.error("[prospects] load", e);
    return Response.json({ error: "Could not load prospects" }, { status: 502 });
  }
}

/** Create or update a prospect. */
export async function POST(request: Request) {
  if (!configured()) return Response.json({ error: "Saving is not set up on this server" }, { status: 503 });
  try {
    const body = await request.json();
    const station = String(body?.station || "");
    const p = body?.prospect || {};
    if (!SAFE_ID.test(station)) return Response.json({ error: "Unknown station" }, { status: 400 });

    const name = text(p.name, 120);
    if (!name) return Response.json({ error: "A prospect needs a business name" }, { status: 400 });

    const id = p.id && SAFE_ID.test(String(p.id)) ? String(p.id) : `p-${crypto.randomUUID().slice(0, 8)}`;
    // Brand guidelines are only written when the rep has given some, so a save never wipes a suggested set.
    const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : "");
    const brand = { primary: hex(p.brandPrimary), accent: hex(p.brandAccent), look: text(p.brandLook, 400) || "", tone: text(p.brandTone, 400) || "", suggested: p.brandSuggested === true };
    const hasBrand = !!(brand.primary || brand.accent || brand.look || brand.tone);

    const row = {
      station_id: station,
      id,
      name,
      sector: text(p.sector, 60),
      pipeline_stage: STAGES.includes(p.pipelineStage) ? p.pipelineStage : "first-contact",
      temperature: TEMPS.includes(p.temperature) ? p.temperature : "cool",
      assigned_rep: text(p.assignedRep, 64),
      annual_value: Math.max(0, Math.min(Number(p.annualValue) || 0, 100000000)),
      contact_name: text(p.contactName, 120),
      contact_role: text(p.contactRole, 120),
      contact_email: text(p.contactEmail, 160),
      contact_phone: text(p.contactPhone, 40),
      website: text(p.website, 200),
      location: text(p.location, 160),
      offer: text(p.offer, 600),
      notes: text(p.notes, 4000),
      next_action: text(p.nextAction, 200),
      updated_at: new Date().toISOString(),
      ...(typeof p.isClient === "boolean" ? { is_client: p.isClient } : {}),
      ...(typeof p.socialAddon === "boolean" ? { social_addon: p.socialAddon } : {}),
      ...(hasBrand ? { brand } : {}),
    };

    const res = await fetch(rest("/radio_prospects?on_conflict=station_id,id"), {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates,return=representation" }),
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      console.error("[prospects] save", res.status, await res.text().catch(() => ""));
      return Response.json({ error: "Could not save the prospect" }, { status: 502 });
    }
    const rows = await res.json();
    return Response.json({ prospect: rows[0] });
  } catch (e) {
    console.error("[prospects] save", e);
    return Response.json({ error: "Could not save the prospect" }, { status: 500 });
  }
}
