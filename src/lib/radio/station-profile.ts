// The profile a station fills in once. Everything in it is the station's own word:
// nothing here is estimated or invented, and empty fields stay empty.

export interface RateRow {
  label: string;
  price: string;
}

export interface StationProfile {
  strapline: string;
  sound: string;            // the music and the feel of the station
  coverage: string;         // the area served
  towns: string;            // key towns and places
  audienceAge: string;
  audience: string;         // who listens
  weeklyReach: string;
  listeningHours: string;
  figuresSource: string;    // where the figures come from, and their date
  sonicLogoUrl: string;
  sonicLogoName: string;
  sonicLogoDuration: number;
  sonicLogoOnSpecAds: boolean;
  rates: RateRow[];
  salesContact: string;
}

export const EMPTY_PROFILE: StationProfile = {
  strapline: "", sound: "", coverage: "", towns: "", audienceAge: "", audience: "",
  weeklyReach: "", listeningHours: "", figuresSource: "",
  sonicLogoUrl: "", sonicLogoName: "", sonicLogoDuration: 0, sonicLogoOnSpecAds: true,
  rates: [], salesContact: "",
};

const SAFE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const AUDIO_URL = /^\/api\/audio\/serve\?file=[a-zA-Z0-9._-]+$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Accept only the known fields, at sensible lengths. */
export function cleanProfile(input: unknown): StationProfile {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rates = Array.isArray(o.rates) ? o.rates : [];
  const logo = str(o.sonicLogoUrl, 200);
  return {
    strapline: str(o.strapline, 160),
    sound: str(o.sound, 600),
    coverage: str(o.coverage, 400),
    towns: str(o.towns, 400),
    audienceAge: str(o.audienceAge, 80),
    audience: str(o.audience, 800),
    weeklyReach: str(o.weeklyReach, 80),
    listeningHours: str(o.listeningHours, 80),
    figuresSource: str(o.figuresSource, 200),
    sonicLogoUrl: AUDIO_URL.test(logo) ? logo : "",
    sonicLogoName: str(o.sonicLogoName, 120),
    sonicLogoDuration: Math.max(0, Math.min(Number(o.sonicLogoDuration) || 0, 60)),
    sonicLogoOnSpecAds: o.sonicLogoOnSpecAds !== false,
    rates: rates
      .slice(0, 20)
      .map((r) => {
        const row = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        return { label: str(row.label, 120), price: str(row.price, 60) };
      })
      .filter((r) => r.label || r.price),
    salesContact: str(o.salesContact, 200),
  };
}

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

/** Server side: the saved profile for a station, or null when there is none. */
export async function loadStationProfile(stationId: string): Promise<StationProfile | null> {
  const s = store();
  if (!s || !SAFE_ID.test(stationId)) return null;
  try {
    const res = await fetch(`${s.base}/rest/v1/radio_station_profiles?station_id=eq.${stationId}&limit=1`, { headers: s.headers, cache: "no-store" });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? cleanProfile(rows[0].profile) : null;
  } catch (e) {
    console.error("[station-profile] load", e);
    return null;
  }
}

/** Server side: save a station's profile. */
export async function saveStationProfile(stationId: string, profile: StationProfile): Promise<boolean> {
  const s = store();
  if (!s || !SAFE_ID.test(stationId)) return false;
  const res = await fetch(`${s.base}/rest/v1/radio_station_profiles?on_conflict=station_id`, {
    method: "POST",
    headers: { ...s.headers, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ station_id: stationId, profile, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) console.error("[station-profile] save", res.status, await res.text().catch(() => ""));
  return res.ok;
}

/** What the script writer is told about the station an ad will air on. Audience figures are left out on purpose. */
export function stationBrief(p: StationProfile | null): string {
  if (!p) return "";
  const lines = [
    p.coverage && `Area served: ${p.coverage}`,
    p.towns && `Key places: ${p.towns}`,
    (p.audienceAge || p.audience) && `Listeners: ${[p.audienceAge, p.audience].filter(Boolean).join(". ")}`,
    p.sound && `The station's sound: ${p.sound}`,
  ].filter(Boolean);
  return lines.join("\n");
}

/** How many of the main sections have something in them. */
export function profileProgress(p: StationProfile): { done: number; of: number } {
  const sections = [
    !!(p.strapline || p.sound),
    !!p.sonicLogoUrl,
    !!(p.coverage || p.towns),
    !!(p.audienceAge || p.audience),
    !!(p.weeklyReach || p.listeningHours),
    p.rates.length > 0,
  ];
  return { done: sections.filter(Boolean).length, of: sections.length };
}
