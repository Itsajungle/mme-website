import { NextRequest, NextResponse } from "next/server";
import { oversightLabel, saveBrandAsset } from "@/lib/desk/client-sheet";

// A finished signature ident, or a brand music bed, brought in for a client by the head of production.
// These are the pieces that go to air: the ident closes every ad for the brand, the bed runs under the voice.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Nothing was sent." }, { status: 400 });
  if (!(await oversightLabel(String(form.get("token") ?? "")))) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const kind = String(form.get("kind") ?? "");
  if (kind !== "ident" && kind !== "bed") return NextResponse.json({ error: "Say whether this is an ident or a bed." }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 2000) return NextResponse.json({ error: "That file was empty." }, { status: 400 });
  if (file.size > 60 * 1024 * 1024) return NextResponse.json({ error: "That file is too large." }, { status: 400 });
  const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "mp3";
  const r = await saveBrandAsset(String(form.get("stationId") ?? ""), String(form.get("prospectId") ?? ""), kind, Buffer.from(await file.arrayBuffer()), ext, Number(form.get("offset") ?? 0) || 0);
  return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
}
