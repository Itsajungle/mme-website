import { NextRequest, NextResponse } from "next/server";
import { oversightLabel, reviewList, reviewRule, saveIdentWords } from "@/lib/desk/client-sheet";

// The head of production's desk: every client's brand sound in one place, with the final say.
// Private link, like the reps' links. Nothing here publishes anything.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const label = await oversightLabel(req.nextUrl.searchParams.get("token") ?? "");
  if (!label) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  return NextResponse.json({ label, clients: await reviewList() });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const label = await oversightLabel(String(b.token ?? ""));
  if (!label) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const action = String(b.action ?? "");
  if (action === "words") {
    const w = await saveIdentWords(String(b.stationId ?? ""), String(b.prospectId ?? ""), String(b.words ?? ""));
    return NextResponse.json(w, { status: "error" in w ? 400 : 200 });
  }
  if (!["approve", "rule", "unlock"].includes(action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const r = await reviewRule(String(b.stationId ?? ""), String(b.prospectId ?? ""), action as "approve" | "rule" | "unlock", String(b.note ?? "").slice(0, 1200), String(b.ident ?? "").slice(0, 500));
  return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
}
