"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Building2,
  Clock,
  Film,
  Play,
  Radio,
  Star,
  Ticket,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  CatalogGroup,
  EventItem,
  formatRuntime,
  formatShowtime,
} from "@/lib/api";

interface CinemaCurtainProps {
  groups: CatalogGroup[];
  onOpenGroup: (group: CatalogGroup) => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

function shortHallName(name: string): string {
  return name.split("—")[0]?.trim() || name;
}

function pickDiverseShowtimes(showtimes: EventItem[], maxCount = 4): EventItem[] {
  const sorted = [...showtimes].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  );
  const seenHalls = new Set<string>();
  const primary: EventItem[] = [];
  const rest: EventItem[] = [];

  for (const ev of sorted) {
    if (!seenHalls.has(ev.venue.id)) {
      seenHalls.add(ev.venue.id);
      primary.push(ev);
    } else {
      rest.push(ev);
    }
  }

  return [...primary, ...rest].slice(0, maxCount);
}

function CurtainRow({
  rowGroups,
  onOpenGroup,
  onWatchTrailer,
}: {
  rowGroups: CatalogGroup[];
  onOpenGroup: (group: CatalogGroup) => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}) {
  const [activeKey, setActiveKey] = useState<string>(rowGroups[0]?.key ?? "");

  useEffect(() => {
    if (!rowGroups.some((g) => g.key === activeKey)) {
      setActiveKey(rowGroups[0]?.key ?? "");
    }
  }, [rowGroups, activeKey]);

  const expandedGrow =
    rowGroups.length <= 2 ? 1.8 : rowGroups.length <= 4 ? 2.8 : 3.8;

  return (
    <div className="relative">
      {/* Desktop: Full-Width Expanding Cinema Curtain */}
      <div className="hidden h-[500px] w-full gap-2.5 lg:flex">
        {rowGroups.map((group) => {
          const isActive = group.key === activeKey;
          const ev = group.primary;
          const runtime = formatRuntime(ev.runtime_mins);
          const hallCount = new Set(group.showtimes.map((s) => s.venue.id)).size;
          const quickSlots = pickDiverseShowtimes(group.showtimes, 4);

          return (
            <motion.article
              key={group.key}
              onMouseEnter={() => setActiveKey(group.key)}
              onClick={() => {
                if (!isActive) {
                  setActiveKey(group.key);
                }
              }}
              initial={false}
              animate={{
                flexGrow: isActive ? expandedGrow : 1,
              }}
              transition={{ duration: 0.52, ease: EASE_CINEMA }}
              style={{ flexBasis: 0 }}
              className={`group/panel relative min-w-[96px] overflow-hidden rounded-[14px] border transition-colors duration-500 ${
                isActive
                  ? "cursor-default border-[#E5A93C]/40 shadow-[0_28px_60px_-20px_rgba(0,0,0,0.9),0_0_40px_-14px_rgba(229,169,60,0.28)]"
                  : "cursor-pointer border-white/[0.06] hover:border-white/20"
              }`}
            >
              {/* Base Poster Layer (crisp when collapsed, softly dimmed behind widescreen when expanded) */}
              <div className="poster-stage-wash absolute inset-0">
                {ev.poster_url ? (
                  <img
                    src={ev.poster_url}
                    alt={ev.title}
                    loading="lazy"
                    className={`h-full w-full object-cover object-top transition-all duration-700 ease-out ${
                      isActive
                        ? "scale-[1.03] opacity-25 blur-[2px]"
                        : "opacity-80 group-hover/panel:scale-[1.04] group-hover/panel:opacity-95"
                    }`}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Film className="h-8 w-8 text-[#E5A93C]/40" strokeWidth={1.25} />
                  </div>
                )}
              </div>

              {/* Expanded Widescreen Scene Cross-Dissolve */}
              <AnimatePresence>
                {isActive && (ev.backdrop_url || ev.poster_url) && (
                  <motion.div
                    initial={{ opacity: 0, scale: 1.05 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.55, ease: EASE_CINEMA }}
                    className="pointer-events-none absolute inset-0"
                  >
                    <img
                      src={ev.backdrop_url || ev.poster_url!}
                      alt={ev.title}
                      className="h-full w-full object-cover object-[center_20%] opacity-65"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Overhead Warm Cinema Lobby Downlight Cone */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 h-32 transition-opacity duration-500 ${
                  isActive ? "opacity-100" : "opacity-55 group-hover/panel:opacity-90"
                }`}
                style={{
                  background:
                    "radial-gradient(ellipse 85% 65% at 50% 0%, rgba(229, 169, 60, 0.22), transparent 72%)",
                }}
              />

              {/* Theatrical Bottom & Side Scrims */}
              <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
                  isActive ? "opacity-100" : "opacity-80"
                }`}
                style={{
                  background: isActive
                    ? "linear-gradient(180deg, rgba(11,14,20,0.45) 0%, rgba(11,14,20,0.22) 34%, rgba(11,14,20,0.92) 72%, rgba(11,14,20,0.98) 100%)"
                    : "linear-gradient(180deg, rgba(11,14,20,0.35) 0%, rgba(11,14,20,0.1) 45%, rgba(11,14,20,0.92) 100%)",
                }}
              />

              {/* Subtle Top Brass Rim Light */}
              <div
                className={`pointer-events-none absolute inset-x-6 top-0 h-[2px] rounded-full transition-opacity duration-500 ${
                  isActive ? "opacity-100" : "opacity-0 group-hover/panel:opacity-60"
                }`}
                style={{
                  background:
                    "linear-gradient(90deg, transparent, rgba(229,169,60,0.85), transparent)",
                }}
              />

              {/* Top Corner Signal Pill */}
              <div className="absolute left-3.5 right-3.5 top-3.5 z-10 flex items-center justify-between gap-2">
                {group.hasFlashSale ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E5A93C]/45 bg-[#0B0E14]/75 px-2.5 py-0.5 font-telemetry text-[10px] text-[#E5A93C] backdrop-blur-md">
                    <Radio className="h-2.5 w-2.5 animate-pulse" strokeWidth={1.75} />
                    {isActive ? "Flash queue live" : "Queue"}
                  </span>
                ) : ev.rating ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0B0E14]/75 px-2.5 py-0.5 font-telemetry text-[10px] text-[#F8FAFC] backdrop-blur-md">
                    <Star className="h-2.5 w-2.5 fill-[#E5A93C] text-[#E5A93C]" />
                    {ev.rating.toFixed(1)}
                  </span>
                ) : (
                  <span />
                )}

                {isActive && ev.trailer_key && (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.25, delay: 0.1 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onWatchTrailer(ev.trailer_key!, ev.title);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#0B0E14]/75 px-3 py-1 text-[11px] font-medium text-[#F1F5F9] backdrop-blur-md transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
                  >
                    <Play className="h-3 w-3 fill-current text-[#E5A93C]" />
                    Trailer
                  </motion.button>
                )}
              </div>

              {/* Collapsed Resting Label */}
              {!isActive && (
                <div className="pointer-events-none absolute inset-x-3 bottom-4 z-10">
                  <div className="font-telemetry text-[10px] text-[#E5A93C]/90">
                    {group.showtimes.length} shows
                  </div>
                  <h3 className="font-plate mt-0.5 line-clamp-2 text-lg leading-tight text-[#F8FAFC] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                    {ev.title}
                  </h3>
                </div>
              )}

              {/* Expanded Curtain Content */}
              <AnimatePresence>
                {isActive && (
                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.34, delay: 0.08, ease: EASE_CINEMA }}
                    className="absolute inset-x-0 bottom-0 z-10 p-6"
                  >
                    {/* Metadata Ribbon */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-telemetry text-[11px] text-[#CBD5E1]">
                      {ev.rating && group.hasFlashSale && (
                        <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                          <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                          {ev.rating.toFixed(1)}
                        </span>
                      )}
                      {runtime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#94A3B8]" strokeWidth={1.5} />
                          {runtime}
                        </span>
                      )}
                      {ev.genres && ev.genres.length > 0 && (
                        <>
                          <span className="text-white/25">·</span>
                          <span className="text-[#94A3B8]">
                            {ev.genres.slice(0, 2).join(" / ")}
                          </span>
                        </>
                      )}
                      <span className="text-white/25">·</span>
                      <span className="inline-flex items-center gap-1 text-[#E5A93C]">
                        <Building2 className="h-3 w-3" strokeWidth={1.5} />
                        {hallCount} {hallCount === 1 ? "hall" : "halls"}
                      </span>
                    </div>

                    {/* Serif Title + Synopsis */}
                    <h3 className="font-plate mt-1.5 text-3xl leading-[1.06] text-[#F8FAFC] drop-shadow-[0_4px_20px_rgba(0,0,0,0.75)]">
                      {ev.title}
                    </h3>
                    <p className="mt-2 line-clamp-2 max-w-[48ch] text-xs leading-relaxed text-[#CBD5E1]/85">
                      {ev.description}
                    </p>

                    {/* Direct Showtime Stubs Across Halls */}
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {quickSlots.map((slot) => (
                        <Link
                          key={slot.id}
                          href={
                            slot.queue_enabled
                              ? `/events/${slot.id}/queue`
                              : `/events/${slot.id}`
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="group/slot flex items-center justify-between gap-2 rounded-[7px] border border-white/[0.11] bg-[#0B0E14]/75 px-3 py-2 backdrop-blur-md transition-all duration-200 hover:border-[#E5A93C]/60 hover:bg-[#131823]/95"
                        >
                          <div className="min-w-0">
                            <div className="font-telemetry text-xs font-semibold text-[#F8FAFC] group-hover/slot:text-[#E5A93C]">
                              {formatShowtime(slot.starts_at)}
                            </div>
                            <div className="truncate text-[10px] text-[#94A3B8]">
                              {shortHallName(slot.venue.name)}
                            </div>
                          </div>
                          <span className="font-telemetry shrink-0 rounded-[3px] border border-[#E5A93C]/25 bg-[#E5A93C]/10 px-1.5 py-0.5 text-[9px] text-[#E5A93C]">
                            {slot.format_label ?? "2D"}
                          </span>
                        </Link>
                      ))}
                    </div>

                    {/* Bottom Action Strip */}
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenGroup(group);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#E5A93C] px-4 py-2 text-xs font-semibold text-[#0B0E14] shadow-[0_8px_24px_-6px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58]"
                      >
                        <Ticket className="h-3.5 w-3.5" strokeWidth={1.75} />
                        All {group.showtimes.length} showtimes
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>

                      <span className="font-telemetry text-[10px] text-[#94A3B8]">
                        {group.formats.slice(0, 3).join(" · ")}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.article>
          );
        })}
      </div>

      {/* Subtle Mirrored Lobby Floor Reflection (Desktop) */}
      <div
        className="pointer-events-none mx-8 mt-2 hidden h-6 rounded-full blur-xl lg:block"
        style={{
          background:
            "radial-gradient(ellipse 65% 100% at 50% 0%, rgba(229, 169, 60, 0.14), transparent 75%)",
        }}
      />

      {/* Mobile / Tablet Responsive Theater Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:hidden">
        {rowGroups.map((group) => {
          const ev = group.primary;
          const runtime = formatRuntime(ev.runtime_mins);
          return (
            <div
              key={group.key}
              onClick={() => onOpenGroup(group)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpenGroup(group);
                }
              }}
              className="relative overflow-hidden rounded-[12px] border border-white/10 bg-[#131823]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                {(ev.backdrop_url || ev.poster_url) && (
                  <img
                    src={ev.backdrop_url || ev.poster_url!}
                    alt={ev.title}
                    className="h-full w-full object-cover object-[center_20%] opacity-75"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/45 to-transparent" />
                <div className="absolute inset-x-4 bottom-3">
                  <div className="flex items-center gap-2 font-telemetry text-[10px] text-[#E5A93C]">
                    {ev.rating && <span>★ {ev.rating.toFixed(1)}</span>}
                    {runtime && <span className="text-[#CBD5E1]">· {runtime}</span>}
                    <span className="text-[#94A3B8]">
                      · {group.showtimes.length} showtimes
                    </span>
                  </div>
                  <h3 className="font-plate mt-0.5 text-2xl leading-tight text-[#F8FAFC]">
                    {ev.title}
                  </h3>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CinemaCurtain({
  groups,
  onOpenGroup,
  onWatchTrailer,
}: CinemaCurtainProps) {
  // Keep up to 7 movies in one sweeping lobby curtain; chunk cleanly if more exist
  const rows = useMemo(() => {
    if (groups.length <= 7) return [groups];
    const chunked: CatalogGroup[][] = [];
    for (let i = 0; i < groups.length; i += 6) {
      chunked.push(groups.slice(i, i + 6));
    }
    return chunked;
  }, [groups]);

  return (
    <div className="space-y-6">
      {rows.map((row, idx) => (
        <CurtainRow
          key={`curtain-row-${idx}-${row.map((r) => r.key).join("|")}`}
          rowGroups={row}
          onOpenGroup={onOpenGroup}
          onWatchTrailer={onWatchTrailer}
        />
      ))}
    </div>
  );
}