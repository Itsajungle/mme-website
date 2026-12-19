import type { Metadata, Viewport } from "next";

// Cora is the only thing a sales rep sees, so this part of the site carries its own name and icon.
export const metadata: Metadata = {
  title: { absolute: "Cora" },
  description: "Your commercial production assistant.",
  applicationName: "Cora",
  appleWebApp: { capable: true, title: "Cora", statusBarStyle: "black-translucent" },
  openGraph: { title: "Cora", description: "Your commercial production assistant.", type: "website", locale: "en_GB" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#040810" };

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return children;
}
