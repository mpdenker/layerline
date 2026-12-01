import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const display = localFont({
  src: "../assets/fonts/Orbitron.ttf",
  variable: "--font-display",
  display: "swap",
  weight: "400 800",
});

const inter = localFont({
  src: [
    { path: "../assets/fonts/Inter-Regular.ttf", weight: "400", style: "normal" },
    { path: "../assets/fonts/Inter-Medium.ttf", weight: "500", style: "normal" },
    { path: "../assets/fonts/Inter-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../assets/fonts/Inter-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Layerline", template: "%s · Layerline" },
  description: "Describe a part. Layerline designs it, prices it, and books the machine.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
