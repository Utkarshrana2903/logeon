"use client";

import { LogOut, ShieldCheck, Ticket, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useAuthStore } from "@/store/authStore";
import { useBookingHistoryStore } from "@/store/bookingHistoryStore";

export function Navbar() {
  const pathname = usePathname();
  const { email, role, accessToken, openAuthModal, loginDemo, logout } = useAuthStore();
  const savedCount = useBookingHistoryStore((s) => s.bookings.length);
  const [switching, setSwitching] = useState(false);

  async function handleQuickSwitch(persona: "fan" | "organizer") {
    setSwitching(true);
    try {
      await loginDemo(persona);
    } finally {
      setSwitching(false);
    }
  }

  return (
    <header
      className="sticky top-0 z-40 h-14 border-b"
      style={{
        backgroundColor: "rgba(11, 14, 20, 0.9)",
        borderColor: "var(--border-hairline)",
        backdropFilter: "blur(10px)",
      }}
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="font-display flex items-center gap-2.5 text-base font-semibold tracking-tight text-[#F1F5F9]"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] border border-[#E5A93C]/40 bg-[#E5A93C]/10">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E5A93C]" />
            </span>
            Logeon
          </Link>

          <nav className="flex h-14 items-center gap-6 text-sm">
            <Link
              href="/"
              className={`relative flex h-full items-center transition-crisp ${
                pathname === "/" || pathname.startsWith("/events")
                  ? "text-[#F1F5F9]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              Events
              {(pathname === "/" || pathname.startsWith("/events")) && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E5A93C]" />
              )}
            </Link>

            <Link
              href="/passes"
              className={`relative flex h-full items-center gap-1.5 transition-crisp ${
                pathname.startsWith("/passes") || pathname.startsWith("/bookings")
                  ? "text-[#F1F5F9]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              My passes
              {savedCount > 0 && (
                <span className="font-telemetry rounded-[3px] bg-[#1C2333] px-1.5 py-0.5 text-[11px] text-[#94A3B8]">
                  {savedCount}
                </span>
              )}
              {(pathname.startsWith("/passes") || pathname.startsWith("/bookings")) && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E5A93C]" />
              )}
            </Link>

            <Link
              href="/organizer"
              className={`relative flex h-full items-center gap-1.5 transition-crisp ${
                pathname.startsWith("/organizer")
                  ? "text-[#E5A93C]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
              Organizer
              {pathname.startsWith("/organizer") && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E5A93C]" />
              )}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {/* 1-Click Demo Role Switcher */}
          <div
            className="hidden items-center rounded-[4px] border p-0.5 sm:flex"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <button
              type="button"
              disabled={switching}
              onClick={() => handleQuickSwitch("fan")}
              className={`rounded-[3px] px-2.5 py-1 text-xs transition-crisp ${
                role === "CUSTOMER"
                  ? "bg-[#1C2333] text-[#F1F5F9]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              Fan demo
            </button>
            <button
              type="button"
              disabled={switching}
              onClick={() => handleQuickSwitch("organizer")}
              className={`rounded-[3px] px-2.5 py-1 text-xs transition-crisp ${
                role === "ORGANIZER" || role === "ADMIN"
                  ? "bg-[#1C2333] text-[#E5A93C]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              Organizer demo
            </button>
          </div>

          {accessToken ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-[4px] border border-white/10 bg-[#131823] px-2.5 py-1 text-xs text-[#94A3B8] md:flex">
                <User className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="max-w-[140px] truncate">{email}</span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="rounded-[4px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="flex items-center gap-1.5 rounded-[4px] bg-[#F1F5F9] px-3 py-1.5 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-white"
            >
              <Ticket className="h-3.5 w-3.5" strokeWidth={1.5} />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}