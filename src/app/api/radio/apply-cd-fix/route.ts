import { NextResponse } from "next/server";
import { applyNote } from "@/lib/radio/apply-note";

export const runtime = "nodejs";
export const maxDuration = 90;

interface ApplyCDFixRequest {
  script: string;
  critiqueId: string;
  suggestedFix: string;
  brandName: string;
}

/** The original fixed-phrase fixes, for the keyword reviewer's three notes. */
function basicFix(script: string, critiqueId: string, brandName: string): string {
  if (critiqueId === "cd-1" && !script.toLowerCase().includes(brandName.toLowerCase())) {
    return `${script.trim()}\n\n${brandName}.`;
  }
  if (critiqueId === "cd-2" && !/\b(call|visit|pop|come|book|order|find|get)\b/i.test(script)) {
    return `${script.trim()}\n\nVisit ${brandName} today.`;
  }
  return script;
}

export async function POST(req: Request) {
  const body = (await req.json()) as ApplyCDFixRequest;
  const { script, critiqueId, suggestedFix } = body;
  const brandName = body.brandName || "";

  if (!script || !critiqueId) {
    return NextResponse.json({ error: "script and critiqueId are required" }, { status: 400 });
  }

  const revised = suggestedFix ? await applyNote(script, String(suggestedFix), brandName) : null;
  return NextResponse.json({ revisedScript: revised ?? basicFix(script, critiqueId, brandName) });
}
