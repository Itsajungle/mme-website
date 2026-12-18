// The pictures that go with social posts. Drawn on the server.
// renderPostPicture: a photograph with the campaign line on a band in the brand's colour.
// renderSocialCard: a plain card with the line, used when no photograph could be made.

import { ImageResponse } from "next/og";

export interface CardInput {
  business: string;
  line: string;
  station: string;
  /** Leave the lower band clear for the moving sound wave in the video clip. */
  forClip?: boolean;
}

/** Black or white, whichever reads on the given colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? "#101418" : "#FFFFFF";
}

export async function renderPostPicture(d: {
  image: string; // a data address for the photograph
  line: string;
  business: string;
  station: string;
  primary: string;
  accent: string;
}): Promise<Buffer> {
  const line = d.line.slice(0, 110);
  const size = line.length > 70 ? 46 : line.length > 40 ? 56 : 68;
  const ink = inkOn(d.primary);
  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", backgroundColor: d.primary }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={d.image} width={1080} height={770} style={{ objectFit: "cover" }} />
        <div style={{ display: "flex", width: "100%", height: 10, backgroundColor: d.accent }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flexGrow: 1, padding: "34px 60px 40px 60px", color: ink }}>
          <div style={{ display: "flex", fontSize: size, fontWeight: 700, lineHeight: 1.12 }}>{line}</div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 28 }}>
            <div style={{ display: "flex", fontWeight: 700 }}>{d.business.slice(0, 44)}</div>
            <div style={{ display: "flex", opacity: 0.85 }}>{d.station ? `As heard on ${d.station}` : ""}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1080 }
  );
  return Buffer.from(await res.arrayBuffer());
}

export async function renderSocialCard(d: CardInput): Promise<Buffer> {
  const line = d.line.slice(0, 110);
  const size = line.length > 70 ? 64 : line.length > 40 ? 78 : 92;
  const res = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B1220",
          padding: d.forClip ? "90px 80px 300px 80px" : "90px 80px 90px 80px",
          color: "#FFFFFF",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, letterSpacing: 6, color: "#00E08A", textTransform: "uppercase" }}>
          {d.station ? `As heard on ${d.station}` : "As heard on the radio"}
        </div>
        <div style={{ display: "flex", fontSize: size, fontWeight: 700, lineHeight: 1.12 }}>{line}</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", width: 120, height: 8, backgroundColor: "#00E08A", marginBottom: 28 }} />
          <div style={{ display: "flex", fontSize: 46, color: "#C4CCDA" }}>{d.business.slice(0, 60)}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1080 }
  );
  return Buffer.from(await res.arrayBuffer());
}
