import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import { join } from "path";
import { isKept, keepAudio, restoreAudio, storeEnabled } from "@/lib/audio-engine/store";

const AUDIO_DIR = "/tmp/mme-audio";

export async function GET(request: NextRequest) {
  const filename = request.nextUrl.searchParams.get("file");
  if (!filename) {
    return Response.json({ error: "Missing file parameter" }, { status: 400 });
  }

  // Security: prevent path traversal
  const sanitized = filename.replace(/[^a-zA-Z0-9._-]/g, "");
  if (sanitized !== filename || filename.includes("..")) {
    return Response.json({ error: "Invalid filename" }, { status: 400 });
  }

  const filepath = join(AUDIO_DIR, sanitized);

  try {
    // The working copy is lost when the site restarts: bring it back from permanent storage.
    let store = storeEnabled() ? "kept" : "off";
    const restoredNow = !(await stat(filepath).then((s) => s.isFile(), () => false));
    if (restoredNow) {
      if (!(await restoreAudio(sanitized))) {
        return Response.json({ error: "Audio file not found" }, { status: 404 });
      }
      store = "restored";
    } else if (storeEnabled() && !isKept(sanitized)) {
      // First time this clip is played: keep a permanent copy before answering.
      store = (await keepAudio(sanitized)) ? "kept" : "failed";
    }

    const buffer = await readFile(filepath);
    const ext = filename.split(".").pop()?.toLowerCase();
    const contentType =
      ext === "wav"
        ? "audio/wav"
        : ext === "ogg"
          ? "audio/ogg"
          : "audio/mpeg";

    return new Response(buffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=3600",
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
        "X-Audio-Store": store,
      },
    });
  } catch {
    return Response.json({ error: "Audio file not found" }, { status: 404 });
  }
}
