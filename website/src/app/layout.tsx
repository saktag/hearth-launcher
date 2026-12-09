import type { Metadata } from "next";
import { Inter, Pixelify_Sans } from "next/font/google";
import { asset } from "@/site";
import "./globals.css";

const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const pixel = Pixelify_Sans({ variable: "--font-pixel-face", subsets: ["latin"], weight: ["500", "700"] });

export const metadata: Metadata = {
  // The deploy workflow sets the real address so link previews (Discord, etc.) find the logo.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "Hearth — a warm, simple Minecraft launcher",
  description: "Hearth picks the mod loader for you, updates every mod in one click, and saves a snapshot before every change. Java and Bedrock, free for Windows, macOS and Linux.",
  icons: { icon: asset("/favicon.png") },
  openGraph: { title: "Hearth", description: "A warm, simple Minecraft launcher.", images: [asset("/logo.png")] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${pixel.variable} antialiased`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
