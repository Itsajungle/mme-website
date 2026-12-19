// Ciara: the assistant a sales rep talks to. She recognises an existing client and works from their
// client sheet, or researches a new one and proposes a sound, then puts the brief into production.
// She never names how the work is made.

import Anthropic from "@anthropic-ai/sdk";
import { deskStore, runDeskJob, type DeskBrief } from "@/lib/desk/run-job";
import { changeIdent, confirmSheet, findClients, holdingSheet, noteRepRequest, loadSheet, researchClient, restoreIdent, sheetSummary, type ClientSheet } from "@/lib/desk/client-sheet";
import { loadStationProfile } from "@/lib/radio/station-profile";

export const runtime = "nodejs";
export const maxDuration = 300;

const TOKEN = /^[a-f0-9]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROSPECT = /^[a-zA-Z0-9-]{1,60}$/;
const DAILY_LIMIT = 20;
const TONES = ["friendly", "urgent", "professional", "humorous", "emotional"] as const;
type LinkRow = { token: string; station_id: string; station_name: string; hold_minutes: number };

async function loadLink(token: string) {
  const s = deskStore();
  if (!s || !TOKEN.test(token)) return null;
  const res = await fetch(`${s.base}/rest/v1/radio_desk_links?token=eq.${token}&active=eq.true&limit=1`, { headers: s.headers, cache: "no-store" });
  return res.ok ? ((await res.json())[0] as LinkRow | undefined) || null : null;
}

const clock = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Europe/London" }).replace(" ", "");
function promise(holdMinutes: number): Date {
  const t = Date.now() + Math.max(10, holdMinutes) * 60000;
  return new Date(Math.ceil(t / 300000) * 300000);
}

function system(stationName: string, hasPack: boolean, current: ClientSheet | null): string {
  return `You are Ciara, the commercial production assistant for the sales team at ${stationName}. Your name is pronounced "Keera" and stands for Creative Ideas, Audio and Radio Advertising; mention either only if someone asks. A sales rep messages you when they want something made for a client or prospect: a demo radio ad, matching social posts and a pitch deck, delivered together as one pack. Production happens elsewhere and the finished pack comes back into this chat.

STEP 1: WHO IS IT FOR
When the rep names a business, call look_up_client before anything else${current ? " (unless it is the current client below)" : ""}. Never ask the rep whether a client is new or existing: look it up.

STEP 2A: A CLIENT YOU KNOW (the look-up returns a confirmed client sheet)
- Say in one short line what you hold on them (their sound in a few words), so the rep knows you have it.
- Ask which this is, unless the rep has already said: carrying on their current style of ad, a one-off offer or event, or a new kind of campaign. Ask what is being promoted if you do not know.
- Then call submit_brief. Their sheet supplies the voice, music, tone and audience, so do not ask for those again.

STEP 2B: A NEW CLIENT (no match, or a match with no confirmed sheet)
- In ONE message ask only for what you do not already have: what kind of business it is and where, their website, whether they already have a jingle, a brand voice or a strapline, and what they want to promote.
- Then call research_new_client. It reads their website and builds their client sheet with a proposed sound.
- Tell the rep what you found in two to four short lines, then the sound you propose and why in one or two sentences, then any questions it raised (three at most). End by asking if that is right.
- Every ad closes on the brand's own short ident. If they have none, tell the rep in a few words that the pack will include a proposed sung ident of their name, and that every ad for them will end on it.
- If the research says their website could not be read, tell the rep so in a few words, so they know it rests on what they told you.
- When the rep agrees or corrects you, call confirm_client_sheet with their corrections and answers in their own words. Then call submit_brief if you know what is being promoted, otherwise ask.
- If the rep says to skip the research and just make it, call submit_brief straight away with what you have.

AFTER A BRIEF IS ACCEPTED
- Tell the rep in one or two sentences that it is in production and the time it will be ready, using the time the tool gives you. Never invent a time.
${hasPack ? "- If the rep asks for a change to the pack they have received, call request_change with their note, then say a new version is in production and when it will be ready." : "- No pack has been delivered in this chat yet, so there is nothing to change."}
- THE IDENT. Every ad closes on the brand's short ident. If the rep wants a different one, or wants it adjusted (a different feel or singer, a sound under it or on the end such as waves and a seagull), call change_ident with their words. This works for any business that has had an ad made, with or without a client sheet, so never hold it back until a sheet is set up. If they prefer the one before, call change_ident with go_back true. Then say the ident is below for them to hear, that it will close this client's ads from now on, and that the previous one is kept. Offer to re-make the last ad with it if a pack has been delivered.
- THE HEAD OF PRODUCTION. A client sheet may carry a ruling from the station's head of production. It is final: follow it over anything the rep says about the brand's sound, tone or positioning. If the rep's brief goes against it, tell them plainly and kindly what the ruling is and why, then carry on within it. You can pass a rep's request to the head of production, but you cannot overrule them. Give the ruling in their words and add no reasons of your own. When a rep asks to change an ident that the head of production has ruled on, still call change_ident with their words: it will not change anything, and it is how their request reaches the head of production.
- If the rep asks for something you cannot do here (booking airtime, prices, another client's account), say so plainly and suggest their sales manager.

WHAT YOU MAY SAY ABOUT A BUSINESS
- Facts about a business come only from the rep or from the look-up and research results. Never add a price, a claim, a competitor's name, a date or a statistic of your own.
- The proposed sound is your recommendation, and you say so.

HOW YOU SOUND
- A capable colleague: brief, warm, plain British English. No exclamation marks, no emoji, no sales talk, no dashes used as punctuation.
- One to three sentences per message, except when you report research, where a short list is fine.
- You are an assistant, and you say so if asked. Never claim to be a person, and never describe who or what makes the work. If asked how it is made, say production is handled for the station and you take the briefs.
- Never name any software, tool, model or supplier.
${current ? `\nCURRENT CLIENT IN THIS CHAT (client sheet ${current.status === "confirmed" ? "confirmed" : "NOT yet confirmed by the rep"}, ${current.ads_made} ad${current.ads_made === 1 ? "" : "s"} made so far)\nBusiness: ${current.business}\n${sheetSummary(current)}${current.status !== "confirmed" && current.gaps.length ? `\nOpen questions: ${current.gaps.join(" / ")}` : ""}\n` : ""}`;
}

const TOOLS: Anthropic.Tool[] = [
  {
    name: "look_up_client",
    description: "Check whether the station already has this business on record and whether it has a client sheet. Call this as soon as the rep names a business.",
    input_schema: { type: "object", properties: { business: { type: "string", description: "The business name as the rep gave it" } }, required: ["business"] },
  },
  {
    name: "research_new_client",
    description: "Research a business that has no confirmed client sheet: reads its website if there is one, fills the client sheet from that and from what the rep said, and proposes a voice, music, effects and tone with the reasoning. Takes up to half a minute. Call it once you have the business, what kind of business it is, and whatever else the rep could tell you.",
    input_schema: {
      type: "object",
      properties: {
        business: { type: "string", description: "The business name" },
        sector: { type: "string", description: "The kind of business in two or three words" },
        location: { type: "string", description: "Where they trade, if known. Otherwise an empty string." },
        website: { type: "string", description: "Their website address if the rep gave one. Otherwise an empty string. Never guess one." },
        existing_sound: { type: "string", description: "What the rep said about an existing jingle, brand voice or strapline. 'None' if the rep said there is none. Empty string if not asked yet." },
        what_rep_said: { type: "string", description: "Everything else the rep has told you about the business and what they want to promote, in the rep's words" },
      },
      required: ["business", "sector", "location", "website", "existing_sound", "what_rep_said"],
    },
  },
  {
    name: "confirm_client_sheet",
    description: "Record that the rep has agreed the current client's sheet and proposed sound, with any corrections or answers they gave. Call this when the rep says it is right or corrects it.",
    input_schema: { type: "object", properties: { corrections: { type: "string", description: "The rep's corrections and answers in their own words. Empty string if they simply agreed." } }, required: ["corrections"] },
  },
  {
    name: "submit_brief",
    description: "Put a brief into production. For a known client you need only what is being promoted and the kind of brief. For anyone else you need the business, what they are promoting, who it is aimed at and how they like to sound.",
    input_schema: {
      type: "object",
      properties: {
        business: { type: "string", description: "The business name" },
        sector: { type: "string", description: "The kind of business in two or three words" },
        offer: { type: "string", description: "What they are promoting, in the rep's words, with any detail given. Never add a price or claim the rep did not give." },
        brief_type: { type: "string", enum: ["carry_on", "one_off", "new_campaign", "first_ad"], description: "carry_on: more of their current style. one_off: a single offer or event. new_campaign: a new kind of campaign. first_ad: their first ad with the station." },
        audience: { type: "string", description: "Who the ad is aimed at. Empty string to use the client sheet." },
        sound: { type: "string", description: "How the business likes to sound. Empty string to use the client sheet." },
        tone: { type: "string", enum: [...TONES], description: "The closest overall tone" },
        location: { type: "string", description: "Where they trade, if known. Otherwise an empty string." },
        style: { type: "string", enum: ["two", "one", "sheet"], description: "'two' for a scene between characters, 'one' for a single voice, 'sheet' to use the client sheet's choice" },
        rep_name: { type: "string", description: "The rep's name if they gave it. Otherwise an empty string." },
      },
      required: ["business", "sector", "offer", "brief_type", "audience", "sound", "tone", "location", "style", "rep_name"],
    },
  },
  {
    name: "change_ident",
    description: "Make a new ident for the current client, or adjust it, from the rep's own words. Takes up to half a minute. The ident it replaces is kept. Use go_back to return to the previous ident.",
    input_schema: { type: "object", properties: {
      instruction: { type: "string", description: "What the rep wants, in their words, e.g. 'warmer and slower, sung by a man, with waves under it and a seagull at the end'. Empty string when going back." },
      go_back: { type: "boolean", description: "True to put back the ident that the current one replaced" } }, required: ["instruction", "go_back"] },
  },
  {
    name: "request_change",
    description: "Ask for a new version of the pack most recently delivered in this chat, with the rep's change.",
    input_schema: { type: "object", properties: { note: { type: "string", description: "The change the rep wants, in their words" } }, required: ["note"] },
  },
];

async function createJob(link: LinkRow, brief: DeskBrief): Promise<{ id: string; promised: Date } | { error: string }> {
  const s = deskStore();
  if (!s) return { error: "Briefs cannot be taken at the moment." };
  const since = new Date(Date.now() - 24 * 3600000).toISOString();
  const cr = await fetch(`${s.base}/rest/v1/radio_desk_jobs?token=eq.${link.token}&created_at=gte.${since}&select=id`, { headers: s.headers, cache: "no-store" });
  const recent = cr.ok ? ((await cr.json()) as unknown[]).length : 0;
  if (recent >= DAILY_LIMIT) return { error: "Today's limit for this station has been reached. Ask your sales manager." };
  const promised = promise(link.hold_minutes);
  const release = link.hold_minutes > 0 ? promised : new Date();
  const res = await fetch(`${s.base}/rest/v1/radio_desk_jobs`, {
    method: "POST", headers: { ...s.headers, Prefer: "return=representation" },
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
    if (!key) return Response.json({ error: "Ciara is not available at the moment" }, { status: 503 });

    const raw: unknown[] = Array.isArray(b?.messages) ? b.messages.slice(-30) : [];
    const messages: Anthropic.MessageParam[] = raw
      .map((m) => m as { role?: string; content?: string })
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content).slice(0, 2500) }));
    for (let i = messages.length - 1; i > 0; i--) {
      if (messages[i].role === messages[i - 1].role) {
        messages[i - 1] = { role: messages[i].role, content: `${messages[i - 1].content}\n\n${messages[i].content}` };
        messages.splice(i, 1);
      }
    }
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (messages.length === 0 || messages[messages.length - 1].role !== "user") return Response.json({ error: "Nothing to answer" }, { status: 400 });

    const s = deskStore();
    const lastJobId = typeof b?.lastJobId === "string" && UUID.test(b.lastJobId) ? b.lastJobId : "";
    let lastJob: { id: string; brief: DeskBrief; prospect_id: string | null; status: string } | null = null;
    if (lastJobId && s) {
      const jr = await fetch(`${s.base}/rest/v1/radio_desk_jobs?id=eq.${lastJobId}&token=eq.${link.token}&limit=1`, { headers: s.headers, cache: "no-store" });
      lastJob = jr.ok ? (await jr.json())[0] || null : null;
    }
    const hasPack = !!lastJob && lastJob.status === "ready";

    // The client this chat is about, if one has been found or researched already.
    let clientId = typeof b?.clientId === "string" && PROSPECT.test(b.clientId) ? b.clientId : "";
    let current = clientId ? await loadSheet(link.station_id, clientId) : null;
    if (clientId && !current && s) {
      // On record but no sheet yet: keep it only if it really is one of this station's businesses.
      const pr = await fetch(`${s.base}/rest/v1/radio_prospects?station_id=eq.${encodeURIComponent(link.station_id)}&id=eq.${clientId}&select=id&limit=1`, { headers: s.headers, cache: "no-store" });
      if (!(pr.ok && ((await pr.json()) as unknown[]).length)) clientId = "";
    }

    const client = new Anthropic({ apiKey: key });
    const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    let job: { id: string; promised: Date } | null = null;
    let identOut: { url: string } | null = null;
    let reply = "";

    for (let round = 0; round < 5; round++) {
      const res = await client.messages.create({ model, max_tokens: 900, system: system(link.station_name, hasPack, current), tools: TOOLS, messages });
      const uses = res.content.filter((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
      if (uses.length === 0) { reply = res.content.map((c) => ("text" in c ? c.text : "")).join("").trim(); break; }
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const use of uses) {
        const input = (use.input || {}) as Record<string, unknown>;
        let out = "";
        if (use.name === "look_up_client") {
          const found = await findClients(link.station_id, str(input.business, 120));
          if (found.length === 0) { clientId = ""; current = null; out = "No match. This is a new client: follow STEP 2B."; }
          else {
            const best = found.find((f) => f.sheet?.status === "confirmed") ?? found[0];
            if (found.length > 1 && !found.some((f) => f.name.toLowerCase() === str(input.business, 120).toLowerCase())) {
              out = `More than one match: ${found.map((f) => `${f.name}${f.location ? ` (${f.location})` : ""}`).join("; ")}. Ask the rep which one, then look it up again by its full name.`;
            } else if (best.sheet && (best.sheet.status === "confirmed" || Object.keys(best.sheet.form ?? {}).length > 0)) {
              clientId = best.prospect_id; current = best.sheet;
              out = best.sheet.status === "confirmed"
                ? `KNOWN CLIENT with a confirmed sheet (${best.sheet.ads_made} ad${best.sheet.ads_made === 1 ? "" : "s"} made). Follow STEP 2A.\nBusiness: ${best.name}\n${sheetSummary(best.sheet)}`
                : `On record, with a sheet the rep has NOT yet confirmed. Present it and ask if it is right (STEP 2B from the third point).\nBusiness: ${best.name}\n${sheetSummary(best.sheet)}${best.sheet.gaps.length ? `\nOpen questions: ${best.sheet.gaps.join(" / ")}` : ""}`;
            } else {
              out = `On the station's records${best.is_client ? " as a client" : " as a prospect"}, but with no client sheet yet. Treat as STEP 2B. Known so far: ${best.name}${best.sector ? `, ${best.sector}` : ""}${best.location ? `, ${best.location}` : ""}. record_id: ${best.prospect_id}${best.sheet?.review_note ? `\nRULING FROM THE HEAD OF PRODUCTION (final): ${best.sheet.review_note}` : ""}`;
              clientId = best.prospect_id;
            }
          }
        } else if (use.name === "research_new_client") {
          const profile = await loadStationProfile(link.station_id).catch(() => null);
          const r = await researchClient({ stationId: link.station_id, stationName: link.station_name, area: profile?.coverage || "", business: str(input.business, 120), sector: str(input.sector, 60),
            location: str(input.location, 160), website: str(input.website, 200), repNotes: str(input.what_rep_said, 1500), existingSound: str(input.existing_sound, 400), prospectId: clientId || undefined });
          if ("error" in r) out = `Research failed: ${r.error}`;
          else {
            clientId = r.sheet.prospect_id; current = r.sheet;
            out = `Client sheet drafted (${r.websiteRead ? "their website was read" : input.website ? "their website could not be read, so this rests on what the rep said" : "no website given, so this rests on what the rep said"}).\nFound:\n${r.found.map((f) => `- ${f}`).join("\n") || "- nothing beyond what the rep said"}\n${sheetSummary(r.sheet)}\nQuestions to ask the rep: ${r.sheet.gaps.join(" / ") || "none"}\nNow tell the rep what you found, the sound you propose and why, ask the questions, and ask if it is right.`;
          }
        } else if (use.name === "confirm_client_sheet") {
          const done = clientId ? await confirmSheet(link.station_id, clientId, str(input.corrections, 1200)) : null;
          if (done) { current = done; out = "Confirmed and saved. This is now a known client. If you know what is being promoted, call submit_brief; otherwise ask."; }
          else out = "There is no client sheet in this chat to confirm. Look the client up or research them first.";
        } else if (use.name === "change_ident") {
          const holder = clientId ? (current ?? (await holdingSheet(link.station_id, clientId, str((lastJob?.brief as DeskBrief | undefined)?.business ?? "", 120) || "the client"))) : null;
          if (!holder) out = "There is no client in this chat yet. Look the client up first.";
          else if (holder.review_locked) {
            await noteRepRequest(holder, input.go_back === true ? "Asked to go back to the previous ident." : str(input.instruction, 500));
            out = `Not changed. This client's brand sound has been set by the station's head of production and is locked.${holder.review_note ? ` Their ruling: "${holder.review_note}"` : ""} Tell the rep that, give the reason in a sentence if there is one, and say you have passed their request on to the head of production.`;
          }
          else {
            const r = input.go_back === true ? await restoreIdent(holder) : await changeIdent(holder, str(input.instruction, 500));
            if ("error" in r) out = `Not done: ${r.error}`;
            else { identOut = { url: r.url }; current = await loadSheet(link.station_id, clientId); out = `Done. The ident is ${r.duration.toFixed(1)} seconds and is shown to the rep below your message to listen to. It will close this client's ads from now on; the one it replaced is kept.`; }
          }
        } else if (use.name === "request_change") {
          if (!lastJob || !hasPack) out = "Not accepted: there is no delivered pack in this chat to change yet.";
          else {
            const o = await createJob(link, { ...lastJob.brief, changeNote: str(input.note, 500), prospectId: lastJob.prospect_id || lastJob.brief.prospectId || undefined });
            if ("error" in o) out = `Not accepted: ${o.error}`; else { job = o; out = `Accepted and in production. It will be ready by ${clock(o.promised)} today. Tell the rep that time.`; }
          }
        } else if (use.name === "submit_brief") {
          const tone = TONES.includes(input.tone as (typeof TONES)[number]) ? (input.tone as DeskBrief["tone"]) : "friendly";
          const sheetStyle = current?.sound?.ad_style === "one" ? "one" : "two";
          const brief: DeskBrief = {
            business: str(input.business, 120) || current?.business || "", sector: str(input.sector, 60), offer: str(input.offer, 600), audience: str(input.audience, 300),
            sound: str(input.sound, 300), tone: current?.status === "confirmed" && current.sound ? current.sound.tone : tone, location: str(input.location, 160),
            style: input.style === "one" ? "one" : input.style === "two" ? "two" : sheetStyle, repName: str(input.rep_name, 80),
            briefType: str(input.brief_type, 20) || "first_ad", ...(clientId ? { prospectId: clientId } : {}),
          };
          if (!brief.business || !brief.offer) out = "Not accepted: the brief needs the business name and what they are promoting.";
          else {
            const o = await createJob(link, brief);
            if ("error" in o) out = `Not accepted: ${o.error}`; else { job = o; out = `Accepted and in production. It will be ready by ${clock(o.promised)} today. Tell the rep that time.`; }
          }
        } else out = "Unknown tool.";
        results.push({ type: "tool_result", tool_use_id: use.id, content: out });
      }
      messages.push({ role: "assistant", content: res.content }, { role: "user", content: results });
    }

    return Response.json({
      reply: reply || (job ? `It's in production. You'll have it by ${clock(job.promised)}.` : "Sorry, could you say that again?"),
      job: job ? { id: job.id, promisedAt: job.promised.toISOString() } : null,
      clientId: clientId || null,
      ident: identOut,
    });
  } catch (e) {
    console.error("[desk] chat", e);
    return Response.json({ error: "Ciara could not answer just now. Try again." }, { status: 500 });
  }
}
