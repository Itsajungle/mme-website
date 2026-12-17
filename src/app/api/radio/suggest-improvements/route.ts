import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES, CRA_CD_AREAS } from "@/lib/radio/creative-principles";

export const runtime = "nodejs";
export const maxDuration = 60;

interface SuggestRequest {
  script: string;
  brandName: string;
  duration: string;
  triggerType?: string;
}

interface Suggestion {
  id: string;
  category: string;
  text: string;
  replacement?: string;
}

const SYSTEM = `You are a senior radio copywriter looking over a colleague's script and offering the few changes that would most improve it. You work to the house rules below and nothing else.

${CRA_WRITER_PRINCIPLES}

HOW TO SUGGEST
- Offer at most four improvements, strongest first. If the script is already sound, offer one small polish and say it is sound.
- Each improvement is one change. "text" says what is weak and why, in one sentence, quoting the words concerned. "instruction" is the single concrete edit a copywriter would make, and it must not lengthen the script unless it also says what to cut.
- Mind the length: 2.5 spoken words a second. If the script runs over for its slot, say so first.
- If a moment or occasion is given and the script ignores it, suggest using it as the way in.
- Never put a made-up price, saving, date, phone number or claim in a suggestion. If a real figure is missing, say to get it from the advertiser.
- Plain British English. Never name any software, tool or supplier.

Allowed values for "category": ${CRA_CD_AREAS.join(", ")}, Timing, Moment.

Return ONLY valid JSON:
{"suggestions":[{"category":"...","text":"...","instruction":"..."}]}`;

/** The original keyword check. Kept as the fallback if the writer cannot be reached. */
function basicSuggestions(script: string, brandName: string, duration: string, triggerType?: string): Suggestion[] {
  const suggestions: Suggestion[] = [];
  const lower = script.toLowerCase();

  if (!lower.includes(brandName.toLowerCase())) {
    suggestions.push({
      id: "sug-1",
      category: "Sonic Branding",
      text: `Add "${brandName}" so a half-listening audience knows who is advertising`,
      replacement: `${script.trim()}\n\n${brandName}.`,
    });
  }
  if (triggerType && !lower.includes(triggerType.toLowerCase())) {
    suggestions.push({
      id: "sug-4",
      category: "Moment",
      text: `Use the ${triggerType} moment as the way in for a stronger connection`,
    });
  }
  const words = script.trim().split(/\s+/).length;
  const targetSeconds = parseInt(duration) || 30;
  const targetWords = Math.round(targetSeconds * 2.5);
  if (words > targetWords * 1.15) {
    suggestions.push({
      id: "sug-5",
      category: "Timing",
      text: `Script is ${words} words — trim to about ${targetWords} for ${duration} delivery`,
    });
  }
  if (suggestions.length === 0) {
    suggestions.push({
      id: "sug-0",
      category: "Core Message",
      text: "Script looks strong — no major improvements needed",
    });
  }
  return suggestions;
}

export async function POST(req: Request) {
  const body = (await req.json()) as SuggestRequest;
  const { script, brandName, duration, triggerType } = body;

  if (!script || !brandName) {
    return NextResponse.json({ error: "script and brandName are required" }, { status: 400 });
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json({ suggestions: basicSuggestions(script, brandName, duration, triggerType) });
  }

  try {
    const client = new Anthropic({ apiKey: key });
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 1200,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Advertiser: ${brandName}\nSlot length: ${duration || "30s"}\nMoment or occasion: ${triggerType || "none given"}\n\nScript:\n${String(script).slice(0, 6000)}`,
        },
      ],
    });
    const text = msg.content.map((c) => ("text" in c ? c.text : "")).join("");
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const raw: Array<{ category?: string; text?: string; instruction?: string }> = Array.isArray(json.suggestions)
      ? json.suggestions
      : [];
    const suggestions: Suggestion[] = raw
      .filter((s) => s && s.text)
      .slice(0, 4)
      .map((s, i) => ({
        id: `sug-ai-${i + 1}`,
        category: String(s.category || "Core Message").slice(0, 30),
        text: String(s.text).slice(0, 400),
        // For these, "replacement" carries the edit instruction; apply-improvement does the rewrite.
        replacement: s.instruction ? String(s.instruction).slice(0, 400) : undefined,
      }));
    if (suggestions.length === 0) throw new Error("No suggestions");
    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("[suggest-improvements]", error);
    return NextResponse.json({ suggestions: basicSuggestions(script, brandName, duration, triggerType) });
  }
}
