import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import {
  CRA_WRITER_PRINCIPLES,
  CRA_CD_AREAS,
} from "@/lib/radio/creative-principles";

export const runtime = "nodejs";
export const maxDuration = 60;

interface CDReviewRequest {
  script: string;
  score: number;
  brandName: string;
}

interface Critique {
  id: string;
  severity: "high" | "medium" | "low";
  area: string;
  issue: string;
  suggestedFix: string;
}

const SYSTEM = `You are the Head of Creative at a commercial radio station, reviewing a script before it goes anywhere near a studio. You mark it against the house rules below and nothing else. You are exacting, specific and brief. You never flatter.

${CRA_WRITER_PRINCIPLES}

HOW TO REVIEW
- First work out, from the script itself, whether it is strategic or tactical and which format it is using. Judge it as that.
- Find the real faults, the ones that will cost the advertiser response or recall. Most scripts have two to four. Do not invent faults to fill space, and do not list the same fault twice.
- Quote the offending words where you can, so the writer can find them.
- Every fix must be one concrete instruction a copywriter can carry out without asking a question, and it must not make the script longer unless you also say what to cut.
- Severity: "high" = breaks a house rule badly enough to hold the ad back. "medium" = weakens it. "low" = polish.
- Never put a made-up price, saving, date, phone number or claim in a fix, not even as an example. If the real figure is missing, tell the writer to get it from the advertiser.
- If the script is sound, say so with a single "low" note. Do not manufacture criticism.
- Plain British English. No jargon the advertiser would not understand. Never name any software, tool or supplier.

Allowed values for "area": ${CRA_CD_AREAS.join(", ")}.

Return ONLY valid JSON:
{"approach":"strategic|tactical","format":"scenario|announcer|testimonial|jingle|concept","critiques":[{"severity":"high|medium|low","area":"...","issue":"...","suggestedFix":"..."}],"overallVerdict":"approved|revision-required","reviewerNote":"one sentence"}`;

/** The original keyword check. Kept as the fallback if the reviewer cannot be reached. */
function basicReview(script: string, score: number, brandName: string) {
  const critiques: Critique[] = [];
  const lower = script.toLowerCase();

  if (score < 75) {
    if (!lower.includes(brandName.toLowerCase())) {
      critiques.push({
        id: "cd-1",
        severity: "high",
        area: "Sonic Branding",
        issue: `Script does not mention "${brandName}" — fails brand recall requirement`,
        suggestedFix: `Add "${brandName}" in the closing line for brand reinforcement`,
      });
    }
    if (!/\b(call|visit|pop|come|book|order|find|get)\b/i.test(script)) {
      critiques.push({
        id: "cd-2",
        severity: "high",
        area: "Call to Action",
        issue: "No clear action verb — listener has no direction",
        suggestedFix: "End with a direct CTA: 'Visit us today' or 'Call now'",
      });
    }
    if (!/\b(feel|love|heart|dream|imagine|trust|family|community)\b/i.test(script)) {
      critiques.push({
        id: "cd-3",
        severity: "medium",
        area: "Emotion",
        issue: "Script lacks emotional language — feels flat",
        suggestedFix: "Add emotional words like 'imagine', 'love', or 'family' to connect with listeners",
      });
    }
  }

  if (critiques.length === 0) {
    critiques.push({
      id: "cd-0",
      severity: "low",
      area: "Core Message",
      issue: "Script meets quality threshold — minor polish only",
      suggestedFix: "Consider tightening sentence structure for punchier delivery",
    });
  }

  return {
    critiques,
    overallVerdict: score >= 75 ? "approved" : "revision-required",
    reviewerNote:
      score >= 75
        ? "Script meets creative standards."
        : "Script needs revision before scheduling.",
  };
}

export async function POST(req: Request) {
  const body = (await req.json()) as CDReviewRequest;
  const { script, score, brandName } = body;

  if (!script || score === undefined) {
    return NextResponse.json(
      { error: "script and score are required" },
      { status: 400 }
    );
  }

  const brand = brandName || "the advertiser";
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json(basicReview(script, score, brand));

  try {
    const client = new Anthropic({ apiKey: key });
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 1400,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Advertiser: ${brand}\n\nScript for review:\n${String(script).slice(0, 6000)}`,
        },
      ],
    });
    const text = msg.content.map((c) => ("text" in c ? c.text : "")).join("");
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const allowed = new Set<string>(CRA_CD_AREAS);
    const raw: Array<Partial<Critique>> = Array.isArray(json.critiques) ? json.critiques : [];
    const critiques: Critique[] = raw
      .filter((c) => c && c.issue && c.suggestedFix)
      .slice(0, 6)
      .map((c, i) => ({
        id: `cd-ai-${i + 1}`,
        severity: c.severity === "high" || c.severity === "medium" ? c.severity : "low",
        area: allowed.has(String(c.area)) ? String(c.area) : "Core Message",
        issue: String(c.issue).slice(0, 400),
        suggestedFix: String(c.suggestedFix).slice(0, 400),
      }));
    if (critiques.length === 0) throw new Error("Empty review");

    const hasHigh = critiques.some((c) => c.severity === "high");
    return NextResponse.json({
      critiques,
      approach: json.approach === "strategic" ? "strategic" : "tactical",
      format: String(json.format || "").slice(0, 20),
      overallVerdict: hasHigh ? "revision-required" : "approved",
      reviewerNote: String(json.reviewerNote || "").slice(0, 300),
    });
  } catch (error) {
    console.error("[cd-review]", error);
    return NextResponse.json(basicReview(script, score, brand));
  }
}
