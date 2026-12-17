import { NextResponse } from "next/server";
import { applyNote } from "@/lib/radio/apply-note";

export const runtime = "nodejs";
export const maxDuration = 90;

interface ApplyRequest {
  script: string;
  suggestionId: string;
  replacement?: string;
  brandName: string;
}

export async function POST(req: Request) {
  const body = (await req.json()) as ApplyRequest;
  const { script, replacement, brandName, suggestionId } = body;

  if (!script) {
    return NextResponse.json({ error: "script is required" }, { status: 400 });
  }

  const isInstruction = String(suggestionId || "").startsWith("sug-ai-");

  // Older suggestions carry the finished script as the replacement.
  if (replacement && !isInstruction) {
    return NextResponse.json({ revisedScript: replacement });
  }

  if (replacement && isInstruction) {
    const revised = await applyNote(script, String(replacement), brandName || "");
    // Could not rewrite safely: hand the script back unchanged rather than damage it.
    return NextResponse.json({ revisedScript: revised ?? script });
  }

  const revisedScript = !brandName || script.includes(brandName) ? script : `${script.trim()}\n\n${brandName}.`;
  return NextResponse.json({ revisedScript });
}
