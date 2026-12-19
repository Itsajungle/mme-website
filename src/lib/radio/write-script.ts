// The book-driven radio script writer. Shared by the script API route and the sales demo builder.
import Anthropic from "@anthropic-ai/sdk";
import { CRA_WRITER_PRINCIPLES } from "@/lib/radio/creative-principles";
import { loadStationProfile, stationBrief } from "@/lib/radio/station-profile";

const WORD_TARGETS: Record<string, { min: number; max: number; label: string }> = {
  "15": { min: 35, max: 40, label: "15-second stinger" },
  "30": { min: 70, max: 80, label: "30-second spot" },
  "60": { min: 140, max: 160, label: "60-second feature" },
};

const CONVERSATION_TARGETS: Record<string, { min: number; max: number; label: string }> = {
  "15": { min: 22, max: 27, label: "15-second stinger" },
  "30": { min: 48, max: 56, label: "30-second spot" },
  "60": { min: 104, max: 116, label: "60-second feature" },
};

const SYSTEM_PROMPT = `You are a senior radio copywriter specialising in UK and Irish broadcast advertising. You create broadcast-ready radio scripts that comply with Ofcom Broadcasting Code, ASA/CAP regulations, and BCAP standards.

CRITICAL — WORD COUNT DISCIPLINE:
You MUST hit the exact word count target given. Speaking rate is 2.5 words per second for natural radio delivery.
- 15-second ad: 35–40 words of spoken copy (voice lines only)
- 30-second ad: 70–80 words of spoken copy (voice lines only)
- 60-second ad: 140–160 words of spoken copy (voice lines only)
Count ONLY the spoken words (voice lines). Music cues, SFX cues, and production directions are NOT counted.

${CRA_WRITER_PRINCIPLES}

HOW TO WRITE THIS SCRIPT
1. Read the brief and decide: strategic or tactical, and which format. A promotion, sale, event or deadline in the brief means tactical. No offer in the brief means strategic: do not invent one.
2. Write the core message as one sentence before anything else. Every line must serve it.
3. Open on a sound or a line that puts the listener in a picture inside the first three seconds. Let the music and sound effects carry the setting, the mood and anything else they can say, and keep the voice for what only words can do.
4. Tactical: one offer, proved in real money where the brief gives the figures, and one thing to do. Strategic: no prices, no offer, no instructions. Leave a feeling.
5. When the brief gives an occasion or moment (the weather, a match, a local event, the time of year), use it as the way in. It is what makes the ad sound as if it was made today, for this town.
6. Never invent prices, discounts, dates, awards, opening hours or claims that are not in the brief.
7. Music and sound-effect directions must be specific enough to produce: instruments, tempo and mood for music, the exact sound for effects. Choose music for what the brand stands for.
8. End on the logo line. It is the sonic strapline.
9. Every voice line is SPOKEN and is read aloud exactly as written. Never mark a line as sung and never put a stage direction, bracket or label inside the voice text. If the brief asks for a jingle, write the spoken ad that would sit around one and say in voiceDirection that a sung jingle should be made separately.

COMPLIANCE (UK/Irish broadcast):
- No speed/acceleration claims
- Finance: MUST include representative APR, total amount payable, deposit
- "From £X/month" needs representative example
- Safety claims must be substantiated
- Environmental claims must be specific and verifiable
- No misleading availability claims ("limited stock" only if genuinely limited)
- The advertiser's name must be clearly heard. Give the location in terms a listener can picture (a landmark, a town). Give a contact method only when it is the call to action, and prefer a simple web address to a phone number

STYLE:
- Write in natural, conversational Irish/British English
- Use warm, authentic phrasing — not American ad-speak
- The logo line provided MUST appear at the END of the voice copy, exactly as given

OUTPUT FORMAT:
Return ONLY valid JSON with this structure:
{
  "segments": [
    { "type": "music", "direction": "[MUSIC BED: description — Xs]" },
    { "type": "voice", "text": "The spoken copy here." },
    { "type": "sfx", "direction": "[SFX: description — Xs]" },
    { "type": "voice", "text": "More spoken copy." },
    { "type": "music", "direction": "[MUSIC: resolve — Xs]" }
  ],
  "wordCount": 75,
  "estimatedDuration": 30,
  "approach": "strategic or tactical",
  "format": "scenario, announcer, testimonial, jingle or concept",
  "coreMessage": "the one thought, in one sentence",
  "voiceDirection": "who to cast and how the read should feel, one or two sentences"
}

Rules for segments:
- "voice" segments have "text" (the spoken words) — these are what get counted
- "music" and "sfx" segments have "direction" (production cue) — NOT counted in word count
- wordCount must be the EXACT count of words across all voice segments
- estimatedDuration = wordCount / 2.5 + total non-voice segment durations`;

const CONVERSATION_BRIEF = `VOICES: A CONVERSATION. Write this as a scenario played by two characters. A third voice, ANNOUNCER, may close the ad with the offer and the logo line.
- Give each character a short first name in capitals. Every voice segment carries "speaker" (that name, or "ANNOUNCER").
- A voice segment may carry "delivery": two or three words on how that line is said, for example "sighing", "laughing", "whispering, conspiratorial", "deadpan". Never put the delivery inside "text".
- It must sound like two real people talking: short turns, an interruption, a half-finished sentence, the small human noises written as words ("Mm.", "Oh!", "Ha!"). People who know each other do not recite product facts at one another. The characters play the situation. ANNOUNCER, or one character turning to the listener, carries the brand, the offer and the thing to do.
- Humour helps when the brand is the hero of the joke and never the butt of it.
- Keep each voice segment to one speaker's turn. No turn longer than about 25 words unless it is ANNOUNCER.
- A conversation is spoken more slowly than a single read. The word count target given below REPLACES the one in your instructions.
- The JSON MUST include a top-level "cast" array, placed BEFORE "segments": [{ "name": "SARAH", "gender": "female or male", "age": "30s", "character": "one line on who they are and how they sound" }], one entry per speaker, ANNOUNCER included if used. Three speakers at most.
- "format" is "scenario". The word count covers every speaker together.
`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WriterResult = { status: number; data: any };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function writeRadioScript(body: Record<string, any>): Promise<WriterResult> {
  try {
    const {
      promotion,
      duration,
      tone,
      triggerType,
      brandName,
      businessType,
      locations,
      logoLine,
      market,
      voices,
      stationId,
      closingIdentSeconds,
    } = body;

    const durationStr = String(duration).replace("s", "");
    // A played scene runs slower than a single read: pauses, reactions, turn-taking.
    const baseTarget = (voices === "two" ? CONVERSATION_TARGETS : WORD_TARGETS)[durationStr];
    if (!baseTarget) {
      return { status: 400, data: { error: "Invalid duration. Use 15, 30, or 60." } };
    }
    // 19 Dec 2026: when the ad closes on the brand's own ident, the words must leave room for it inside the slot.
    const identSeconds = Math.min(8, Math.max(0, Number(closingIdentSeconds) || 0));
    // Measured 19 Dec: a single read runs at about 2.8 words a second, a played scene at about 2.5.
    // The voice has the slot, less a short lead-in, the ident and the join.
    const speakFor = Number(durationStr) - identSeconds - 1.7;
    const most = Math.max(12, Math.round(speakFor * (voices === "two" ? 2.5 : 2.8)));
    const target = identSeconds ? { min: Math.max(8, most - 5), max: most, label: baseTarget.label } : baseTarget;

    const locationText = locations?.length
      ? locations.map((l: { name: string; address: string }) => `${l.name}, ${l.address}`).join("; ")
      : "";

    // What the station has said about itself: its area, its places and its listeners.
    const station = stationId ? stationBrief(await loadStationProfile(String(stationId))) : "";

    const userPrompt = `Write a ${target.label} radio ad script.

BRAND: ${brandName}
BUSINESS TYPE: ${businessType || "general"}
LOCATION(S): ${locationText || "not specified"}
${identSeconds ? `CLOSING IDENT: the ad ends on the brand's own sung ident (${Math.round(identSeconds)} seconds), which sings the brand name. Do NOT write a logo line and do not end on the spoken brand name: say the name in the body, and let the last spoken line lead into the ident. Do not write a closing music cue.` : `LOGO LINE (must appear at end of voice copy): "${logoLine || brandName}"`}
PROMOTION/OFFER: ${promotion}
TRIGGER/OCCASION: ${triggerType || "general"}
TONE: ${tone || "friendly"}
MARKET: ${market === "uk" ? "United Kingdom. British English, pounds sterling, British references. No Irish idiom or spellings of place." : market === "ie" ? "Ireland. Irish English, euro." : "Ireland or the UK, as the brief implies."}

${station ? `\nTHE STATION THIS AD AIRS ON. Use it to choose local references and to pitch the tone at the people listening. Never name the station in the ad and never quote audience figures.\n${station}\n` : ""}
${voices === "two" ? CONVERSATION_BRIEF : ""}
SOUND EFFECTS (these rules replace any earlier guidance on effects). Peter Stone's rule: every sound must truly reflect this brand, product or service and the scene this script plays out.
- Never a generic whoosh, chime, ding, sting, swoosh or transition. Never a sound that merely suggests a mood.
- AMBIENCE: when the ad happens somewhere, you may set ONE ambience that runs quietly under the whole ad (a bar: glasses clinking and a background of chatter and laughter; a match: the crowd; a harbour: gulls and water; a kitchen; a garage). Write it as the FIRST segment: { "type": "sfx", "direction": "[AMBIENCE: exactly what is heard — under throughout]" }.
- SPOT EFFECT: you may use ONE spot effect, only at the very start before the first word, and only if the opening line depends on it: { "type": "sfx", "direction": "[SFX: exactly what is heard — 2s]" }. No effects in the middle or at the end of the ad.
- An ambience or effect never contains music, singing or instruments: music is the music cue's job, and two pieces of music fight. For a live-music venue, put the band in the music cue and the room (chatter, glasses) in the ambience.
- Describe the sound itself in plain words: what makes it and where ("a pint glass set down on a wooden bar"), so it can be matched from a sound library. One sound per cue.
- If no sound truly belongs, use none. A clean voice over music is better than a wrong effect.
- Write at most one music cue, at the start.

WORD COUNT TARGET: ${target.min}–${target.max} words of spoken copy (voice segments only).
This is a ${durationStr}-second ad. You MUST land within ${target.min}–${target.max} words. Count carefully before responding.`;

    const client = new Anthropic();

    const response = await client.messages.create({
      model: (process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6"),
      max_tokens: 1800,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
    });

    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { status: 502, data: { error: "AI did not return valid JSON" } };
    }

    const result = JSON.parse(jsonMatch[0]);
    const { segments, wordCount } = result;

    // Validate word count — re-prompt once if out of range
    if (wordCount < target.min || wordCount > target.max) {
      const retryPrompt = `Your script had ${wordCount} words but the target is ${target.min}–${target.max} words. ${
        wordCount < target.min
          ? "Add more detail, description, or expand the offer."
          : "Cut unnecessary words. Be more concise."
      } Return the corrected script in the same JSON format. Count words carefully.`;

      const retryResponse = await client.messages.create({
        model: (process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6"),
        max_tokens: 1800,
        system: SYSTEM_PROMPT,
        messages: [
          { role: "user", content: userPrompt },
          { role: "assistant", content: text },
          { role: "user", content: retryPrompt },
        ],
      });

      const retryText = retryResponse.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");

      const retryMatch = retryText.match(/\{[\s\S]*\}/);
      if (retryMatch) {
        const retryResult = JSON.parse(retryMatch[0]);
        return { status: 200, data: retryResult };
      }
    }

    return { status: 200, data: result };
  } catch (err) {
    console.error("[generate-script] Error:", err);
    const message = err instanceof Error ? err.message : "Script generation failed";
    return { status: 500, data: { error: message } };
  }
}
