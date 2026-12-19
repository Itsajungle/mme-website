import { NextRequest, NextResponse } from "next/server";
import { oversightLabel, saveMotif } from "@/lib/desk/client-sheet";

// The head of production's own tune for a brand, hummed or played into a phone. It is kept exactly as recorded,
// with its date, as the record of who wrote the melody. Demo idents stay automatic; this is for the ad that airs.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Nothing was sent." }, { status: 400 });
  if (!(await oversightLabel(String(form.get("token") ?? "")))) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 2000) return NextResponse.json({ error: "That recording was empty. Try again." }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ error: "That file is too large. Keep it under a minute." }, { status: 400 });
  const ext = (file.name.split(".").pop() || "webm").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "webm";
  const r = await saveMotif(String(form.get("stationId") ?? ""), String(form.get("prospectId") ?? ""), Buffer.from(await file.arrayBuffer()), ext);
  return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
}
