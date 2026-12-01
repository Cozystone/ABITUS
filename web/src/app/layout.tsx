import { getLocale } from "@/lib/i18n-server";
import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"], weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  title: "ABITUS",
  description: "A life that feels like yours. Collect what moves you, see how it connects, and let it shape real choices.",
  applicationName: "ABITUS",
  appleWebApp: { capable: true, title: "ABITUS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f5" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={await getLocale()} className={`${inter.variable} ${interTight.variable} ${geistMono.variable} ${serif.variable}`} suppressHydrationWarning>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
