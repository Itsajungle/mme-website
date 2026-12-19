import type { Metadata, Viewport } from "next";

// Ciara is the only thing a sales rep sees, so this part of the site carries its own name and icon.
export const metadata: Metadata = {
  title: { absolute: "Ciara" },
  description: "Your commercial production assistant.",
  applicationName: "Ciara",
  appleWebApp: { capable: true, title: "Ciara", statusBarStyle: "black-translucent" },
  openGraph: { title: "Ciara", description: "Your commercial production assistant.", type: "website", locale: "en_GB" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#040810" };

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return children;
}
