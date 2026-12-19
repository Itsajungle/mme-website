import type { Metadata } from "next";

export const metadata: Metadata = { title: "Brand sound desk", robots: { index: false, follow: false } };

export default function OversightLayout({ children }: { children: React.ReactNode }) {
  return children;
}
