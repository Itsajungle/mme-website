import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES } from "@/lib/radio/creative-principles";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ApplyRequest {
  script: string;
  suggestionId: string;
  replacement?: string;
  brandName: string;
}

const SYSTEM = `You are a senior radio copywriter. A colleague has suggested ONE change to a script. Make that change and nothing else.

${CRA_WRITER_PRINCIPLES}

RULES FOR THE REWRITE
- Change only what the suggestion requires. Leave every other line exactly as it is.
- Keep the layout exactly: the same line breaks, the same style of music and sound-effect cues, the same labels.
- Keep the spoken word count within three words of the original. If the change adds words, cut the same number elsewhere. Radio runs to the second.
- Keep the advertiser's name and the closing line.
- Never add a price, a date, a discount, a phone number or a factual claim that is not already in the script.
- Irish/British English, matching the script.

Return ONLY the revised script as plain text. No commentary, no quotation marks, no markdown.`;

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

  const key = process.env.ANTHROPIC_API_KEY;
  if (replacement && isInstruction && key) {
    try {
      const client = new Anthropic({ apiKey: key });
      const msg = await client.messages.create({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
        max_tokens: 1500,
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Advertiser: ${brandName || "(see script)"}\n\nThe suggestion:\n${String(replacement).slice(0, 600)}\n\nThe script:\n${String(script).slice(0, 6000)}`,
          },
        ],
      });
      const revised = msg.content
        .map((c) => ("text" in c ? c.text : ""))
        .join("")
        .replace(/^```[a-z]*\n?|```$/g, "")
        .trim();
      if (revised && revised.length >= script.length * 0.4) {
        return NextResponse.json({ revisedScript: revised });
      }
    } catch (error) {
      console.error("[apply-improvement]", error);
    }
    // Could not rewrite: hand the script back unchanged rather than damage it.
    return NextResponse.json({ revisedScript: script });
  }

  const revisedScript = !brandName || script.includes(brandName) ? script : `${script.trim()}\n\n${brandName}.`;
  return NextResponse.json({ revisedScript });
}
