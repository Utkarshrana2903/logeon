"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  LogOut,
  ShieldCheck,
  Ticket,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { apiFetch, MyBookingSummary } from "@/lib/api";
import { fallbackNameFromEmail, useAuthStore } from "@/store/authStore";
import { useBookingHistoryStore } from "@/store/bookingHistoryStore";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    email,
    fullName,
    role,
    accessToken,
    openAuthModal,
    fetchProfile,
    logout,
  } = useAuthStore();
  const savedCount = useBookingHistoryStore((s) => s.bookings.length);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Hydrate username for existing sessions that signed in before fullName was persisted
  useEffect(() => {
    if (accessToken && !fullName) {
      fetchProfile();
    }
  }, [accessToken, fullName, fetchProfile]);

  // Discreet staff keyboard shortcut (Ctrl + Shift + O) -> Organizer Portal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        router.push("/organizer");
      } else if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  // Close profile dropdown on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [menuOpen]);

  // Close menu on route navigation
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const myBookingsQuery = useQuery({
    queryKey: ["my-bookings", accessToken],
    queryFn: () => apiFetch<MyBookingSummary[]>("/bookings/me", {}, accessToken),
    enabled: Boolean(accessToken),
    staleTime: 30_000,
  });

  const passCount = accessToken
    ? (myBookingsQuery.data?.length ?? savedCount)
    : savedCount;

  const isEventsActive =
    pathname === "/" ||
    pathname.startsWith("/events") ||
    pathname.startsWith("/title");
  const isProfileActive =
    pathname.startsWith("/profile") ||
    pathname.startsWith("/passes") ||
    pathname.startsWith("/bookings");
  const isOrganizerActive = pathname.startsWith("/organizer");
  const isOrganizerRole = role === "ORGANIZER" || role === "ADMIN";

  const displayName = fullName?.trim() || fallbackNameFromEmail(email);
  const userInitial = displayName.charAt(0).toUpperCase();

  return (
    <header
      className="sticky top-0 z-40 h-16 border-b border-white/[0.07]"
      style={{
        backgroundColor: "rgba(11, 14, 20, 0.78)",
        backdropFilter: "blur(18px)",
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5A93C]/35 to-transparent" />

      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-6 lg:px-10">
        {/* Left: Brand Mark + Minimal Navigation */}
        <div className="flex items-center gap-10">
          <Link
            href="/"
            className="group font-display flex items-center gap-2.5 text-base font-semibold tracking-tight text-[#F8FAFC]"
          >
            <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#E5A93C]/45 bg-gradient-to-br from-[#E5A93C]/20 to-[#E5A93C]/5 shadow-[0_0_16px_-4px_rgba(229,169,60,0.45)] transition-all duration-300 group-hover:border-[#E5A93C]/80 group-hover:shadow-[0_0_22px_-3px_rgba(229,169,60,0.65)]">
              <span className="h-2 w-2 rounded-full bg-[#E5A93C] shadow-[0_0_8px_rgba(229,169,60,0.9)]" />
            </span>
            <span className="flex items-baseline gap-1.5">
              <span>Logeon</span>
              <span className="hidden font-telemetry text-[10px] font-normal tracking-wider text-[#64748B] sm:inline">
                CINEMA
              </span>
            </span>
          </Link>

          <nav className="flex h-16 items-center gap-1 text-sm">
            <Link
              href="/"
              className={`relative flex h-full items-center px-3.5 transition-colors duration-200 ${
                isEventsActive
                  ? "font-medium text-[#F8FAFC]"
                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              Events
              {isEventsActive && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#E5A93C]/70 via-[#E5A93C] to-[#FDE68A] shadow-[0_0_12px_rgba(229,169,60,0.7)]"
                />
              )}
            </Link>

            {isOrganizerRole && (
              <Link
                href="/organizer"
                className={`relative flex h-full items-center gap-1.5 px-3.5 transition-colors duration-200 ${
                  isOrganizerActive
                    ? "font-medium text-[#E5A93C]"
                    : "text-[#94A3B8] hover:text-[#F1F5F9]"
                }`}
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                <span>Organizer</span>
                {isOrganizerActive && (
                  <motion.span
                    layoutId="navbar-active-underline"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#E5A93C]/70 via-[#E5A93C] to-[#FDE68A] shadow-[0_0_12px_rgba(229,169,60,0.7)]"
                  />
                )}
              </Link>
            )}
          </nav>
        </div>

        {/* Right: Clickable Profile Pill + Dropdown OR Sign In */}
        <div className="flex items-center gap-3">
          {accessToken ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className={`flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 transition-all duration-200 ${
                  menuOpen || isProfileActive
                    ? "border-[#E5A93C]/50 bg-[#161D2C] shadow-[0_0_20px_-8px_rgba(229,169,60,0.45)]"
                    : "border-white/[0.1] bg-[#131823]/90 hover:border-white/25 hover:bg-[#161D2C]"
                }`}
              >
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full font-telemetry text-xs font-semibold ${
                    isOrganizerRole
                      ? "bg-[#E5A93C]/20 text-[#E5A93C]"
                      : "bg-[#1F293D] text-[#F8FAFC]"
                  }`}
                >
                  {userInitial}
                </span>

                <span className="max-w-[140px] truncate text-xs font-medium text-[#F1F5F9]">
                  {displayName}
                </span>

                {passCount > 0 && (
                  <span className="font-telemetry inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#E5A93C]/18 px-1.5 py-0.5 text-[10px] font-medium text-[#E5A93C]">
                    {passCount}
                  </span>
                )}

                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform duration-200 ${
                    menuOpen ? "rotate-180 text-[#E5A93C]" : ""
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: EASE_CINEMA }}
                    role="menu"
                    className="absolute right-0 mt-2.5 w-72 overflow-hidden rounded-[12px] border border-white/15 bg-[#101520] shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
                  >
                    {/* User Identity Header */}
                    <div className="border-b border-white/[0.08] bg-[#0B0E14]/70 px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border font-plate text-lg ${
                            isOrganizerRole
                              ? "border-[#E5A93C]/40 bg-[#E5A93C]/15 text-[#E5A93C]"
                              : "border-white/10 bg-[#1A2233] text-[#F8FAFC]"
                          }`}
                        >
                          {userInitial}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#F8FAFC]">
                              {displayName}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 font-telemetry text-[9px] font-medium ${
                                isOrganizerRole
                                  ? "bg-[#E5A93C]/15 text-[#E5A93C]"
                                  : "bg-white/[0.07] text-[#94A3B8]"
                              }`}
                            >
                              {isOrganizerRole ? "STAFF" : "MEMBER"}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-telemetry text-[11px] text-[#64748B]">
                            {email}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Menu Links */}
                    <div className="p-1.5">
                      <Link
                        href="/profile"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-[8px] px-3 py-2.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Ticket className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                          My passes & bookings
                        </span>
                        <span className="font-telemetry rounded-full bg-[#1C2333] px-2 py-0.5 text-[10px] text-[#CBD5E1]">
                          {passCount}
                        </span>
                      </Link>

                      <Link
                        href="/profile#account"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-[8px] px-3 py-2.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC]"
                      >
                        <UserIcon className="h-4 w-4 text-[#94A3B8]" strokeWidth={1.5} />
                        Profile & account info
                      </Link>

                      {isOrganizerRole && (
                        <Link
                          href="/organizer"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-[8px] px-3 py-2.5 text-xs font-medium text-[#E5A93C] transition-colors hover:bg-[#E5A93C]/10"
                        >
                          <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                          Organizer command center
                        </Link>
                      )}
                    </div>

                    {/* Sign Out Footer */}
                    <div className="border-t border-white/[0.08] p-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          logout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#EF4444]/10 hover:text-[#FCA5A5]"
                      >
                        <LogOut className="h-4 w-4" strokeWidth={1.5} />
                        Sign out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E5A93C] px-4 py-1.5 text-xs font-semibold text-[#0B0E14] shadow-[0_6px_20px_-6px_rgba(229,169,60,0.6)] transition-colors hover:bg-[#F0BA58]"
            >
              <Ticket className="h-3.5 w-3.5" strokeWidth={1.75} />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}