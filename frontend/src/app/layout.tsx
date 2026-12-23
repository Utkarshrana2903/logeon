import type { Metadata } from "next";
import {
  Geist,
  Instrument_Sans,
  Instrument_Serif,
  JetBrains_Mono,
} from "next/font/google";
import { Suspense } from "react";

import { AuthModal } from "@/components/AuthModal";
import { Navbar } from "@/components/Navbar";
import { Providers } from "@/components/Providers";
import { Toaster } from "@/components/Toaster";

import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-instrument",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-plate",
});

const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-geist",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "Logeon — Live Event Ticketing & Flash-Sale Engine",
  description:
    "High-concurrency seat reservation engine with Redis Lua holds, PostgreSQL ACID row locks, live SSE seat maps, and cryptographic QR passes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${instrumentSerif.variable} ${geist.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen antialiased">
        <Providers>
          <Suspense
            fallback={
              <header
                className="h-14 border-b"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-hairline)",
                }}
              />
            }
          >
            <Navbar />
          </Suspense>
          <AuthModal />
          <Toaster />
          <main>
            <Suspense
              fallback={
                <div className="mx-auto max-w-6xl px-6 py-10">
                  <div className="skeleton-pulse h-8 w-56 rounded-[4px]" />
                  <div className="skeleton-pulse mt-4 h-48 w-full rounded-[8px]" />
                </div>
              }
            >
              {children}
            </Suspense>
          </main>
        </Providers>
      </body>
    </html>
  );
}