import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OfferLens — Read the startup offer before you sign it",
  description:
    "Upload a startup offer letter and option grant. OfferLens verifies every quoted term against your PDF, flags the traps, runs the equity math in code, and shows every Nexus Auto call on a receipt.",
  applicationName: "OfferLens",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f1e8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
