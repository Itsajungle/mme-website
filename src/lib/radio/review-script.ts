// The book-driven script review, shared by the creative director screen and the sales demo ads.
import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES, CRA_CD_AREAS } from "@/lib/radio/creative-principles";

export interface Critique {
  id: string;
  severity: "high" | "medium" | "low";
  area: string;
  issue: string;
  suggestedFix: string;
}

export interface ScriptReview {
  critiques: Critique[];
  approach: "strategic" | "tactical";
  format: string;
  overallVerdict: "approved" | "revision-required";
  reviewerNote: string;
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

/** Review a script against the house rules. Returns null when the reviewer cannot be reached. */
export async function reviewScript(script: string, brand: string): Promise<ScriptReview | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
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
    return {
      critiques,
      approach: json.approach === "strategic" ? "strategic" : "tactical",
      format: String(json.format || "").slice(0, 20),
      overallVerdict: hasHigh ? "revision-required" : "approved",
      reviewerNote: String(json.reviewerNote || "").slice(0, 300),
    };
  } catch (error) {
    console.error("[review-script]", error);
    return null;
  }
}

/**
 * A score out of 100 taken from the review itself: every fault the reviewer found costs marks,
 * weighted by how serious it is. No review means no score (0), never a made-up one.
 */
export function scoreFromReview(review: ScriptReview | null): { score: number; reason: string } {
  if (!review) return { score: 0, reason: "The script could not be reviewed this time, so it has no score." };
  const cost = { high: 22, medium: 9, low: 3 } as const;
  const lost = review.critiques.reduce((n, c) => n + cost[c.severity], 0);
  const score = Math.max(20, Math.min(100, 100 - lost));
  const counts = (["high", "medium", "low"] as const)
    .map((s) => [review.critiques.filter((c) => c.severity === s).length, s] as const)
    .filter(([n]) => n > 0)
    .map(([n, s]) => `${n} ${s === "high" ? "serious" : s === "medium" ? "moderate" : "minor"}`);
  const note = review.reviewerNote || (review.overallVerdict === "approved" ? "Sound script." : "Needs another pass.");
  return { score, reason: `${note} (${counts.join(", ")} ${review.critiques.length === 1 ? "note" : "notes"})` };
}
