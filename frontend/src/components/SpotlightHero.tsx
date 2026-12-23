"use client";

import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowRight,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Play,
  Radio,
  Star,
} from "lucide-react";
import { MouseEvent, useEffect, useState } from "react";

import {
  CatalogGroup,
  formatRuntime,
  formatShortDay,
} from "@/lib/api";

interface SpotlightHeroProps {
  featured: CatalogGroup[];
  engineOnline: boolean;
  hallCount: number;
  onOpenGroup: (group: CatalogGroup) => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SLIDE_MS = 7500;

export function SpotlightHero({
  featured,
  engineOnline,
  hallCount,
  onOpenGroup,
  onWatchTrailer,
}: SpotlightHeroProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  // Subtle stage parallax & 3D poster tilt driven by cursor
  const normX = useMotionValue(0); // -0.5 .. 0.5
  const normY = useMotionValue(0); // -0.5 .. 0.5
  const smoothX = useSpring(normX, { stiffness: 120, damping: 24 });
  const smoothY = useSpring(normY, { stiffness: 120, damping: 24 });

  const bgShiftX = useTransform(smoothX, [-0.5, 0.5], [14, -14]);
  const bgShiftY = useTransform(smoothY, [-0.5, 0.5], [10, -10]);
  const posterRotateY = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const posterRotateX = useTransform(smoothY, [-0.5, 0.5], [8, -8]);
  const glareX = useTransform(smoothX, [-0.5, 0.5], [15, 85]);
  const glareY = useTransform(smoothY, [-0.5, 0.5], [15, 85]);
  const posterGlare = useMotionTemplate`radial-gradient(280px circle at ${glareX}% ${glareY}%, rgba(229, 169, 60, 0.24), transparent 70%)`;

  const count = featured.length;
  const safeIndex = count > 0 ? ((index % count) + count) % count : 0;
  const nextIndex = count > 1 ? (safeIndex + 1) % count : safeIndex;
  const active = featured[safeIndex];
  const nextUp = count > 1 ? featured[nextIndex] : null;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, SLIDE_MS);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (!active) return null;

  const ev = active.primary;
  const runtime = formatRuntime(ev.runtime_mins);
  const uniqueHallsForMovie = new Set(active.showtimes.map((s) => s.venue.id)).size;

  function handleStageMouseMove(e: MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    normX.set((e.clientX - rect.left) / rect.width - 0.5);
    normY.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleStageMouseLeave() {
    setPaused(false);
    normX.set(0);
    normY.set(0);
  }

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseMove={handleStageMouseMove}
      onMouseLeave={handleStageMouseLeave}
      className="relative w-full overflow-hidden border-b border-white/[0.06] bg-[#0B0E14]"
    >
      {/* Layer 1: Ambient Projection Color-Bleed (Ambilight behind stage) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <AnimatePresence initial={false}>
          <motion.div
            key={`ambient-${active.key}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.34 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, ease: EASE_CINEMA }}
            className="absolute -inset-12 scale-110 blur-3xl"
          >
            {ev.backdrop_url ? (
              <img
                src={ev.backdrop_url}
                alt=""
                aria-hidden="true"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-[radial-gradient(ellipse_at_70%_35%,rgba(229,169,60,0.32),transparent_65%)]" />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Layer 2: Full-Bleed Cinema Backdrop with Seamless Cross-Dissolve & Parallax */}
      <motion.div
        style={{ x: bgShiftX, y: bgShiftY }}
        className="pointer-events-none absolute -inset-4 overflow-hidden"
      >
        <AnimatePresence initial={false}>
          <motion.div
            key={`backdrop-${active.key}`}
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1.0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.95, ease: EASE_CINEMA }}
            className="absolute inset-0"
          >
            {ev.backdrop_url ? (
              <motion.img
                src={ev.backdrop_url}
                alt={ev.title}
                initial={{ scale: 1.0 }}
                animate={{ scale: 1.045 }}
                transition={{ duration: 9, ease: "linear" }}
                className="h-full w-full object-cover object-[center_20%] opacity-65"
              />
            ) : (
              <svg
                viewBox="0 0 1440 640"
                className="h-full w-full opacity-50"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="heroArenaGlow" cx="68%" cy="32%" r="60%">
                    <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.34" />
                    <stop offset="55%" stopColor="#E5A93C" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#0B0E14" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="1440" height="640" fill="url(#heroArenaGlow)" />
                <path
                  d="M 420 620 Q 920 220 1400 620"
                  fill="none"
                  stroke="rgba(229,169,60,0.4)"
                  strokeWidth="1.4"
                />
                <path
                  d="M 540 620 Q 920 310 1300 620"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="1"
                />
                <path
                  d="M 660 620 Q 920 390 1200 620"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="1"
                />
              </svg>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Layer 3: Theatrical Auditorium Vignettes & Floor Blend */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/78 to-[#0B0E14]/25" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/25 to-[#0B0E14]/55" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0B0E14]/80 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_center,rgba(229,169,60,0.09),transparent_55%)]" />

      {/* Layer 4: Foreground Theatrical Stage Content */}
      <div className="relative z-10 mx-auto flex min-h-[560px] max-w-[1440px] flex-col justify-between px-6 pb-7 pt-6 sm:min-h-[600px] lg:min-h-[640px] lg:px-10">
        {/* Top Marquee Telemetry Ribbon (replaces the old separate header bar) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5A93C]/35 bg-[#0B0E14]/70 px-3 py-1 font-telemetry text-[11px] font-medium text-[#E5A93C] backdrop-blur-md">
              <Film className="h-3 w-3" strokeWidth={1.5} />
              {ev.category === "MOVIE"
                ? "Now showing"
                : ev.category === "SHOW"
                  ? "Live showcase"
                  : "Arena headliner"}
            </span>

            {active.hasFlashSale && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#0B0E14]/70 px-3 py-1 font-telemetry text-[11px] text-[#10B981] backdrop-blur-md">
                <Radio className="h-3 w-3 animate-pulse" strokeWidth={1.5} />
                Flash-sale queue live
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2.5 rounded-full border border-white/10 bg-[#0B0E14]/65 px-3.5 py-1.5 font-telemetry text-[11px] text-[#94A3B8] backdrop-blur-md sm:inline-flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  engineOnline
                    ? "bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.75)]"
                    : "bg-[#EF4444]"
                }`}
              />
              <span>
                {engineOnline
                  ? `Box office live · Bengaluru${hallCount > 0 ? ` · ${hallCount} halls` : ""}`
                  : "Engine unreachable"}
              </span>
            </div>

            {count > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIndex((i) => (i - 1 + count) % count)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0B0E14]/70 text-[#94A3B8] backdrop-blur-md transition-crisp hover:border-[#E5A93C]/50 hover:text-[#F1F5F9]"
                  aria-label="Previous spotlight"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setIndex((i) => (i + 1) % count)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0B0E14]/70 text-[#94A3B8] backdrop-blur-md transition-crisp hover:border-[#E5A93C]/50 hover:text-[#F1F5F9]"
                  aria-label="Next spotlight"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center Stage: Editorial Copy (Left) + Floating 3D Collector Poster Deck (Right) */}
        <div className="my-auto grid grid-cols-1 items-center gap-8 py-8 lg:grid-cols-12">
          {/* Left 7 Cols: Title, Specs, Synopsis, Primary CTAs */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={`copy-${active.key}`}
                initial={{ opacity: 0, y: 14, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
                transition={{ duration: 0.42, ease: EASE_CINEMA }}
              >
                {/* Genres + Rating Pill Row */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-telemetry text-xs text-[#CBD5E1]">
                  {ev.rating && (
                    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#E5A93C]/30 bg-[#E5A93C]/12 px-2 py-0.5 font-medium text-[#FDE68A]">
                      <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                      {ev.rating.toFixed(1)}
                    </span>
                  )}
                  {runtime && (
                    <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                      <Clock className="h-3.5 w-3.5 text-[#94A3B8]" strokeWidth={1.5} />
                      {runtime}
                    </span>
                  )}
                  {ev.genres && ev.genres.length > 0 && (
                    <>
                      <span className="text-white/25">·</span>
                      <span className="text-[#94A3B8]">
                        {ev.genres.slice(0, 3).join(" / ")}
                      </span>
                    </>
                  )}
                  <span className="text-white/25">·</span>
                  <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                    <Calendar className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                    {formatShortDay(ev.starts_at)}
                  </span>
                </div>

                {/* Big Theatrical Title */}
                <h1 className="font-plate mt-3 text-4xl leading-[1.03] tracking-tight text-[#F8FAFC] drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)] sm:text-5xl lg:text-6xl">
                  {ev.title}
                </h1>

                {/* Formats + Cinema Hall Chips */}
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {active.formats.map((fmt) => (
                    <span
                      key={fmt}
                      className="font-telemetry rounded-[4px] border border-white/15 bg-[#0B0E14]/65 px-2.5 py-0.5 text-[11px] text-[#E2E8F0] backdrop-blur-md"
                    >
                      {fmt}
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1 font-telemetry text-[11px] text-[#94A3B8]">
                    <Building2 className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                    {uniqueHallsForMovie > 1
                      ? `${uniqueHallsForMovie} cinema halls`
                      : ev.venue.name}
                  </span>
                </div>

                {/* Synopsis */}
                <p className="mt-4 line-clamp-3 max-w-[58ch] text-sm leading-relaxed text-[#CBD5E1]/90 sm:text-[15px]">
                  {ev.description}
                </p>

                {/* Primary Actions */}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <motion.button
                    type="button"
                    whileHover={{ y: -1, scale: 1.015 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onOpenGroup(active)}
                    className="inline-flex items-center gap-2 rounded-[6px] bg-[#E5A93C] px-5 py-3 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_30px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58]"
                  >
                    {active.showtimes.length > 1
                      ? `Pick showtime (${active.showtimes.length})`
                      : "Book tickets"}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </motion.button>

                  {ev.trailer_key && (
                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onWatchTrailer(ev.trailer_key!, ev.title)}
                      className="inline-flex items-center gap-2 rounded-[6px] border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-medium text-[#F1F5F9] backdrop-blur-md transition-colors hover:border-[#E5A93C]/50 hover:bg-white/[0.11]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current text-[#E5A93C]" />
                      Watch trailer
                    </motion.button>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Right 5 Cols: Floating 3D Perspective Collector's Poster Deck */}
          <div
            className="hidden items-center justify-end pr-4 lg:col-span-5 lg:flex"
            style={{ perspective: 1300 }}
          >
            <div className="relative h-[370px] w-[265px]">
              {/* Back Peeking Next-Up Poster (3D Depth Stack) */}
              {nextUp && (
                <button
                  type="button"
                  onClick={() => setIndex(nextIndex)}
                  title={`Next: ${nextUp.primary.title}`}
                  className="group/peek absolute -right-12 top-7 h-[315px] w-[215px] origin-bottom-left rotate-[7deg] overflow-hidden rounded-[12px] border border-white/15 bg-[#131823] opacity-55 shadow-[0_24px_50px_rgba(0,0,0,0.65)] transition-all duration-300 hover:rotate-[9deg] hover:opacity-85"
                >
                  {nextUp.primary.poster_url ? (
                    <img
                      src={nextUp.primary.poster_url}
                      alt={nextUp.primary.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover/peek:scale-105"
                    />
                  ) : (
                    <div className="poster-stage-wash flex h-full w-full flex-col justify-end p-4 text-left">
                      <span className="font-telemetry text-[10px] text-[#E5A93C]">
                        Up next
                      </span>
                      <span className="font-plate mt-1 text-xl leading-tight text-[#F1F5F9]">
                        {nextUp.primary.title}
                      </span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0E14]/80 via-transparent to-[#0B0E14]/30" />
                  <span className="font-telemetry absolute bottom-3 right-3 rounded-full border border-white/15 bg-[#0B0E14]/80 px-2.5 py-0.5 text-[10px] text-[#CBD5E1] backdrop-blur-md">
                    Next →
                  </span>
                </button>
              )}

              {/* Primary 3D Floating Active Poster */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`poster-${active.key}`}
                  initial={{ opacity: 0, scale: 0.92, x: 24, rotateY: -12 }}
                  animate={{ opacity: 1, scale: 1, x: 0, rotateY: 0 }}
                  exit={{ opacity: 0, scale: 0.94, x: -20, rotateY: 10 }}
                  transition={{ duration: 0.55, ease: EASE_CINEMA }}
                  className="relative z-10 h-full w-full"
                >
                  <motion.div
                    style={{
                      rotateX: posterRotateX,
                      rotateY: posterRotateY,
                      transformStyle: "preserve-3d",
                    }}
                    onClick={() => onOpenGroup(active)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenGroup(active);
                      }
                    }}
                    className="group/poster relative h-full w-full cursor-pointer overflow-hidden rounded-[12px] border border-[#E5A93C]/35 bg-[#131823] shadow-[0_32px_70px_-12px_rgba(0,0,0,0.85),0_0_40px_-10px_rgba(229,169,60,0.25)] outline-none"
                  >
                    {ev.poster_url ? (
                      <img
                        src={ev.poster_url}
                        alt={ev.title}
                        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover/poster:scale-[1.03]"
                      />
                    ) : (
                      <div className="poster-stage-wash flex h-full w-full flex-col justify-between p-6">
                        <div className="font-telemetry text-[10px] text-[#E5A93C]">
                          {ev.venue.city} · Live Tour
                        </div>
                        <div className="font-plate text-3xl leading-tight text-[#F1F5F9]">
                          {ev.title}
                        </div>
                        <div className="font-telemetry border-t border-white/15 pt-3 text-[11px] text-[#94A3B8]">
                          {ev.venue.name}
                        </div>
                      </div>
                    )}

                    {/* Dynamic Specular Glare Overlay */}
                    <motion.div
                      style={{ background: posterGlare }}
                      className="pointer-events-none absolute inset-0"
                    />

                    {/* Subtle Floating Floor Reflection Rim */}
                    <div className="pointer-events-none absolute inset-0 rounded-[12px] ring-1 ring-inset ring-white/15" />

                    {/* Bottom Quick-Action Caption */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0E14]/95 via-[#0B0E14]/55 to-transparent p-4">
                      <div className="flex items-center justify-between font-telemetry text-[10px] text-[#E5A93C]">
                        <span>{active.formats[0] ?? "Cinema"}</span>
                        <span className="text-[#CBD5E1]">
                          {active.showtimes.length} showtimes
                        </span>
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Bottom Glass Cinema Reel Dock (Thumbnail Switcher with GPU Progress Bar) */}
        {count > 1 && (
          <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
            {featured.map((item, i) => {
              const isCurrent = i === safeIndex;
              const thumb = item.primary.backdrop_url || item.primary.poster_url;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`group relative flex items-center gap-3 overflow-hidden rounded-[8px] border p-2 text-left backdrop-blur-md transition-all duration-300 ${
                    isCurrent
                      ? "border-[#E5A93C]/50 bg-[#131823]/85 shadow-[0_8px_24px_-8px_rgba(229,169,60,0.3)]"
                      : "border-white/[0.08] bg-[#0B0E14]/55 hover:border-white/20 hover:bg-[#131823]/70"
                  }`}
                >
                  <div className="poster-stage-wash relative h-11 w-16 shrink-0 overflow-hidden rounded-[5px] border border-white/10">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.primary.title}
                        className="h-full w-full object-cover object-[center_20%]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Film className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-xs font-medium transition-colors ${
                        isCurrent
                          ? "text-[#F8FAFC]"
                          : "text-[#94A3B8] group-hover:text-[#E2E8F0]"
                      }`}
                    >
                      {item.primary.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-telemetry text-[10px] text-[#64748B]">
                      <span>{item.formats[0] ?? "Live"}</span>
                      {item.primary.rating && (
                        <>
                          <span>·</span>
                          <span className="text-[#E5A93C]">
                            ★ {item.primary.rating.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Smooth GPU-Accelerated Bottom Progress Line */}
                  <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.07]">
                    {isCurrent && (
                      <motion.div
                        key={`prog-${safeIndex}-${paused ? "p" : "r"}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: paused ? 0.2 : SLIDE_MS / 1000,
                          ease: "linear",
                        }}
                        style={{ transformOrigin: "left" }}
                        className="h-full w-full bg-gradient-to-r from-[#E5A93C] to-[#FDE68A]"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}