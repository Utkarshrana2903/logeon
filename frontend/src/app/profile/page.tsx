"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Film,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
  Ticket,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  apiFetch,
  formatEventDate,
  formatMoney,
  MyBookingSummary,
} from "@/lib/api";
import { fallbackNameFromEmail, useAuthStore } from "@/store/authStore";

type ProfileTab = "PASSES" | "ACCOUNT";
type PassFilter = "ALL" | "CONFIRMED" | "PENDING";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function ProfilePage() {
  const {
    accessToken,
    email,
    fullName,
    role,
    openAuthModal,
    fetchProfile,
    logout,
  } = useAuthStore();

  const [activeTab, setActiveTab] = useState<ProfileTab>("PASSES");
  const [passFilter, setPassFilter] = useState<PassFilter>("ALL");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#account") {
      setActiveTab("ACCOUNT");
    }
  }, []);

  useEffect(() => {
    if (accessToken && !fullName) {
      fetchProfile();
    }
  }, [accessToken, fullName, fetchProfile]);

  const bookingsQuery = useQuery({
    queryKey: ["my-bookings", accessToken],
    queryFn: () => apiFetch<MyBookingSummary[]>("/bookings/me", {}, accessToken),
    enabled: Boolean(accessToken),
    staleTime: 15_000,
  });

  const bookings = bookingsQuery.data ?? [];

  const stats = useMemo(() => {
    let confirmed = 0;
    let totalSeats = 0;
    let totalSpentMinor = 0;
    for (const b of bookings) {
      if (b.status === "CONFIRMED") {
        confirmed++;
        totalSeats += b.seat_count;
        totalSpentMinor += b.total_amount_minor;
      }
    }
    return { confirmed, totalSeats, totalSpentMinor };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (passFilter === "ALL") return bookings;
    return bookings.filter((b) => b.status === passFilter);
  }, [bookings, passFilter]);

  if (!accessToken) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/10 text-[#E5A93C]">
          <UserIcon className="h-6 w-6" strokeWidth={1.5} />
        </div>
        <h1 className="font-plate mt-5 text-4xl text-[#F8FAFC]">
          Sign in to view your profile
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8]">
          Access your confirmed QR passes, downloadable A5 PDFs, and account details.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#E5A93C] px-6 py-2.5 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58]"
        >
          <Ticket className="h-4 w-4" strokeWidth={1.75} />
          Sign in to Logeon
        </button>
      </div>
    );
  }

  const displayName = fullName?.trim() || fallbackNameFromEmail(email);
  const initial = displayName.charAt(0).toUpperCase();
  const isStaff = role === "ORGANIZER" || role === "ADMIN";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_CINEMA }}
      className="mx-auto max-w-[1440px] px-6 py-10 lg:px-10"
    >
      {/* Profile Hero Header */}
      <section className="relative overflow-hidden rounded-[14px] border border-white/[0.08] bg-[#101520] p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              "radial-gradient(ellipse 55% 85% at 90% 10%, rgba(229, 169, 60, 0.14), transparent 65%)",
          }}
        />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-5">
            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full border font-plate text-3xl shadow-[0_12px_30px_-8px_rgba(0,0,0,0.8)] ${
                isStaff
                  ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                  : "border-white/15 bg-[#1B2336] text-[#F8FAFC]"
              }`}
            >
              {initial}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-plate text-3xl leading-tight text-[#F8FAFC] sm:text-4xl">
                  {displayName}
                </h1>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-telemetry text-[10px] font-medium ${
                    isStaff
                      ? "border-[#E5A93C]/40 bg-[#E5A93C]/12 text-[#E5A93C]"
                      : "border-white/10 bg-white/[0.05] text-[#CBD5E1]"
                  }`}
                >
                  {isStaff ? "ORGANIZER STAFF" : "LOGEON MEMBER"}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 font-telemetry text-xs text-[#94A3B8]">
                <Mail className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                <span>{email}</span>
              </div>
            </div>
          </div>

          {/* Member Telemetry Summary */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-[10px] border border-white/[0.07] bg-[#0B0E14]/75 px-4 py-3">
              <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                Confirmed
              </div>
              <div className="font-telemetry mt-1 text-xl font-semibold text-[#10B981]">
                {stats.confirmed}
              </div>
            </div>
            <div className="rounded-[10px] border border-white/[0.07] bg-[#0B0E14]/75 px-4 py-3">
              <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                Seats
              </div>
              <div className="font-telemetry mt-1 text-xl font-semibold text-[#F8FAFC]">
                {stats.totalSeats}
              </div>
            </div>
            <div className="rounded-[10px] border border-white/[0.07] bg-[#0B0E14]/75 px-4 py-3">
              <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                Total Spend
              </div>
              <div className="font-telemetry mt-1 text-xl font-semibold text-[#E5A93C]">
                {formatMoney(stats.totalSpentMinor, "INR")}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Profile Section Tabs */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("PASSES")}
            className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === "PASSES"
                ? "text-[#0B0E14]"
                : "text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            {activeTab === "PASSES" && (
              <motion.span
                layoutId="profile-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-[#E5A93C] shadow-[0_6px_18px_-6px_rgba(229,169,60,0.65)]"
              />
            )}
            <Ticket className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="relative z-10">My passes ({bookings.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ACCOUNT")}
            className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === "ACCOUNT"
                ? "text-[#0B0E14]"
                : "text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            {activeTab === "ACCOUNT" && (
              <motion.span
                layoutId="profile-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-[#E5A93C] shadow-[0_6px_18px_-6px_rgba(229,169,60,0.65)]"
              />
            )}
            <UserIcon className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="relative z-10">Account details</span>
          </button>
        </div>

        {activeTab === "PASSES" && (
          <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#131823] p-0.5">
            {(["ALL", "CONFIRMED", "PENDING"] as PassFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPassFilter(f)}
                className={`rounded-full px-3 py-1 font-telemetry text-[10px] transition-colors ${
                  passFilter === f
                    ? "bg-[#1F293D] text-[#F8FAFC]"
                    : "text-[#94A3B8] hover:text-[#F1F5F9]"
                }`}
              >
                {f === "ALL" ? "All" : f === "CONFIRMED" ? "Confirmed" : "Pending"}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === "PASSES" ? (
          <motion.section
            key="tab-passes"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_CINEMA }}
            className="mt-6"
          >
            {bookingsQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="skeleton-pulse h-40 rounded-[12px]" />
                <div className="skeleton-pulse h-40 rounded-[12px]" />
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="rounded-[12px] border border-white/[0.07] bg-[#101520] py-16 text-center">
                <Film className="mx-auto h-7 w-7 text-[#64748B]" strokeWidth={1.5} />
                <h2 className="font-plate mt-3 text-2xl text-[#F8FAFC]">
                  No passes found
                </h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Book a screening from the box office to receive your HMAC-signed QR
                  tickets and A5 PDFs here.
                </p>
                <Link
                  href="/"
                  className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#E5A93C] px-5 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#F0BA58]"
                >
                  Browse box office
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {filteredBookings.map((booking) => {
                  const isConfirmed = booking.status === "CONFIRMED";
                  const isPending = booking.status === "PENDING";
                  return (
                    <Link
                      key={booking.booking_id}
                      href={`/bookings/${booking.booking_id}`}
                      className="group flex gap-4 overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#101520] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E5A93C]/50 hover:bg-[#141B2A]"
                    >
                      <div className="poster-stage-wash h-32 w-22 shrink-0 overflow-hidden rounded-[8px] border border-white/10">
                        {booking.poster_url ? (
                          <img
                            src={booking.poster_url}
                            alt={booking.event_title}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Ticket
                              className="h-5 w-5 text-[#E5A93C]"
                              strokeWidth={1.5}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-telemetry text-[10px] font-medium ${
                                isConfirmed
                                  ? "bg-[#10B981]/15 text-[#10B981]"
                                  : isPending
                                    ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                                    : "bg-white/[0.06] text-[#94A3B8]"
                              }`}
                            >
                              {isConfirmed ? (
                                <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                              ) : (
                                <Clock className="h-3 w-3" strokeWidth={1.75} />
                              )}
                              {booking.status}
                            </span>

                            {booking.format_label && (
                              <span className="font-telemetry text-[10px] text-[#E5A93C]">
                                {booking.format_label}
                              </span>
                            )}
                          </div>

                          <h3 className="font-plate mt-1.5 truncate text-2xl leading-tight text-[#F8FAFC] transition-colors group-hover:text-[#E5A93C]">
                            {booking.event_title}
                          </h3>

                          <div className="mt-1.5 space-y-1 text-xs text-[#94A3B8]">
                            <div className="flex items-center gap-1.5 truncate">
                              <MapPin
                                className="h-3 w-3 shrink-0 text-[#64748B]"
                                strokeWidth={1.5}
                              />
                              <span className="truncate">
                                {booking.venue_name}, {booking.city}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 font-telemetry text-[11px] text-[#CBD5E1]">
                              <Calendar
                                className="h-3 w-3 shrink-0 text-[#64748B]"
                                strokeWidth={1.5}
                              />
                              <span>{formatEventDate(booking.starts_at)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                          <div className="font-telemetry text-xs text-[#CBD5E1]">
                            <span>
                              {booking.seat_count}{" "}
                              {booking.seat_count === 1 ? "seat" : "seats"}
                            </span>
                            <span className="mx-2 text-white/20">·</span>
                            <span className="font-semibold text-[#F8FAFC]">
                              {formatMoney(booking.total_amount_minor, booking.currency)}
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#E5A93C]">
                            Open pass
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </motion.section>
        ) : (
          <motion.section
            key="tab-account"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_CINEMA }}
            className="mt-6 max-w-2xl"
          >
            <div className="divide-y divide-white/[0.07] rounded-[12px] border border-white/[0.08] bg-[#101520]">
              <div className="flex items-center justify-between px-6 py-4">
                <div>
                  <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                    Username / Display Name
                  </div>
                  <div className="mt-1 text-sm font-medium text-[#F8FAFC]">
                    {displayName}
                  </div>
                </div>
                <UserIcon className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              </div>

              <div className="flex items-center justify-between px-6 py-4">
                <div>
                  <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                    Email Address
                  </div>
                  <div className="mt-1 font-telemetry text-sm text-[#CBD5E1]">
                    {email}
                  </div>
                </div>
                <Mail className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              </div>

              <div className="flex items-center justify-between px-6 py-4">
                <div>
                  <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                    Account Role & Security
                  </div>
                  <div className="mt-1 text-sm text-[#CBD5E1]">
                    {isStaff
                      ? "Organizer Staff · Full Box Office & Gate Scanner Access"
                      : "Standard Member · Auto-Refreshing JWT Session Active"}
                  </div>
                </div>
                <ShieldCheck className="h-4 w-4 text-[#10B981]" strokeWidth={1.5} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                <div className="text-xs text-[#94A3B8]">
                  Signed in on this device with automatic silent token refresh.
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Sign out
                </button>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </motion.div>
  );
}