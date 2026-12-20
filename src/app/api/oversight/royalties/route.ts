import { NextRequest, NextResponse } from "next/server";
import { oversightLabel } from "@/lib/desk/client-sheet";
import { royaltiesData, setAir, updateWork } from "@/lib/desk/royalties";

// Royalty tracking on the head of production's desk. Private link. Nothing here publishes anything.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await oversightLabel(req.nextUrl.searchParams.get("token") ?? ""))) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  return NextResponse.json(await royaltiesData());
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!(await oversightLabel(String(b.token ?? "")))) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const r = b.action === "work" ? await updateWork(String(b.id ?? ""), (b.fields ?? {}) as Record<string, unknown>)
    : b.action === "air" ? await setAir(String(b.id ?? ""), b)
    : { error: "Unknown action." };
  return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
}
