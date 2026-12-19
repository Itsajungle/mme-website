import type { Metadata, Viewport } from "next";

// The head of production's desk carries its own name and icon, so it can sit on a phone's home screen as an app.
export const metadata: Metadata = {
  title: { absolute: "Sound Desk" },
  description: "Every brand's sound, and the final say.",
  applicationName: "Sound Desk",
  appleWebApp: { capable: true, title: "Sound Desk", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#040810" };

export default function OversightLayout({ children }: { children: React.ReactNode }) {
  return children;
}
