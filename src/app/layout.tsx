import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari, Yatra_One } from "next/font/google";
import { PwaBoot } from "@/components/PwaBoot";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const deva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["400", "500", "600", "700"] });
const yatra = Yatra_One({ variable: "--font-yatra", subsets: ["latin", "devanagari"], weight: "400" });

export const metadata: Metadata = {
  title: "VoiceKhata — बोलो, बिल बनाओ",
  description: "Voice-first ordering, GST billing and udhaar for India's distributors. Speak in Hindi or Hinglish.",
  applicationName: "VoiceKhata",
  appleWebApp: { capable: true, title: "VoiceKhata", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f6f3eb",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="hi" className={`${inter.variable} ${deva.variable} ${yatra.variable} h-full antialiased`}>
      <body className="min-h-full">
        <PwaBoot />
        {children}
      </body>
    </html>
  );
}
