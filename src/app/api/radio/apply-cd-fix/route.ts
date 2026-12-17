import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES } from "@/lib/radio/creative-principles";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ApplyCDFixRequest {
  script: string;
  critiqueId: string;
  suggestedFix: string;
  brandName: string;
}

const SYSTEM = `You are a senior radio copywriter. Your Head of Creative has given you ONE note on a script. Apply that note and nothing else.

${CRA_WRITER_PRINCIPLES}

RULES FOR THE REWRITE
- Change only what the note requires. Leave every other line exactly as it is.
- Keep the layout exactly: the same line breaks, the same style of music and sound-effect cues, the same labels.
- Keep the spoken word count within three words of the original. If the note adds words, cut the same number elsewhere. Radio runs to the second.
- Keep the advertiser's name and the closing line.
- Never add a price, a date, a discount, a phone number or a factual claim that is not already in the script.
- Irish/British English.

Return ONLY the revised script as plain text. No commentary, no quotation marks, no markdown.`;

/** The original fixed-phrase fixes. Kept as the fallback if the writer cannot be reached. */
function basicFix(script: string, critiqueId: string, brandName: string): string {
  if (critiqueId === "cd-1" && !script.toLowerCase().includes(brandName.toLowerCase())) {
    return `${script.trim()}\n\n${brandName} — always here for you.`;
  }
  if (critiqueId === "cd-2" && !/\b(call|visit|pop|come|book|order|find|get)\b/i.test(script)) {
    return `${script.trim()}\n\nVisit ${brandName} today.`;
  }
  if (critiqueId === "cd-3") {
    return `${script.trim()}\n\nImagine the possibilities with ${brandName}.`;
  }
  return script;
}

export async function POST(req: Request) {
  const body = (await req.json()) as ApplyCDFixRequest;
  const { script, critiqueId, suggestedFix } = body;
  const brandName = body.brandName || "";

  if (!script || !critiqueId) {
    return NextResponse.json(
      { error: "script and critiqueId are required" },
      { status: 400 }
    );
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || !suggestedFix) {
    return NextResponse.json({ revisedScript: basicFix(script, critiqueId, brandName) });
  }

  try {
    const client = new Anthropic({ apiKey: key });
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 1500,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Advertiser: ${brandName || "(see script)"}\n\nThe note:\n${String(suggestedFix).slice(0, 600)}\n\nThe script:\n${String(script).slice(0, 6000)}`,
        },
      ],
    });
    const revised = msg.content
      .map((c) => ("text" in c ? c.text : ""))
      .join("")
      .replace(/^```[a-z]*\n?|```$/g, "")
      .trim();
    if (!revised || revised.length < script.length * 0.4) throw new Error("Rewrite too short");
    return NextResponse.json({ revisedScript: revised });
  } catch (error) {
    console.error("[apply-cd-fix]", error);
    return NextResponse.json({ revisedScript: basicFix(script, critiqueId, brandName) });
  }
}
