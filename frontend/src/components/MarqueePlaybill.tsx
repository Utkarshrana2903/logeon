"use client";

import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Clock,
  Film,
  MapPin,
  Play,
  Radio,
  Star,
} from "lucide-react";
import Link from "next/link";

import {
  CatalogGroup,
  EventItem,
  formatRuntime,
  formatShortDay,
  formatShowtime,
} from "@/lib/api";

interface MarqueePlaybillProps {
  groups: CatalogGroup[];
  onOpenGroup: (group: CatalogGroup) => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface HallBucket {
  venueId: string;
  venueName: string;
  city: string;
  capacity: number;
  slots: EventItem[];
}

function groupShowtimesByHall(showtimes: EventItem[]): HallBucket[] {
  const map = new Map<string, HallBucket>();
  for (const ev of showtimes) {
    const existing = map.get(ev.venue.id);
    if (!existing) {
      map.set(ev.venue.id, {
        venueId: ev.venue.id,
        venueName: ev.venue.name,
        city: ev.venue.city,
        capacity: ev.venue.total_capacity,
        slots: [ev],
      });
    } else {
      existing.slots.push(ev);
    }
  }
  return Array.from(map.values()).map((bucket) => ({
    ...bucket,
    slots: [...bucket.slots].sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    ),
  }));
}

export function MarqueePlaybill({
  groups,
  onOpenGroup,
  onWatchTrailer,
}: MarqueePlaybillProps) {
  return (
    <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
      {groups.map((group, idx) => {
        const ev = group.primary;
        const runtime = formatRuntime(ev.runtime_mins);
        const halls = groupShowtimesByHall(group.showtimes);

        return (
          <motion.article
            key={group.key}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.36, delay: idx * 0.04, ease: EASE_CINEMA }}
            className="group/row relative overflow-hidden py-7 transition-colors duration-500"
          >
            {/* Ambient Hover Glow pulled from the Movie's Backdrop */}
            <div className="pointer-events-none absolute -inset-x-6 inset-y-0 opacity-0 transition-opacity duration-500 group-hover/row:opacity-100">
              {ev.backdrop_url ? (
                <img
                  src={ev.backdrop_url}
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full scale-110 object-cover opacity-[0.14] blur-2xl"
                />
              ) : (
                <div className="h-full w-full bg-[radial-gradient(ellipse_at_25%_50%,rgba(229,169,60,0.12),transparent_65%)]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/90 via-[#0B0E14]/65 to-[#0B0E14]/95" />
            </div>

            <div className="relative z-10 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left 5 Cols: Floating Borderless Poster + Serif Billing */}
              <div className="flex items-start gap-5 lg:col-span-5">
                <button
                  type="button"
                  onClick={() => onOpenGroup(group)}
                  className="poster-stage-wash relative h-[156px] w-[106px] shrink-0 overflow-hidden rounded-[8px] shadow-[0_18px_36px_-10px_rgba(0,0,0,0.85)] ring-1 ring-white/10 transition-transform duration-300 group-hover/row:-translate-y-1 group-hover/row:ring-[#E5A93C]/45"
                >
                  {ev.poster_url ? (
                    <img
                      src={ev.poster_url}
                      alt={ev.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Film className="h-6 w-6 text-[#E5A93C]/60" strokeWidth={1.5} />
                    </div>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-telemetry text-[11px] text-[#94A3B8]">
                    {ev.rating && (
                      <span className="inline-flex items-center gap-1 font-medium text-[#FDE68A]">
                        <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                        {ev.rating.toFixed(1)}
                      </span>
                    )}
                    {runtime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#64748B]" strokeWidth={1.5} />
                        {runtime}
                      </span>
                    )}
                    {group.hasFlashSale && (
                      <span className="inline-flex items-center gap-1 text-[#10B981]">
                        <Radio className="h-3 w-3" strokeWidth={1.5} />
                        Flash queue
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenGroup(group)}
                    className="mt-1 block text-left"
                  >
                    <h3 className="font-plate text-3xl leading-[1.08] text-[#F8FAFC] transition-colors group-hover/row:text-[#E5A93C]">
                      {ev.title}
                    </h3>
                  </button>

                  {ev.genres && ev.genres.length > 0 && (
                    <div className="mt-1.5 font-telemetry text-[11px] text-[#64748B]">
                      {ev.genres.slice(0, 3).join(" · ")}
                    </div>
                  )}

                  <p className="mt-2 line-clamp-2 max-w-[44ch] text-xs leading-relaxed text-[#94A3B8]">
                    {ev.description}
                  </p>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenGroup(group)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#E5A93C] transition-colors hover:text-[#FDE68A]"
                    >
                      Live seat counts
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>

                    {ev.trailer_key && (
                      <>
                        <span className="text-white/15">·</span>
                        <button
                          type="button"
                          onClick={() => onWatchTrailer(ev.trailer_key!, ev.title)}
                          className="inline-flex items-center gap-1 text-xs text-[#94A3B8] transition-colors hover:text-[#F1F5F9]"
                        >
                          <Play className="h-3 w-3 fill-current text-[#E5A93C]" />
                          Watch trailer
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right 7 Cols: Live Box-Office Showtime Matrix Grouped by Cinema Hall */}
              <div className="space-y-4 lg:col-span-7 lg:border-l lg:border-white/[0.06] lg:pl-7">
                {halls.map((hall) => (
                  <div
                    key={hall.venueId}
                    className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-[200px]">
                      <div className="font-display text-sm font-medium text-[#E2E8F0]">
                        {hall.venueName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-telemetry text-[10px] text-[#64748B]">
                        <MapPin className="h-3 w-3" strokeWidth={1.5} />
                        <span>{hall.city}</span>
                        <span>·</span>
                        <span>{hall.capacity} seats</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {hall.slots.map((slot) => (
                        <Link
                          key={slot.id}
                          href={
                            slot.queue_enabled
                              ? `/events/${slot.id}/queue`
                              : `/events/${slot.id}`
                          }
                          className="group/stub relative flex items-center gap-2.5 rounded-[7px] border border-white/[0.1] bg-[#131823]/75 px-3.5 py-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E5A93C]/65 hover:bg-[#1A2233] hover:shadow-[0_8px_20px_-8px_rgba(229,169,60,0.4)]"
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              slot.queue_enabled
                                ? "bg-[#06B6D4] shadow-[0_0_6px_rgba(6,182,212,0.85)]"
                                : "bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.75)]"
                            }`}
                          />
                          <div>
                            <div className="font-telemetry text-xs font-semibold text-[#F8FAFC] group-hover/stub:text-[#E5A93C]">
                              {formatShowtime(slot.starts_at)}
                            </div>
                            <div className="font-telemetry text-[9px] text-[#64748B]">
                              {slot.format_label ?? "2D"} ·{" "}
                              {formatShortDay(slot.starts_at)}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.article>
        );
      })}
    </div>
  );
}