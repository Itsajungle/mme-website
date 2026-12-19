import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 9, background: "#040810" }}>
        <div style={{ width: 13, height: 41, borderRadius: 7, background: "#FFB020" }} /><div style={{ width: 13, height: 74, borderRadius: 7, background: "#FFB020" }} /><div style={{ width: 13, height: 108, borderRadius: 7, background: "#FFB020" }} /><div style={{ width: 13, height: 60, borderRadius: 7, background: "#FFB020" }} /><div style={{ width: 13, height: 89, borderRadius: 7, background: "#FFB020" }} /><div style={{ width: 13, height: 48, borderRadius: 7, background: "#FFB020" }} />
      </div>
    ),
    size
  );
}
