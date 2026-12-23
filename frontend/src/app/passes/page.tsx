"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Calendar,
  Film,
  Lock,
  MapPin,
  Ticket,
} from "lucide-react";
import Link from "next/link";

import {
  apiFetch,
  formatEventDate,
  formatMoney,
  MyBookingSummary,
} from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

const EASE_CRISP: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function PassesPage() {
  const { accessToken, email, openAuthModal } = useAuthStore();

  const bookingsQuery = useQuery({
    queryKey: ["my-bookings", accessToken],
    queryFn: () =>
      apiFetch<MyBookingSummary[]>("/bookings/me", {}, accessToken),
    enabled: Boolean(accessToken),
  });

  const bookings = bookingsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-6"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#F1F5F9]">
            My passes
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {accessToken
              ? `Synced from PostgreSQL for ${email}. Open any confirmed order to view QR passes or download PDFs.`
              : "Sign in to load your confirmed bookings and signed passes across devices."}
          </p>
        </div>

        {accessToken && bookings.length > 0 && (
          <span className="font-telemetry rounded-[4px] border border-white/10 bg-[#131823] px-2.5 py-1 text-xs text-[#94A3B8]">
            {bookings.length} order{bookings.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {!accessToken ? (
        <div
          className="mt-8 rounded-[8px] border p-10 text-center"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <Lock className="mx-auto h-6 w-6 text-[#E5A93C]" strokeWidth={1.5} />
          <h2 className="font-display mt-3 text-base font-medium text-[#F1F5F9]">
            Sign in to view your passes
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#94A3B8]">
            Your order history and HMAC-signed QR tickets are linked directly to your
            account in PostgreSQL.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-[4px] bg-[#E5A93C] px-4 py-2 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
          >
            Sign in
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      ) : bookingsQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-pulse h-24 w-full rounded-[8px] border"
              style={{ borderColor: "var(--border-hairline)" }}
            />
          ))}
        </div>
      ) : bookingsQuery.isError ? (
        <div className="mt-6 rounded-[8px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-5 text-sm text-[#FCA5A5]">
          Could not load your order history from FastAPI. Try signing in again.
        </div>
      ) : bookings.length === 0 ? (
        <div
          className="mt-8 rounded-[8px] border p-10 text-center"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <Ticket
            className="mx-auto h-6 w-6 text-[#64748B]"
            strokeWidth={1.5}
          />
          <h2 className="font-display mt-3 text-base font-medium text-[#F1F5F9]">
            No bookings yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#94A3B8]">
            Reserve seats on an upcoming movie, concert, or live show to generate your
            signed QR and PDF passes.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-[4px] bg-[#E5A93C] px-4 py-2 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
          >
            Browse box office
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Link>
        </div>
      ) : (
        <motion.div
          initial="hidden"
          animate="show"
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: 0.05 } },
          }}
          className="mt-6 space-y-3"
        >
          {bookings.map((b) => {
            const isConfirmed = b.status === "CONFIRMED";
            const isPending = b.status === "PENDING";
            const targetHref = isPending
              ? `/events/${b.event_id}`
              : `/bookings/${b.booking_id}`;

            return (
              <motion.div
                key={b.booking_id}
                variants={{
                  hidden: { opacity: 0, y: 12 },
                  show: {
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.25, ease: EASE_CRISP },
                  },
                }}
              >
                <Link
                  href={targetHref}
                  className="flex flex-col justify-between gap-4 rounded-[8px] border p-4 transition-crisp hover:border-white/20 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <div className="flex items-center gap-4">
                    {/* Compact 2:3 Poster Thumbnail or Icon Tile */}
                    <div className="poster-stage-wash flex h-16 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border border-white/10">
                      {b.poster_url ? (
                        <img
                          src={b.poster_url}
                          alt={b.event_title}
                          className="h-full w-full object-cover"
                        />
                      ) : b.category === "MOVIE" ? (
                        <Film className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                      ) : (
                        <Ticket className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display truncate text-base font-semibold text-[#F1F5F9]">
                          {b.event_title}
                        </span>
                        {b.format_label && (
                          <span className="font-telemetry rounded-[3px] border border-white/10 bg-[#0B0E14] px-1.5 py-0.5 text-[10px] text-[#94A3B8]">
                            {b.format_label}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                        <span className="flex items-center gap-1">
                          <MapPin
                            className="h-3.5 w-3.5 text-[#64748B]"
                            strokeWidth={1.5}
                          />
                          {b.venue_name}, {b.city}
                        </span>
                        <span className="font-telemetry flex items-center gap-1">
                          <Calendar
                            className="h-3.5 w-3.5 text-[#64748B]"
                            strokeWidth={1.5}
                          />
                          {formatEventDate(b.starts_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-5 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <div className="font-telemetry text-sm font-semibold text-[#F1F5F9]">
                        {formatMoney(b.total_amount_minor, b.currency)}
                      </div>
                      <div
                        className={`font-telemetry text-[11px] ${
                          isConfirmed
                            ? "text-[#10B981]"
                            : isPending
                              ? "text-[#F59E0B]"
                              : "text-[#64748B]"
                        }`}
                      >
                        {b.status} · {b.seat_count} seat
                        {b.seat_count === 1 ? "" : "s"}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={1.5} />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}