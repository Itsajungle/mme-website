import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 26, background: "#040810" }}>
        <div style={{ width: 37, height: 116, borderRadius: 20, background: "#FFB020" }} /><div style={{ width: 37, height: 212, borderRadius: 20, background: "#FFB020" }} /><div style={{ width: 37, height: 307, borderRadius: 20, background: "#FFB020" }} /><div style={{ width: 37, height: 171, borderRadius: 20, background: "#FFB020" }} /><div style={{ width: 37, height: 253, borderRadius: 20, background: "#FFB020" }} /><div style={{ width: 37, height: 137, borderRadius: 20, background: "#FFB020" }} />
      </div>
    ),
    size
  );
}
