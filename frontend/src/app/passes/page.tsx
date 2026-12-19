"use client";

import { ArrowRight, Calendar, MapPin, Ticket } from "lucide-react";
import Link from "next/link";

import { formatEventDate, formatMoney } from "@/lib/api";
import { useBookingHistoryStore } from "@/store/bookingHistoryStore";

export default function PassesPage() {
  const bookings = useBookingHistoryStore((s) => s.bookings);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div
        className="border-b pb-6"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <h1 className="font-display text-2xl font-semibold text-[#F1F5F9]">
          My passes
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Confirmed orders placed from this browser. Open any order to view QR passes or
          download PDFs.
        </p>
      </div>

      {bookings.length === 0 ? (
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
            No confirmed passes yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#94A3B8]">
            Reserve seats on an upcoming live show and complete checkout to generate your
            HMAC-signed QR and PDF tickets.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-[4px] bg-[#E5A93C] px-4 py-2 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
          >
            Browse live events
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {bookings.map((b) => (
            <Link
              key={b.bookingId}
              href={`/bookings/${b.bookingId}`}
              className="flex flex-col justify-between gap-4 rounded-[8px] border p-5 transition-crisp hover:border-white/20 sm:flex-row sm:items-center"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div>
                <div className="font-display text-base font-semibold text-[#F1F5F9]">
                  {b.eventTitle}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                    {b.venueName}, {b.city}
                  </span>
                  <span className="font-telemetry flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                    {formatEventDate(b.startsAt)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-5">
                <div className="text-left sm:text-right">
                  <div className="font-telemetry text-sm font-semibold text-[#F1F5F9]">
                    {formatMoney(b.totalMinor, b.currency)}
                  </div>
                  <div className="font-telemetry text-[11px] text-[#10B981]">
                    {b.seatCount} pass{b.seatCount === 1 ? "" : "es"} issued
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}