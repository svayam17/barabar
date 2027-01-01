import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./motion.css";

const sans = localFont({ src: "./fonts/Geist-Variable.woff2", variable: "--font-sans", weight: "100 900" });
const mono = localFont({ src: "./fonts/GeistMono-Variable.woff2", variable: "--font-mono", weight: "100 900", preload: false });
const serif = localFont({ variable: "--font-serif", src: [
  { path: "./fonts/instrument-serif-latin-400-normal.woff2", style: "normal", weight: "400" },
  { path: "./fonts/instrument-serif-latin-400-italic.woff2", style: "italic", weight: "400" },
] });
export const metadata: Metadata = {
  title: "Splitright", description: "Split expenses and settle up.", robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Splitright", statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f3f3f1" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN" className={`${sans.variable} ${mono.variable} ${serif.variable}`}><body>{children}</body></html>;
}
