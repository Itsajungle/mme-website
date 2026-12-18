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
          : ext === "mp4"
            ? "video/mp4"
            : ext === "png"
              ? "image/png"
              : "audio/mpeg";

    // Video players (Safari and iPad above all) ask for the file in pieces.
    const total = buffer.length;
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
    if (range && (range[1] || range[2])) {
      const start = range[1] ? parseInt(range[1], 10) : Math.max(0, total - parseInt(range[2], 10));
      const end = range[1] && range[2] ? Math.min(parseInt(range[2], 10), total - 1) : total - 1;
      if (start >= total || start > end) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      }
      const part = new Uint8Array(buffer.subarray(start, end + 1));
      return new Response(part, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(part.length),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Cache-Control": "public, max-age=3600",
          "Accept-Ranges": "bytes",
          "Access-Control-Allow-Origin": "*",
          "X-Audio-Store": store,
        },
      });
    }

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
