import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#040810", color: "#00FF96", fontSize: 132, fontWeight: 700, lineHeight: 1 }}>
        C
      </div>
    ),
    size
  );
}
