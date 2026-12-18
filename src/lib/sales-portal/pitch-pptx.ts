"use client";

// The same pitch as a PowerPoint file, for reps who present from their own deck.
// Built in the browser. The demo ad and the station's jingle are embedded, so they play from the slide.

import { JOINED_UP_RESEARCH } from "@/lib/sales-portal/research";

export interface PitchDeckData {
  stationName: string;
  prospectName: string;
  repName: string;
  date: string;
  package: { headline?: string; lines?: { label: string; price: string }[]; total?: string; note?: string };
  ad: { audioUrl: string; script: string; duration: number | null } | null;
  social?: { line: string; cardUrl: string; clipUrl: string; posts: { where: string; caption: string; imageUrl?: string }[] } | null;
  station: {
    strapline: string; sound: string; coverage: string; towns: string; audienceAge: string; audience: string;
    weeklyReach: string; listeningHours: string; figuresSource: string; sonicLogoUrl: string; salesContact: string;
  } | null;
}

const BG = "0B1220";
const CARD = "131C2E";
const LINE = "24304A";
const TEXT = "FFFFFF";
const SOFT = "C4CCDA";
const MUTED = "8792A8";
const ACCENT = "00E08A";
const FONT = "Calibri";

async function audioData(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    return b64 ? `audio/mp3;base64,${b64}` : null;
  } catch {
    return null;
  }
}

async function imageData(url: string): Promise<string | null> {
  const audio = await audioData(url);
  return audio ? audio.replace(/^audio\/mp3;/, "image/png;") : null;
}

/** Build the deck. `loadAudio` turns an audio address into embedded data; the browser version is the default. */
export async function buildPitchPptx(
  d: PitchDeckData,
  loadAudio: (url: string) => Promise<string | null> = audioData,
  loadImage: (url: string) => Promise<string | null> = imageData
) {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches
  pptx.title = `${d.prospectName} on ${d.stationName || "air"}`;

  const station = d.stationName || "the station";
  const s = d.station;
  const pkg = d.package || {};
  const lines = pkg.lines || [];
  const W = 13.33;

  const eyebrow = (slide: ReturnType<typeof pptx.addSlide>, text: string, y = 0.9, align: "left" | "center" = "left") =>
    slide.addText(text.toUpperCase(), { x: 0.9, y, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: ACCENT, charSpacing: 4, align });

  const heading = (slide: ReturnType<typeof pptx.addSlide>, text: string, y = 1.35, align: "left" | "center" = "left") =>
    slide.addText(text, { x: 0.9, y, w: W - 1.8, h: 1.1, fontFace: FONT, fontSize: 38, bold: true, color: TEXT, align, valign: "top", fit: "shrink" });

  const fact = (slide: ReturnType<typeof pptx.addSlide>, label: string, value: string, x: number, y: number, w: number, h = 1.6) => {
    slide.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: CARD }, line: { color: LINE, width: 1 }, rectRadius: 0.12 });
    slide.addText(label.toUpperCase(), { x: x + 0.3, y: y + 0.2, w: w - 0.6, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: MUTED, charSpacing: 2 });
    slide.addText(value, { x: x + 0.3, y: y + 0.55, w: w - 0.6, h: h - 0.7, fontFace: FONT, fontSize: 17, color: TEXT, valign: "top", fit: "shrink" });
  };

  // 1. Title
  {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, station, 2.0, "center");
    slide.addText(d.prospectName, { x: 0.9, y: 2.5, w: W - 1.8, h: 1.6, fontFace: FONT, fontSize: 60, bold: true, color: TEXT, align: "center", fit: "shrink" });
    slide.addText(`on ${station}`, { x: 0.9, y: 4.1, w: W - 1.8, h: 0.6, fontFace: FONT, fontSize: 24, color: SOFT, align: "center" });
    if (s?.strapline) slide.addText(s.strapline, { x: 0.9, y: 4.9, w: W - 1.8, h: 0.5, fontFace: FONT, fontSize: 18, italic: true, color: ACCENT, align: "center" });
    const day = d.date ? new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
    const by = [d.repName && `Prepared by ${d.repName}`, day].filter(Boolean).join("  ·  ");
    if (by) slide.addText(by, { x: 0.9, y: 6.3, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 12, color: MUTED, align: "center" });
  }

  // 2. The station
  if (s && (s.sound || s.coverage || s.towns || s.sonicLogoUrl)) {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "The station");
    heading(slide, station);
    if (s.sound) slide.addText(s.sound, { x: 0.9, y: 2.45, w: W - 1.8, h: 1.2, fontFace: FONT, fontSize: 20, color: SOFT, valign: "top", fit: "shrink" });
    const boxes = [s.coverage && ["Area served", s.coverage], s.towns && ["Places our listeners know", s.towns]].filter(Boolean) as string[][];
    boxes.forEach((b, k) => fact(slide, b[0], b[1], 0.9 + k * 5.9, 3.9, 5.6));
    if (s.sonicLogoUrl) {
      const data = await loadAudio(s.sonicLogoUrl);
      if (data) {
        slide.addMedia({ type: "audio", data, x: 0.9, y: 5.9, w: 0.7, h: 0.7 });
        slide.addText("Hear the station: click the speaker", { x: 1.75, y: 5.9, w: 6, h: 0.7, fontFace: FONT, fontSize: 14, color: ACCENT, valign: "middle" });
      }
    }
  }

  // 3. Who is listening
  if (s && (s.audienceAge || s.audience || s.weeklyReach || s.listeningHours)) {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "Who is listening");
    heading(slide, "The people you want to reach");
    if (s.audience) slide.addText(s.audience, { x: 0.9, y: 2.45, w: W - 1.8, h: 1.2, fontFace: FONT, fontSize: 20, color: SOFT, valign: "top", fit: "shrink" });
    const boxes = [s.audienceAge && ["Core age", s.audienceAge], s.weeklyReach && ["Weekly reach", s.weeklyReach], s.listeningHours && ["Listening hours", s.listeningHours]].filter(Boolean) as string[][];
    boxes.forEach((b, k) => fact(slide, b[0], b[1], 0.9 + k * 3.95, 3.9, 3.7, 1.5));
    if ((s.weeklyReach || s.listeningHours) && s.figuresSource) {
      slide.addText(`Source: ${s.figuresSource}`, { x: 0.9, y: 5.6, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 12, color: MUTED });
    }
  }

  // 4. The demo ad
  if (d.ad) {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "What you could sound like", 1.2, "center");
    heading(slide, `${d.prospectName}, on air`, 1.65, "center");
    const data = await loadAudio(d.ad.audioUrl);
    if (data) {
      slide.addShape(pptx.ShapeType.ellipse, { x: W / 2 - 1.1, y: 3.0, w: 2.2, h: 2.2, fill: { color: ACCENT }, line: { color: ACCENT, width: 0 } });
      slide.addMedia({ type: "audio", data, x: W / 2 - 0.6, y: 3.5, w: 1.2, h: 1.2 });
      slide.addText("Click the speaker to play", { x: 0.9, y: 5.4, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 14, color: SOFT, align: "center" });
    } else {
      slide.addText("The ad could not be embedded. Play it from the pitch link.", { x: 0.9, y: 3.6, w: W - 1.8, h: 0.5, fontFace: FONT, fontSize: 16, color: SOFT, align: "center" });
    }
    slide.addText(`${d.ad.duration ? `${d.ad.duration} seconds, made` : "Made"} for ${d.prospectName}.`, { x: 0.9, y: 5.85, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 12, color: MUTED, align: "center" });
    if (d.ad.script) slide.addNotes(d.ad.script);
  }

  // The same idea on social, and the research behind doing both
  if (d.social && (d.social.cardUrl || d.social.posts.length > 0)) {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "Hear it, then see it");
    heading(slide, "The same idea on social");
    const img = d.social.cardUrl ? await loadImage(d.social.cardUrl) : null;
    if (img) slide.addImage({ data: img, x: 0.9, y: 2.5, w: 3.9, h: 3.9 });
    const x = img ? 5.2 : 0.9;
    const w = W - 0.9 - x;
    const posts = d.social.posts.slice(0, 2);
    posts.forEach((p, k) => {
      const y = 2.5 + k * 1.75;
      slide.addShape(pptx.ShapeType.roundRect, { x, y, w, h: 1.6, fill: { color: CARD }, line: { color: LINE, width: 1 }, rectRadius: 0.12 });
      slide.addText((p.where === "station" ? `On ${station}'s pages` : "On your own pages").toUpperCase(), { x: x + 0.25, y: y + 0.12, w: w - 0.5, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: ACCENT, charSpacing: 2 });
      slide.addText(p.caption.slice(0, 380), { x: x + 0.25, y: y + 0.42, w: w - 0.5, h: 1.1, fontFace: FONT, fontSize: 11, color: SOFT, valign: "top", fit: "shrink" });
    });
    const py = 2.5 + posts.length * 1.75;
    slide.addShape(pptx.ShapeType.roundRect, { x, y: py, w, h: 0.75, fill: { color: "0F2A22" }, line: { color: ACCENT, width: 1.5 }, rectRadius: 0.1 });
    slide.addText("Your social ads made for you, on your pages and ours", { x: x + 0.25, y: py, w: w - 3.1, h: 0.75, fontFace: FONT, fontSize: 13, color: TEXT, valign: "middle", fit: "shrink" });
    slide.addText("X per month", { x: x + w - 2.85, y: py, w: 2.6, h: 0.75, fontFace: FONT, fontSize: 20, bold: true, color: ACCENT, align: "right", valign: "middle" });

    const why = pptx.addSlide();
    why.background = { color: BG };
    eyebrow(why, "Why both");
    heading(why, "One message, heard and seen");
    JOINED_UP_RESEARCH.forEach((r, k) => {
      const y = 2.6 + k * 1.45;
      why.addShape(pptx.ShapeType.roundRect, { x: 0.9, y, w: W - 1.8, h: 1.3, fill: { color: CARD }, line: { color: LINE, width: 1 }, rectRadius: 0.12 });
      why.addText(r.figure, { x: 1.15, y, w: 2.9, h: 1.3, fontFace: FONT, fontSize: 26, bold: true, color: ACCENT, valign: "middle", fit: "shrink" });
      why.addText(r.finding, { x: 4.2, y: y + 0.12, w: W - 5.35, h: 0.75, fontFace: FONT, fontSize: 15, color: TEXT, valign: "top", fit: "shrink" });
      why.addText(`Source: ${r.source}`, { x: 4.2, y: y + 0.88, w: W - 5.35, h: 0.3, fontFace: FONT, fontSize: 10, color: MUTED, hyperlink: { url: r.url } });
    });
  }

  // 5. The plan
  if (lines.length > 0 || pkg.total || pkg.headline) {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "The plan");
    heading(slide, pkg.headline || `A campaign for ${d.prospectName}`);
    let y = 2.6;
    const rowH = lines.length > 6 ? 0.45 : 0.6;
    lines.forEach((l) => {
      slide.addShape(pptx.ShapeType.rect, { x: 0.9, y, w: W - 1.8, h: rowH - 0.06, fill: { color: CARD }, line: { color: LINE, width: 1 } });
      slide.addText(l.label, { x: 1.15, y, w: W - 5.3, h: rowH - 0.06, fontFace: FONT, fontSize: lines.length > 6 ? 14 : 17, color: TEXT, valign: "middle", fit: "shrink" });
      slide.addText(l.price, { x: W - 4.1, y, w: 3.0, h: rowH - 0.06, fontFace: FONT, fontSize: lines.length > 6 ? 14 : 17, bold: true, color: TEXT, align: "right", valign: "middle" });
      y += rowH;
    });
    if (pkg.total) {
      y += 0.15;
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.9, y, w: W - 1.8, h: 0.8, fill: { color: "0F2A22" }, line: { color: ACCENT, width: 1.5 }, rectRadius: 0.1 });
      slide.addText("TOTAL", { x: 1.15, y, w: 4, h: 0.8, fontFace: FONT, fontSize: 16, bold: true, color: ACCENT, valign: "middle", charSpacing: 3 });
      slide.addText(pkg.total, { x: W - 6.1, y, w: 5.0, h: 0.8, fontFace: FONT, fontSize: 24, bold: true, color: ACCENT, align: "right", valign: "middle" });
    }
  }

  // 6. Next steps
  {
    const slide = pptx.addSlide();
    slide.background = { color: BG };
    eyebrow(slide, "Next steps", 1.9, "center");
    heading(slide, `Let's get ${d.prospectName} on air`, 2.4, "center");
    if (pkg.note) slide.addText(pkg.note, { x: 1.6, y: 3.6, w: W - 3.2, h: 1.4, fontFace: FONT, fontSize: 20, color: SOFT, align: "center", valign: "top", fit: "shrink" });
    const who = [d.repName, s?.salesContact].filter(Boolean).join("  ·  ");
    if (who) slide.addText(who, { x: 0.9, y: 5.3, w: W - 1.8, h: 0.5, fontFace: FONT, fontSize: 18, color: TEXT, align: "center" });
    slide.addText(station, { x: 0.9, y: 5.8, w: W - 1.8, h: 0.4, fontFace: FONT, fontSize: 13, color: MUTED, align: "center" });
  }

  const safe = (t: string) => t.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Pitch";
  return { pptx, fileName: `${safe(d.prospectName)} - ${safe(station)} pitch.pptx` };
}

export async function downloadPitchPptx(d: PitchDeckData): Promise<void> {
  const { pptx, fileName } = await buildPitchPptx(d);
  await pptx.writeFile({ fileName });
}
