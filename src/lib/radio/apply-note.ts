// Applies ONE note to a radio script: the rewrite behind "Apply fix" and "Apply suggestion".
// Shared so both buttons obey the same rules, above all: never invent a fact.

import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES } from "@/lib/radio/creative-principles";

const SYSTEM = `You are a senior radio copywriter. You have been given ONE note on a script. Apply that note and nothing else.

${CRA_WRITER_PRINCIPLES}

RULES FOR THE REWRITE
- Change only what the note requires. Leave every other line exactly as it is.
- Keep the layout exactly: the same line breaks, the same style of music and sound-effect cues, the same labels.
- Keep the spoken word count within three words of the original. If the note adds words, cut the same number elsewhere. Radio runs to the second.
- Keep the advertiser's name and the closing line.
- NEVER INVENT A FACT. No price, saving, percentage, date, product name, phone number, address or claim may appear unless it is already in the script. This is the one rule that outranks the note.
- If the note needs a fact the script does not contain (a real price, a normal price, a date), do the rest of the change and leave a clearly marked gap for it in square brackets, in capitals, for example: [ADVERTISER TO CONFIRM: product, normal price and sale price]. That includes the name of any product, range, model or service: if the script does not name one, do not name one, bracket it. A gap is correct. A made-up figure or name is a serious fault.
- Irish/British English, matching the script.

Return ONLY the revised script as plain text. No commentary, no quotation marks, no markdown.`;

const FACT_WORDS = /\b(hundred|thousand|million|percent|per cent|euro|euros|pound|pounds|quid|grand)\b|[€£%]/gi;

/** Numbers and money words outside the bracketed "to confirm" gaps. */
function factSignature(text: string): { digits: Set<string>; words: number } {
  const body = text.replace(/\[[^\]]*\]/g, " ");
  const digits = new Set(body.match(/\d[\d,.]*/g) ?? []);
  const words = (body.match(FACT_WORDS) ?? []).length;
  return { digits, words };
}

/** True when the rewrite contains a figure or money term the original did not. */
export function introducesFacts(original: string, revised: string): boolean {
  const before = factSignature(original);
  const after = factSignature(revised);
  for (const d of after.digits) if (!before.digits.has(d)) return true;
  return after.words > before.words;
}

/**
 * Returns the revised script, or null when no safe rewrite could be made
 * (writer unavailable, rewrite too short, or it introduced a fact twice running).
 */
export async function applyNote(script: string, note: string, brandName: string): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || !note) return null;

  const client = new Anthropic({ apiKey: key });
  const ask = async (extra: string): Promise<string> => {
    const msg = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: 1500,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Advertiser: ${brandName || "(see script)"}\n\nThe note:\n${note.slice(0, 600)}\n${extra}\nThe script:\n${script.slice(0, 6000)}`,
        },
      ],
    });
    return msg.content
      .map((c) => ("text" in c ? c.text : ""))
      .join("")
      .replace(/^```[a-z]*\n?|```$/g, "")
      .trim();
  };

  try {
    let revised = await ask("");
    if (revised && introducesFacts(script, revised)) {
      revised = await ask(
        "\nYour last attempt added a figure or money term that is not in the script. That is not allowed. Use a bracketed [ADVERTISER TO CONFIRM: ...] gap instead of any figure you do not have.\n"
      );
    }
    if (!revised || revised.length < script.length * 0.4) return null;
    if (introducesFacts(script, revised)) return null;
    return revised;
  } catch (error) {
    console.error("[apply-note]", error);
    return null;
  }
}
