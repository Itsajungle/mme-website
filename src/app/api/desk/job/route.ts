// The Desk: where a job has got to. The pack is handed over once it is made and its release time has come.

import { deskStore, runDeskJob } from "@/lib/desk/run-job";

export const runtime = "nodejs";

const TOKEN = /^[a-f0-9]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const token = q.get("token") || "";
  const id = q.get("id") || "";
  const s = deskStore();
  if (!s || !TOKEN.test(token) || !UUID.test(id)) return Response.json({ error: "Unknown job" }, { status: 404 });
  try {
    const res = await fetch(`${s.base}/rest/v1/radio_desk_jobs?id=eq.${id}&token=eq.${token}&limit=1`, { headers: s.headers, cache: "no-store" });
    const job = res.ok ? (await res.json())[0] : null;
    if (!job) return Response.json({ error: "Unknown job" }, { status: 404 });

    // A job left waiting (the site restarted before it began) is picked up again here.
    if (job.status === "queued" && Date.now() - new Date(job.created_at).getTime() > 45000) void runDeskJob(id);

    if (job.status === "failed") return Response.json({ status: "failed", promisedAt: job.promised_at });
    const released = !job.release_at || Date.now() >= new Date(job.release_at).getTime();
    if (job.status === "ready" && released) return Response.json({ status: "ready", promisedAt: job.promised_at, result: job.result });
    return Response.json({ status: "in-production", promisedAt: job.promised_at });
  } catch (e) {
    console.error("[desk] job", e);
    return Response.json({ error: "Could not check that job" }, { status: 502 });
  }
}
