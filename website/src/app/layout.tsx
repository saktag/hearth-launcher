import type { Metadata, Viewport } from "next";
import { Inter, Pixelify_Sans } from "next/font/google";
import { asset } from "@/site";
import "./globals.css";

const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const pixel = Pixelify_Sans({ variable: "--font-pixel-face", subsets: ["latin"], weight: ["500", "700"] });

// Link previews (Discord, WhatsApp, X…). Paths here are relative to the site address, so no base path.
export const metadata: Metadata = {
  metadataBase: new URL(`${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/`),
  title: "Hearth — a warm, simple Minecraft launcher",
  description: "Hearth picks the mod loader for you, updates every mod in one click, and saves a snapshot before every change. Java and Bedrock, free for Windows, macOS and Linux.",
  icons: { icon: asset("/favicon.png") },
  openGraph: {
    type: "website",
    siteName: "Hearth",
    title: "Hearth — pull up a chair, we'll handle the mods",
    description: "A free Minecraft launcher that picks your mod loader, updates every mod in one click and backs up before every change. Windows, macOS and Linux.",
    images: [{ url: "og.png", width: 1200, height: 630, alt: "Hearth — a pixel fireplace and the words: Pull up a chair. We'll handle the mods." }],
  },
  twitter: { card: "summary_large_image" },
};

// Discord colours the stripe beside the link preview with this.
export const viewport: Viewport = { themeColor: "#f97a1a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${pixel.variable} antialiased`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
