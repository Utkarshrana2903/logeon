"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  MapPin,
  Play,
  Radio,
  Star,
  Ticket,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  apiFetch,
  CatalogGroup,
  EventItem,
  EventSeatMap,
  formatMoney,
  formatRuntime,
  formatShortDay,
  formatShowtime,
} from "@/lib/api";

interface ShowtimeModalProps {
  group: CatalogGroup | null;
  onClose: () => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}

const EASE_CRISP: [number, number, number, number] = [0.16, 1, 0.3, 1];

function shortHallLabel(name: string): string {
  return name.split("—")[0]?.trim() || name;
}

function ShowtimeChip({
  event,
  onSelect,
}: {
  event: EventItem;
  onSelect: () => void;
}) {
  const seatQuery = useQuery({
    queryKey: ["seat-map-summary", event.id],
    queryFn: () => apiFetch<EventSeatMap>(`/events/${event.id}/seats`),
    staleTime: 10_000,
  });

  const stats = seatQuery.data;
  const minPrice = stats?.seats.length
    ? Math.min(...stats.seats.map((s) => s.price_minor))
    : null;
  const availabilityPct = stats
    ? Math.round((stats.available_count / Math.max(stats.total_seats, 1)) * 100)
    : 100;

  return (
    <div
      className="flex flex-col justify-between gap-3 rounded-[6px] border p-3.5 transition-crisp hover:border-white/25"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-telemetry text-base font-semibold text-[#F1F5F9]">
            {formatShowtime(event.starts_at)}
          </span>
          <span className="font-telemetry rounded-[3px] border border-[#E5A93C]/35 bg-[#E5A93C]/10 px-2 py-0.5 text-[10px] font-medium text-[#E5A93C]">
            {event.format_label ?? "2D"}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2 font-telemetry text-[11px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3 text-[#64748B]" strokeWidth={1.5} />
            {formatShortDay(event.starts_at)}
          </span>
          {minPrice !== null && (
            <span className="text-[#F1F5F9]">
              From {formatMoney(minPrice, event.currency)}
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 font-telemetry text-[11px]">
          {stats ? (
            <span
              className={
                availabilityPct > 35
                  ? "text-[#10B981]"
                  : availabilityPct > 10
                    ? "text-[#F59E0B]"
                    : "text-[#EF4444]"
              }
            >
              {stats.available_count} / {stats.total_seats} open
            </span>
          ) : (
            <span className="text-[#64748B]">Checking live seats...</span>
          )}

          {event.queue_enabled && (
            <span className="inline-flex items-center gap-1 text-[10px] text-[#06B6D4]">
              <Radio className="h-2.5 w-2.5" strokeWidth={1.5} />
              Flash queue
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        {event.queue_enabled && (
          <Link
            href={`/events/${event.id}/queue`}
            onClick={onSelect}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-[4px] bg-[#E5A93C] px-2.5 py-1.5 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
          >
            Queue
            <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
          </Link>
        )}
        <Link
          href={`/events/${event.id}`}
          onClick={onSelect}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium transition-crisp ${
            event.queue_enabled
              ? "border border-white/15 bg-[#1C2333] text-[#F1F5F9] hover:border-white/25 hover:bg-white/10"
              : "bg-[#E5A93C] text-[#0B0E14] hover:bg-[#EEB854]"
          }`}
        >
          <Ticket className="h-3.5 w-3.5" strokeWidth={1.5} />
          Select seats
        </Link>
      </div>
    </div>
  );
}

export function ShowtimeModal({
  group,
  onClose,
  onWatchTrailer,
}: ShowtimeModalProps) {
  const [selectedHallId, setSelectedHallId] = useState<string>("ALL");

  useEffect(() => {
    setSelectedHallId("ALL");
  }, [group?.key]);

  useEffect(() => {
    if (!group) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [group, onClose]);

  const hallGroups = useMemo(() => {
    if (!group) return [];
    const byHall = new Map<
      string,
      {
        venueId: string;
        venueName: string;
        city: string;
        capacity: number;
        venueType: string;
        events: EventItem[];
      }
    >();

    for (const ev of group.showtimes) {
      const existing = byHall.get(ev.venue.id);
      if (!existing) {
        byHall.set(ev.venue.id, {
          venueId: ev.venue.id,
          venueName: ev.venue.name,
          city: ev.venue.city,
          capacity: ev.venue.total_capacity,
          venueType: ev.venue.venue_type ?? "ARENA",
          events: [ev],
        });
      } else {
        existing.events.push(ev);
      }
    }

    return Array.from(byHall.values()).map((h) => ({
      ...h,
      events: [...h.events].sort(
        (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
      ),
    }));
  }, [group]);

  const visibleHalls = useMemo(() => {
    if (selectedHallId === "ALL") return hallGroups;
    return hallGroups.filter((h) => h.venueId === selectedHallId);
  }, [hallGroups, selectedHallId]);

  const primary = group?.primary;
  const runtime = formatRuntime(primary?.runtime_mins);

  return (
    <AnimatePresence>
      {group && primary && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.24, ease: EASE_CRISP }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[8px] border"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
            }}
          >
            {/* Top 16:9 Backdrop Banner */}
            <div className="poster-stage-wash relative aspect-[16/7] w-full overflow-hidden border-b border-white/10">
              {primary.backdrop_url ? (
                <img
                  src={primary.backdrop_url}
                  alt={primary.title}
                  className="h-full w-full object-cover opacity-55"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-[#131823] via-[#131823]/55 to-transparent" />

              <button
                type="button"
                onClick={onClose}
                className="absolute right-4 top-4 rounded-[4px] border border-white/15 bg-[#0B0E14]/80 p-1.5 text-[#94A3B8] backdrop-blur-md transition-crisp hover:border-white/30 hover:text-[#F1F5F9]"
                aria-label="Close showtimes"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>

              <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-telemetry text-[11px] text-[#E5A93C]">
                    <span>{primary.category ?? "EVENT"}</span>
                    {primary.rating && (
                      <>
                        <span className="text-[#64748B]">·</span>
                        <span className="inline-flex items-center gap-1 text-[#F1F5F9]">
                          <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                          {primary.rating.toFixed(1)}
                        </span>
                      </>
                    )}
                    {runtime && (
                      <>
                        <span className="text-[#64748B]">·</span>
                        <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                          <Clock className="h-3 w-3" strokeWidth={1.5} />
                          {runtime}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="font-plate mt-1 text-3xl leading-tight text-[#F1F5F9]">
                    {primary.title}
                  </h2>
                </div>

                {primary.trailer_key && (
                  <button
                    type="button"
                    onClick={() => onWatchTrailer(primary.trailer_key!, primary.title)}
                    className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/20 bg-[#0B0E14]/80 px-3 py-1.5 text-xs font-medium text-[#F1F5F9] backdrop-blur-md transition-crisp hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Watch trailer
                  </button>
                )}
              </div>
            </div>

            {/* Body: Synopsis + Cinema Hall Selector + Grouped Showtimes */}
            <div className="p-6">
              {primary.genres && primary.genres.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {primary.genres.map((g) => (
                    <span
                      key={g}
                      className="rounded-[3px] border border-white/10 bg-[#0B0E14] px-2 py-0.5 text-[11px] text-[#94A3B8]"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}

              <p className="max-w-[70ch] text-sm leading-relaxed text-[#94A3B8]">
                {primary.description}
              </p>

              {/* Cinema Hall Filter Bar */}
              <div className="mt-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                    <Building2 className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                    Choose cinema hall & showtime ({hallGroups.length}{" "}
                    {hallGroups.length === 1 ? "venue" : "halls"})
                  </h3>
                  <span className="font-telemetry text-[11px] text-[#64748B]">
                    {primary.venue.city} · Live seat telemetry
                  </span>
                </div>

                {hallGroups.length > 1 && (
                  <div className="mb-4 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedHallId("ALL")}
                      className={`rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-crisp ${
                        selectedHallId === "ALL"
                          ? "border-[#E5A93C] bg-[#E5A93C] text-[#0B0E14]"
                          : "border-white/10 bg-[#0B0E14] text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                      }`}
                    >
                      All halls ({hallGroups.length})
                    </button>

                    {hallGroups.map((hall) => {
                      const active = selectedHallId === hall.venueId;
                      return (
                        <button
                          key={hall.venueId}
                          type="button"
                          onClick={() => setSelectedHallId(hall.venueId)}
                          className={`rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-crisp ${
                            active
                              ? "border-[#E5A93C] bg-[#E5A93C] text-[#0B0E14]"
                              : "border-white/10 bg-[#0B0E14] text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                          }`}
                        >
                          {shortHallLabel(hall.venueName)}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-4">
                  {visibleHalls.map((hall) => (
                    <div
                      key={hall.venueId}
                      className="rounded-[6px] border p-4"
                      style={{
                        backgroundColor: "rgba(11, 14, 20, 0.55)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-semibold text-[#F1F5F9]">
                            {hall.venueName}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#94A3B8]">
                            <span className="inline-flex items-center gap-1">
                              <MapPin
                                className="h-3 w-3 text-[#64748B]"
                                strokeWidth={1.5}
                              />
                              {hall.city}
                            </span>
                            <span className="text-[#64748B]">·</span>
                            <span className="font-telemetry">
                              {hall.capacity} seats
                            </span>
                          </div>
                        </div>

                        <span className="font-telemetry rounded-[3px] border border-white/10 bg-[#131823] px-2 py-0.5 text-[10px] text-[#94A3B8]">
                          {hall.events.length}{" "}
                          {hall.events.length === 1 ? "showtime" : "showtimes"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {hall.events.map((ev) => (
                          <ShowtimeChip
                            key={ev.id}
                            event={ev}
                            onSelect={onClose}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}