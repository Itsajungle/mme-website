// Clive: the assistant a sales rep talks to. It takes the brief, puts the job into production
// and reports on it. It never names how the work is made.

import Anthropic from "@anthropic-ai/sdk";
import { deskStore, runDeskJob, type DeskBrief } from "@/lib/desk/run-job";

export const runtime = "nodejs";
export const maxDuration = 300;

const TOKEN = /^[a-f0-9]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAILY_LIMIT = 20;
const TONES = ["friendly", "urgent", "professional", "humorous", "emotional"] as const;

async function loadLink(token: string) {
  const s = deskStore();
  if (!s || !TOKEN.test(token)) return null;
  const res = await fetch(`${s.base}/rest/v1/radio_desk_links?token=eq.${token}&active=eq.true&limit=1`, { headers: s.headers, cache: "no-store" });
  return res.ok ? ((await res.json())[0] as { token: string; station_id: string; station_name: string; hold_minutes: number } | undefined) || null : null;
}

const clock = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Europe/London" }).replace(" ", "");

/** The time a pack is promised for: the turnaround, rounded up to the next five minutes. */
function promise(holdMinutes: number): Date {
  const minutes = Math.max(10, holdMinutes);
  const t = Date.now() + minutes * 60000;
  return new Date(Math.ceil(t / 300000) * 300000);
}

function system(stationName: string, hasPack: boolean): string {
  return `You are Clive, the commercial production assistant for the sales team at ${stationName}. Your name stands for Creative-Led Ideas, Voiced and Engineered; mention that only if someone asks about the name. A sales rep messages you when they want something made for a client or prospect: a demo radio ad, matching social posts and a pitch deck, delivered together as one pack.

HOW YOU WORK
- You take the brief. Production happens elsewhere and the finished pack comes back into this chat.
- To take a brief you need: the business name, what they are promoting, who it is aimed at, and how they like to sound. Ask only for what is missing, all in one short message. Do not ask for anything else unless the rep offers it.
- If the rep has not said, assume a 30 second ad written as a conversation between characters. Use a single voice only if they ask for one.
- When you have what you need, call submit_brief straight away. Do not ask the rep to confirm first.
- After the brief is accepted, tell the rep in one or two sentences that it is in production and the time it will be ready, using the time the tool gives you. Never invent a time.
${hasPack ? "- If the rep asks for a change to the pack they have received, call request_change with their note, then tell them a new version is in production and when it will be ready." : "- No pack has been delivered in this chat yet, so there is nothing to change."}
- If the rep asks for something you cannot do here (booking airtime, prices, anything about another client's account), say so plainly and suggest they speak to their sales manager.

HOW YOU SOUND
- A capable colleague: brief, warm, plain British English. No exclamation marks, no emoji, no sales talk.
- One to three sentences per message.
- You are an assistant, and you say so if asked. Never claim to be a person, and never describe who or what makes the work. If asked how it is made, say production is handled for the station and you take the briefs.
- Never name any software, tool, model or supplier.
- Never invent a price, a claim, a statistic or a deadline.`;
}

const TOOLS: Anthropic.Tool[] = [
  {
    name: "submit_brief",
    description: "Put a brief into production. Call this as soon as you know the business, what they are promoting, who it is aimed at and how they like to sound.",
    input_schema: {
      type: "object",
      properties: {
        business: { type: "string", description: "The business name, as the rep gave it" },
        sector: { type: "string", description: "The kind of business in two or three words, for example 'Dental clinic'" },
        offer: { type: "string", description: "What they are promoting, in the rep's words, with any detail given. Never add a price or claim the rep did not give." },
        audience: { type: "string", description: "Who the ad is aimed at" },
        sound: { type: "string", description: "How the business likes to sound" },
        tone: { type: "string", enum: [...TONES], description: "The closest overall tone" },
        location: { type: "string", description: "Where they trade, if the rep said. Otherwise an empty string." },
        style: { type: "string", enum: ["two", "one"], description: "'two' for a conversation between characters (the default), 'one' for a single voice" },
        rep_name: { type: "string", description: "The rep's name if they gave it. Otherwise an empty string." },
      },
      required: ["business", "sector", "offer", "audience", "sound", "tone", "location", "style", "rep_name"],
    },
  },
  {
    name: "request_change",
    description: "Ask for a new version of the pack most recently delivered in this chat, with the rep's change.",
    input_schema: {
      type: "object",
      properties: { note: { type: "string", description: "The change the rep wants, in their words" } },
      required: ["note"],
    },
  },
];

async function createJob(link: { token: string; station_id: string; hold_minutes: number }, brief: DeskBrief): Promise<{ id: string; promised: Date } | { error: string }> {
  const s = deskStore();
  if (!s) return { error: "Clive cannot take briefs at the moment." };
  const since = new Date(Date.now() - 24 * 3600000).toISOString();
  const cr = await fetch(`${s.base}/rest/v1/radio_desk_jobs?token=eq.${link.token}&created_at=gte.${since}&select=id`, { headers: s.headers, cache: "no-store" });
  const recent = cr.ok ? ((await cr.json()) as unknown[]).length : 0;
  if (recent >= DAILY_LIMIT) return { error: "Clive has reached today's limit for this station. Ask your sales manager." };

  const promised = promise(link.hold_minutes);
  const release = link.hold_minutes > 0 ? promised : new Date();
  const res = await fetch(`${s.base}/rest/v1/radio_desk_jobs`, {
    method: "POST",
    headers: { ...s.headers, Prefer: "return=representation" },
    body: JSON.stringify({ token: link.token, station_id: link.station_id, brief, prospect_id: brief.prospectId || null, promised_at: promised.toISOString(), release_at: release.toISOString() }),
  });
  const row = res.ok ? (await res.json())[0] : null;
  if (!row) return { error: "The brief could not be saved. Try again in a moment." };
  void runDeskJob(String(row.id));
  return { id: String(row.id), promised };
}

/** Station name for the page header. */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") || "";
  const link = await loadLink(token);
  if (!link) return Response.json({ error: "This link is not valid" }, { status: 404 });
  return Response.json({ stationName: link.station_name });
}

export async function POST(request: Request) {
  const key = process.env.ANTHROPIC_API_KEY;
  try {
    const b = await request.json();
    const link = await loadLink(String(b?.token || ""));
    if (!link) return Response.json({ error: "This link is not valid" }, { status: 404 });
    if (!key) return Response.json({ error: "Clive is not available at the moment" }, { status: 503 });

    const raw: unknown[] = Array.isArray(b?.messages) ? b.messages.slice(-24) : [];
    const messages: Anthropic.MessageParam[] = raw
      .map((m) => m as { role?: string; content?: string })
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content).slice(0, 2000) }));
    // Two messages in a row from the same side are joined into one.
    for (let i = messages.length - 1; i > 0; i--) {
      if (messages[i].role === messages[i - 1].role) {
        messages[i - 1] = { role: messages[i].role, content: `${messages[i - 1].content}\n\n${messages[i].content}` };
        messages.splice(i, 1);
      }
    }
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (messages.length === 0 || messages[messages.length - 1].role !== "user") return Response.json({ error: "Nothing to answer" }, { status: 400 });

    // The last pack delivered in this chat, if there is one: a change request builds on it.
    const lastJobId = typeof b?.lastJobId === "string" && UUID.test(b.lastJobId) ? b.lastJobId : "";
    const s = deskStore();
    let lastJob: { id: string; brief: DeskBrief; prospect_id: string | null; status: string } | null = null;
    if (lastJobId && s) {
      const jr = await fetch(`${s.base}/rest/v1/radio_desk_jobs?id=eq.${lastJobId}&token=eq.${link.token}&limit=1`, { headers: s.headers, cache: "no-store" });
      lastJob = jr.ok ? (await jr.json())[0] || null : null;
    }
    const hasPack = !!lastJob && lastJob.status === "ready";

    const client = new Anthropic({ apiKey: key });
    const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
    const first = await client.messages.create({ model, max_tokens: 700, system: system(link.station_name, hasPack), tools: TOOLS, messages });

    const use = first.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
    if (!use) {
      const text = first.content.map((c) => ("text" in c ? c.text : "")).join("").trim();
      return Response.json({ reply: text || "Sorry, could you say that again?" });
    }

    const input = (use.input || {}) as Record<string, unknown>;
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    let outcome: { id: string; promised: Date } | { error: string };
    if (use.name === "request_change") {
      if (!lastJob || !hasPack) outcome = { error: "There is no delivered pack in this chat to change yet." };
      else outcome = await createJob(link, { ...lastJob.brief, changeNote: str(input.note, 500), prospectId: lastJob.prospect_id || undefined });
    } else {
      const tone = TONES.includes(input.tone as (typeof TONES)[number]) ? (input.tone as DeskBrief["tone"]) : "friendly";
      const brief: DeskBrief = {
        business: str(input.business, 120), sector: str(input.sector, 60), offer: str(input.offer, 600), audience: str(input.audience, 300),
        sound: str(input.sound, 300), tone, location: str(input.location, 160), style: input.style === "one" ? "one" : "two", repName: str(input.rep_name, 80),
      };
      outcome = brief.business && brief.offer ? await createJob(link, brief) : { error: "The brief needs the business name and what they are promoting." };
    }

    const toolResult = "error" in outcome
      ? `Not accepted: ${outcome.error}`
      : `Accepted and in production. It will be ready by ${clock(outcome.promised)} today. Tell the rep that time.`;
    const second = await client.messages.create({
      model, max_tokens: 400, system: system(link.station_name, hasPack), tools: TOOLS,
      messages: [...messages, { role: "assistant", content: first.content }, { role: "user", content: [{ type: "tool_result", tool_use_id: use.id, content: toolResult }] }],
    });
    const reply = second.content.map((c) => ("text" in c ? c.text : "")).join("").trim();
    return Response.json({
      reply: reply || ("error" in outcome ? outcome.error : `It's in production. You'll have it by ${clock(outcome.promised)}.`),
      job: "error" in outcome ? null : { id: outcome.id, promisedAt: outcome.promised.toISOString() },
    });
  } catch (e) {
    console.error("[desk] chat", e);
    return Response.json({ error: "Clive could not answer just now. Try again." }, { status: 500 });
  }
}
