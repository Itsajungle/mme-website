// The picture that goes with a social post: the campaign line, the business and the station.
// Drawn on the server so the same card can sit on a post and under the video clip of the ad.

import { ImageResponse } from "next/og";

export interface CardInput {
  business: string;
  line: string;
  station: string;
  /** Leave the lower band clear for the moving sound wave in the video clip. */
  forClip?: boolean;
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
