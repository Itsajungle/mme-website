import { generateDialogue } from "@/lib/audio-engine/elevenlabs-engine";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Voice a conversation between two or more voices as one performed take. */
export async function POST(request: Request) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey || apiKey.startsWith("sk_your_")) {
    return Response.json({ error: "Audio engine not configured" }, { status: 503 });
  }

  try {
    const body = await request.json();
    const raw: unknown[] = Array.isArray(body?.lines) ? body.lines : [];
    const lines = raw
      .map((l) => {
        const o = (l ?? {}) as { text?: unknown; voiceId?: unknown };
        return { text: String(o.text ?? "").trim(), voiceId: String(o.voiceId ?? "").trim() };
      })
      .filter((l) => l.text && l.voiceId);

    if (lines.length < 2) {
      return Response.json({ error: "A conversation needs at least two lines" }, { status: 400 });
    }
    if (lines.length > 40) {
      return Response.json({ error: "Too many lines (40 at most)" }, { status: 400 });
    }
    const chars = lines.reduce((n, l) => n + l.text.length, 0);
    if (chars > 2000) {
      return Response.json({ error: "The conversation is too long to voice in one take (2,000 characters at most)" }, { status: 400 });
    }

    const stability = typeof body?.settings?.stability === "number" ? body.settings.stability : undefined;
    const result = await generateDialogue(lines, { stability });
    return Response.json(result);
  } catch (error) {
    console.error("[dialogue-generate]", error);
    return Response.json(
      { error: "Conversation voicing failed", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
