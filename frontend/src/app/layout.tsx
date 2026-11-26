import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/motion-provider";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Q-CRYPT — Image encryption & threshold sharing",
  description:
    "A research studio for quantum-inspired image encryption and GF(2⁸) k-of-n image secret sharing, with the cryptanalysis that tested it.",
};

export const viewport: Viewport = {
  themeColor: "#f0f0f0",
};

// Runs before first paint: applies a saved theme, and decides whether the
// intro sequence plays (once per tab session, never under reduced motion).
const bootScript = `try{var d=document.documentElement,t=localStorage.getItem("qcrypt-theme");if(t==="light"||t==="dark")d.dataset.theme=t}catch(e){}
try{var d=document.documentElement,seen=sessionStorage.getItem("qcrypt-intro")==="1",rm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;d.dataset.intro=seen||rm?"seen":"playing"}catch(e){document.documentElement.dataset.intro="playing"}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geist.variable} ${geistMono.variable} ${instrument.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
