// Royalty tracking for the head of production: every piece of signature music (idents and beds),
// its registration with the collecting societies, and every ad with whether it is a demo or on air.
// Private to the Sound Desk. Nothing here publishes anything or contacts a society.

function store() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

export type RegStatus = "not_registered" | "submitted" | "registered";
export interface MusicWork {
  id: string; station_id: string; prospect_id: string; kind: "ident" | "bed"; title: string; audio_url: string;
  writers: string; prs_status: RegStatus; prs_work_id: string | null; imro_status: RegStatus; imro_work_id: string | null;
  iswc: string | null; air_cleared: boolean; notes: string | null; created_at: string; updated_at: string;
}
const REG: RegStatus[] = ["not_registered", "submitted", "registered"];
const AIR = ["demo", "on_air", "ended"] as const;
const t = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const registered = (w: MusicWork | null) => !!w && (w.prs_status === "registered" || w.imro_status === "registered");

/** Record a piece of signature music the first time it is brought in. Safe to call again for the same file. */
export async function ensureWork(stationId: string, prospectId: string, kind: "ident" | "bed", business: string, audioUrl: string): Promise<void> {
  const st = store();
  if (!st) return;
  await fetch(`${st.base}/rest/v1/radio_music_works?on_conflict=audio_url`, {
    method: "POST", headers: { ...st.headers, Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify({ station_id: stationId, prospect_id: prospectId, kind, audio_url: audioUrl, title: `${business} - ${kind === "ident" ? "signature ident" : "music bed"}` }),
  }).catch(() => undefined);
}

type Job = { id: string; station_id: string; prospect_id: string | null; brief: Record<string, unknown> | null; result: Record<string, unknown> | null; created_at: string; air_status: string; air_stations: string | null; air_from: string | null; air_to: string | null };

async function load() {
  const st = store();
  if (!st) return null;
  const [w, s, j] = await Promise.all([
    fetch(`${st.base}/rest/v1/radio_music_works?select=*&order=created_at.desc&limit=500`, { headers: st.headers, cache: "no-store" }),
    fetch(`${st.base}/rest/v1/radio_client_sheets?select=station_id,prospect_id,business,ident_url,bed_url&limit=500`, { headers: st.headers, cache: "no-store" }),
    fetch(`${st.base}/rest/v1/radio_desk_jobs?status=eq.ready&select=id,station_id,prospect_id,brief,result,created_at,air_status,air_stations,air_from,air_to&order=created_at.desc&limit=150`, { headers: st.headers, cache: "no-store" }),
  ]);
  const works = w.ok ? ((await w.json()) as MusicWork[]) : [];
  const sheets = s.ok ? ((await s.json()) as { station_id: string; prospect_id: string; business: string; ident_url: string | null; bed_url: string | null }[]) : [];
  const jobs = j.ok ? ((await j.json()) as Job[]) : [];
  return { st, works, sheets, jobs };
}

function describeAd(job: Job, works: MusicWork[]) {
  const r = job.result ?? {};
  const identUrl = typeof r.identUrl === "string" ? r.identUrl : null;
  const hasBedField = Object.prototype.hasOwnProperty.call(r, "bedUrl");
  const bedUrl = typeof r.bedUrl === "string" ? r.bedUrl : null;
  const identWork = identUrl ? works.find((x) => x.kind === "ident" && x.audio_url === identUrl) ?? null : null;
  const bedWork = bedUrl ? works.find((x) => x.kind === "bed" && x.audio_url === bedUrl) ?? null : null;
  let blocker: string | null = null;
  if (!identWork) blocker = "This ad closes on demo music, not a signature ident. Bring in the finished ident, re-make the ad, then mark the new one on air.";
  else if (!bedWork) blocker = hasBedField ? "This ad runs on demo music, not a brand bed. Bring in a brand bed, re-make the ad, then mark the new one on air." : "This ad was made before its music was recorded. Re-make it, then mark the new one on air.";
  else if (!identWork.air_cleared || !bedWork.air_cleared) blocker = "Its music is not cleared for air yet. Tick \"Cleared for air\" on the ident and the bed once the licence or paid download is in place.";
  return {
    identWork, bedWork, blocker,
    ident: identWork ? "Signature ident" : identUrl ? "Demo ident" : "No ident",
    bed: bedWork ? "Brand bed" : hasBedField ? "Demo music" : "Not recorded (made before tracking)",
  };
}

export async function royaltiesData() {
  const d = await load();
  if (!d) return { works: [], ads: [], summary: null };
  const name = (sid: string, pid: string) => d.sheets.find((x) => x.station_id === sid && x.prospect_id === pid)?.business ?? pid;
  const ads = d.jobs.map((job) => {
    const pid = job.prospect_id || String(job.brief?.prospectId ?? "");
    const m = describeAd(job, d.works);
    const onAir = job.air_status === "on_air";
    return {
      id: job.id, station_id: job.station_id, business: String(job.result?.business ?? name(job.station_id, pid)), at: job.created_at,
      audioUrl: (job.result?.audioUrl as string) ?? null, deckUrl: (job.result?.deckUrl as string) ?? null,
      ident: m.ident, bed: m.bed, identWorkId: m.identWork?.id ?? null, bedWorkId: m.bedWork?.id ?? null,
      air_status: job.air_status, air_stations: job.air_stations, air_from: job.air_from, air_to: job.air_to,
      blocker: m.blocker, unregistered: onAir && (!registered(m.identWork) || !registered(m.bedWork)),
    };
  });
  const onAirIds = new Map<string, number>();
  for (const a of ads) if (a.air_status === "on_air") for (const id of [a.identWorkId, a.bedWorkId]) if (id) onAirIds.set(id, (onAirIds.get(id) ?? 0) + 1);
  const works = d.works.map((x) => {
    const sh = d.sheets.find((y) => y.station_id === x.station_id && y.prospect_id === x.prospect_id);
    return { ...x, business: sh?.business ?? x.prospect_id, current: !!sh && (sh.ident_url === x.audio_url || sh.bed_url === x.audio_url), on_air: onAirIds.get(x.id) ?? 0 };
  });
  return {
    works, ads,
    summary: {
      works: works.length, prs: works.filter((x) => x.prs_status === "registered").length, imro: works.filter((x) => x.imro_status === "registered").length,
      onAir: ads.filter((a) => a.air_status === "on_air").length, unregistered: ads.filter((a) => a.unregistered).length,
    },
  };
}

export async function updateWork(id: string, b: Record<string, unknown>): Promise<{ ok: true } | { error: string }> {
  const st = store();
  if (!st || !/^[0-9a-f-]{36}$/.test(id)) return { error: "That piece of music could not be found." };
  const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("writers" in b) body.writers = t(b.writers, 300) || "Peter Stone";
  if ("title" in b && t(b.title, 160)) body.title = t(b.title, 160);
  for (const k of ["prs_status", "imro_status"]) if (k in b) { if (!REG.includes(b[k] as RegStatus)) return { error: "Unknown registration status." }; body[k] = b[k]; }
  for (const k of ["prs_work_id", "imro_work_id", "iswc"]) if (k in b) body[k] = t(b[k], 60) || null;
  if ("notes" in b) body.notes = t(b.notes, 1000) || null;
  if ("air_cleared" in b) body.air_cleared = b.air_cleared === true;
  const r = await fetch(`${st.base}/rest/v1/radio_music_works?id=eq.${id}`, { method: "PATCH", headers: st.headers, body: JSON.stringify(body) });
  return r.ok ? { ok: true } : { error: "That did not save." };
}

export async function setAir(jobId: string, b: Record<string, unknown>): Promise<{ ok: true } | { error: string }> {
  const d = await load();
  if (!d || !/^[0-9a-f-]{36}$/.test(jobId)) return { error: "That ad could not be found." };
  const status = String(b.status ?? "");
  if (!(AIR as readonly string[]).includes(status)) return { error: "Unknown status." };
  const job = d.jobs.find((x) => x.id === jobId);
  if (!job) return { error: "That ad could not be found." };
  if (status === "on_air") {
    const m = describeAd(job, d.works);
    if (m.blocker) return { error: m.blocker };
  }
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const r = await fetch(`${d.st.base}/rest/v1/radio_desk_jobs?id=eq.${jobId}`, {
    method: "PATCH", headers: d.st.headers,
    body: JSON.stringify({ air_status: status, air_stations: t(b.stations, 300) || null, air_from: date(b.from), air_to: date(b.to), updated_at: new Date().toISOString() }),
  });
  return r.ok ? { ok: true } : { error: "That did not save." };
}
