"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Calendar, MapPin, Radio, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  apiFetch,
  checkBackendHealth,
  EventItem,
  EventSeatMap,
  formatEventDate,
} from "@/lib/api";

function EventPosterCard({ event }: { event: EventItem }) {
  const seatSummaryQuery = useQuery({
    queryKey: ["seat-map-summary", event.id],
    queryFn: () => apiFetch<EventSeatMap>(`/events/${event.id}/seats`),
    staleTime: 10_000,
  });

  const stats = seatSummaryQuery.data;
  const bookedPct = stats
    ? Math.round((stats.booked_count / Math.max(stats.total_seats, 1)) * 100)
    : 0;
  const heldPct = stats
    ? Math.round((stats.held_count / Math.max(stats.total_seats, 1)) * 100)
    : 0;

  const year = new Date(event.starts_at).getFullYear();

  return (
    <article
      className="grid grid-cols-1 overflow-hidden rounded-[8px] border lg:grid-cols-12"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Left: Editorial Concert Poster Plate */}
      <div
        className="poster-stage-wash relative flex min-h-[260px] flex-col justify-between border-b p-6 lg:col-span-4 lg:border-b-0 lg:border-r"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {/* Architectural amphitheater arcs */}
        <svg
          viewBox="0 0 320 220"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
          aria-hidden="true"
        >
          <path
            d="M 20 200 Q 160 110 300 200"
            fill="none"
            stroke="rgba(229,169,60,0.45)"
            strokeWidth="1"
          />
          <path
            d="M 55 200 Q 160 135 265 200"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1"
          />
          <path
            d="M 90 200 Q 160 158 230 200"
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="1"
          />
        </svg>

        <div className="relative flex items-center justify-between">
          <span className="font-telemetry text-[11px] text-[#E5A93C]">
            {event.venue.city} · {year}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#10B981]/30 bg-[#0B0E14]/80 px-2 py-0.5 font-telemetry text-[11px] text-[#10B981]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            {event.status === "LIVE" ? "On sale" : event.status}
          </span>
        </div>

        <div className="relative my-6">
          <div className="font-telemetry text-[11px] text-[#94A3B8]">
            Live world tour
          </div>
          <h2 className="font-plate mt-1 text-4xl leading-[1.05] text-[#F1F5F9]">
            {event.title}
          </h2>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-3 font-telemetry text-[11px] text-[#94A3B8]">
          <span>{event.venue.name}</span>
          <span>{event.venue.total_capacity} seats</span>
        </div>
      </div>

      {/* Right: Box-Office Details & Live Inventory */}
      <div className="flex flex-col justify-between p-6 lg:col-span-8 lg:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {event.queue_enabled && (
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E5A93C]/30 bg-[#E5A93C]/10 px-2.5 py-0.5 text-xs text-[#E5A93C]">
                <Radio className="h-3 w-3" strokeWidth={1.5} />
                Flash-sale waiting room active
              </span>
            )}
            <span className="font-telemetry rounded-[4px] border border-white/10 bg-[#0B0E14] px-2.5 py-0.5 text-xs text-[#94A3B8]">
              10-min seat holds
            </span>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
            {event.description}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#94A3B8]">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
              {event.venue.name}, {event.venue.city}
            </span>
            <span className="font-telemetry flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
              {formatEventDate(event.starts_at)}
            </span>
            <span className="font-telemetry flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
              {event.venue.total_capacity} capacity
            </span>
          </div>

          {/* Pricing Tiers Matrix */}
          <div className="mt-6 grid grid-cols-3 gap-3">
            {[
              { name: "Floor VIP", rows: "Rows A–B", price: "₹4,999", accent: true },
              { name: "Lower Bowl", rows: "Rows C–F", price: "₹2,499", accent: false },
              { name: "Upper Balcony", rows: "Rows G–J", price: "₹1,299", accent: false },
            ].map((tier) => (
              <div
                key={tier.name}
                className="rounded-[4px] border px-3.5 py-2.5"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: tier.accent
                    ? "rgba(229, 169, 60, 0.35)"
                    : "var(--border-hairline)",
                }}
              >
                <div className="text-xs font-medium text-[#F1F5F9]">{tier.name}</div>
                <div className="font-telemetry mt-0.5 text-[11px] text-[#64748B]">
                  {tier.rows}
                </div>
                <div
                  className={`font-telemetry mt-1.5 text-sm font-semibold ${
                    tier.accent ? "text-[#E5A93C]" : "text-[#F1F5F9]"
                  }`}
                >
                  {tier.price}
                </div>
              </div>
            ))}
          </div>

          {/* Live Availability Bar */}
          <div className="mt-6">
            <div className="mb-1.5 flex items-center justify-between font-telemetry text-xs">
              <span className="text-[#94A3B8]">
                {stats ? (
                  <>
                    <strong className="text-[#10B981]">{stats.available_count}</strong> of{" "}
                    {stats.total_seats} seats available
                  </>
                ) : (
                  "Checking live inventory..."
                )}
              </span>
              {stats && (
                <span className="text-[#64748B]">
                  {stats.held_count} held · {stats.booked_count} sold
                </span>
              )}
            </div>
            <div className="flex h-1.5 w-full overflow-hidden rounded-[2px] bg-[#0B0E14]">
              <div
                className="h-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${bookedPct}%` }}
              />
              <div
                className="h-full bg-[#F59E0B] transition-all duration-300"
                style={{ width: `${heldPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Action Row */}
        <div
          className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t pt-5"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <span className="font-telemetry text-[11px] text-[#64748B]">
            Real-time SSE seat map · Single-use HMAC QR passes
          </span>

          <div className="flex flex-wrap items-center gap-2.5">
            {event.queue_enabled && (
              <Link
                href={`/events/${event.id}/queue`}
                className="inline-flex items-center gap-2 rounded-[4px] bg-[#E5A93C] px-4 py-2.5 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
              >
                Join waiting room
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
            )}
            <Link
              href={`/events/${event.id}`}
              className="inline-flex items-center gap-2 rounded-[4px] border border-white/15 bg-[#1C2333] px-4 py-2.5 text-sm font-medium text-[#F1F5F9] transition-crisp hover:border-white/25 hover:bg-white/10"
            >
              Select seats
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function HomePage() {
  const [filter, setFilter] = useState<"ALL" | "FLASH">("ALL");

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: checkBackendHealth,
    refetchInterval: 30_000,
  });

  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: () => apiFetch<EventItem[]>("/events"),
  });

  const filteredEvents = (eventsQuery.data ?? []).filter((ev) =>
    filter === "FLASH" ? ev.queue_enabled : true
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      {/* Compact Box-Office Header Band */}
      <div
        className="flex flex-col justify-between gap-4 border-b pb-8 sm:flex-row sm:items-end"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#F1F5F9]">
            Box office
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[#94A3B8]">
            Upcoming arena performances with fair FIFO flash-sale queues and live seat
            availability.
          </p>
        </div>

        <div
          className="flex items-center gap-2 rounded-[4px] border px-3 py-1.5 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              healthQuery.isSuccess ? "bg-[#10B981]" : "bg-[#EF4444]"
            }`}
          />
          <span className="font-telemetry text-[#94A3B8]">
            {healthQuery.isSuccess ? "Engine online" : "Engine unreachable"}
          </span>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="mt-6 flex items-center gap-2">
        {(
          [
            { key: "ALL", label: "All performances" },
            { key: "FLASH", label: "Flash-sale queue" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-[4px] border px-3 py-1.5 text-xs font-medium transition-crisp ${
              filter === tab.key
                ? "border-white/20 bg-[#1C2333] text-[#F1F5F9]"
                : "border-transparent bg-transparent text-[#94A3B8] hover:text-[#F1F5F9]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Event Listing */}
      <div className="mt-6 space-y-6">
        {eventsQuery.isLoading && (
          <div
            className="grid grid-cols-1 overflow-hidden rounded-[8px] border lg:grid-cols-12"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="skeleton-pulse h-64 lg:col-span-4" />
            <div className="space-y-4 p-8 lg:col-span-8">
              <div className="skeleton-pulse h-6 w-64 rounded-[4px]" />
              <div className="skeleton-pulse h-4 w-96 rounded-[4px]" />
              <div className="grid grid-cols-3 gap-3 pt-2">
                <div className="skeleton-pulse h-16 rounded-[4px]" />
                <div className="skeleton-pulse h-16 rounded-[4px]" />
                <div className="skeleton-pulse h-16 rounded-[4px]" />
              </div>
            </div>
          </div>
        )}

        {eventsQuery.isError && (
          <div className="rounded-[8px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-5 text-sm text-[#FCA5A5]">
            Could not load events from the FastAPI backend. Ensure Docker Compose is
            running on http://localhost:8000.
          </div>
        )}

        {filteredEvents.map((event) => (
          <EventPosterCard key={event.id} event={event} />
        ))}
      </div>
    </div>
  );
}