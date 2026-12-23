"use client";

import { motion, useMotionTemplate, useMotionValue, useSpring } from "framer-motion";
import { ArrowUpRight, Play, Radio, Star } from "lucide-react";
import { MouseEvent, useState } from "react";

import { CatalogGroup, formatRuntime, formatShortDay } from "@/lib/api";

interface EventPosterCardProps {
  group: CatalogGroup;
  onOpen: (group: CatalogGroup) => void;
  onWatchTrailer: (trailerKey: string, title: string) => void;
}

const EASE_CRISP: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function EventPosterCard({
  group,
  onOpen,
  onWatchTrailer,
}: EventPosterCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const ev = group.primary;
  const runtime = formatRuntime(ev.runtime_mins);
  const showImage = Boolean(ev.poster_url) && !imgFailed;

  // Subtle tactile 3D tilt + spotlight reflection tracking cursor
  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(50);
  const rotateX = useSpring(0, { stiffness: 260, damping: 24 });
  const rotateY = useSpring(0, { stiffness: 260, damping: 24 });

  const glareBg = useMotionTemplate`radial-gradient(240px circle at ${mouseX}% ${mouseY}%, rgba(229, 169, 60, 0.14), transparent 72%)`;

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    mouseX.set(px);
    mouseY.set(py);
    rotateX.set(((py - 50) / 50) * -4.5);
    rotateY.set(((px - 50) / 50) * 4.5);
  }

  function handleMouseLeave() {
    rotateX.set(0);
    rotateY.set(0);
  }

  const year = new Date(ev.starts_at).getFullYear();

  return (
    <motion.article
      layout
      variants={{
        hidden: { opacity: 0, y: 16 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.35, ease: EASE_CRISP },
        },
      }}
      style={{ perspective: 900 }}
      className="group"
    >
      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={() => onOpen(group)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(group);
          }
        }}
        className="relative cursor-pointer overflow-hidden rounded-[6px] border outline-none transition-crisp focus-visible:ring-2 focus-visible:ring-[#E5A93C]"
        whileTap={{ scale: 0.985 }}
      >
        {/* Strict 2:3 Aspect-Locked Poster Frame */}
        <div
          className="poster-stage-wash relative aspect-[2/3] w-full overflow-hidden border-b"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {showImage ? (
            <img
              src={ev.poster_url!}
              alt={ev.title}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            /* Bespoke Archival Poster Plate when poster_url is null */
            <div className="relative flex h-full w-full flex-col justify-between p-5">
              <svg
                viewBox="0 0 240 340"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
                aria-hidden="true"
              >
                <path
                  d="M 10 310 Q 120 190 230 310"
                  fill="none"
                  stroke="rgba(229,169,60,0.45)"
                  strokeWidth="1"
                />
                <path
                  d="M 38 310 Q 120 225 202 310"
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1"
                />
                <path
                  d="M 68 310 Q 120 258 172 310"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="1"
                />
              </svg>

              <div className="relative flex items-center justify-between font-telemetry text-[10px] text-[#E5A93C]">
                <span>{ev.venue.city}</span>
                <span>{year}</span>
              </div>

              <div className="relative my-auto">
                <div className="font-telemetry text-[10px] text-[#94A3B8]">
                  {ev.category === "SHOW" ? "Live showcase" : "Arena world tour"}
                </div>
                <h3 className="font-plate mt-1.5 text-3xl leading-[1.05] text-[#F1F5F9]">
                  {ev.title}
                </h3>
              </div>

              <div className="relative border-t border-white/10 pt-2.5 font-telemetry text-[10px] text-[#94A3B8]">
                {ev.venue.name}
              </div>
            </div>
          )}

          {/* Subtle Mouse-Following Warm Amber Spotlight */}
          <motion.div
            style={{ background: glareBg }}
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
          />

          {/* Bottom Scrim for Hover Action Reveal */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/70 to-transparent" />

          {/* Calm Top Corner Badge (Only 1 High-Signal Indicator) */}
          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
            {group.hasFlashSale ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#E5A93C]/40 bg-[#0B0E14]/85 px-2 py-0.5 font-telemetry text-[10px] text-[#E5A93C] backdrop-blur-md">
                <Radio className="h-2.5 w-2.5" strokeWidth={1.75} />
                Flash queue
              </span>
            ) : ev.rating ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] border border-white/15 bg-[#0B0E14]/85 px-2 py-0.5 font-telemetry text-[10px] text-[#F1F5F9] backdrop-blur-md">
                <Star className="h-2.5 w-2.5 fill-[#E5A93C] text-[#E5A93C]" />
                {ev.rating.toFixed(1)}
              </span>
            ) : null}
          </div>

          {/* Hover Reveal Action Strip inside Poster Bottom */}
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 opacity-90 transition-all duration-200 group-hover:opacity-100">
            <span className="font-telemetry rounded-[3px] border border-white/15 bg-[#0B0E14]/85 px-2 py-0.5 text-[10px] text-[#F1F5F9] backdrop-blur-md">
              {group.showtimes.length > 1
                ? `${group.showtimes.length} showtimes`
                : formatShortDay(ev.starts_at)}
            </span>

            <div className="flex items-center gap-1.5">
              {ev.trailer_key && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onWatchTrailer(ev.trailer_key!, ev.title);
                  }}
                  title="Watch trailer"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/20 bg-[#0B0E14]/85 text-[#F1F5F9] backdrop-blur-md transition-crisp hover:border-[#E5A93C] hover:text-[#E5A93C]"
                >
                  <Play className="h-3 w-3 fill-current" />
                </button>
              )}
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] bg-[#E5A93C] text-[#0B0E14] opacity-0 transition-all duration-200 group-hover:opacity-100">
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </div>
          </div>
        </div>

        {/* Calm Resting Metadata Footer */}
        <div
          className="p-3.5"
          style={{
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <h3 className="font-display truncate text-sm font-semibold text-[#F1F5F9] transition-crisp group-hover:text-[#E5A93C]">
            {ev.title}
          </h3>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <span className="truncate">
              {ev.genres && ev.genres.length > 0
                ? ev.genres.slice(0, 2).join(" · ")
                : ev.venue.name}
            </span>
            {runtime && (
              <span className="font-telemetry shrink-0 text-[11px] text-[#64748B]">
                {runtime}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {group.formats.slice(0, 2).map((fmt) => (
              <span
                key={fmt}
                className="font-telemetry rounded-[3px] border border-white/10 bg-[#0B0E14] px-1.5 py-0.5 text-[10px] text-[#94A3B8]"
              >
                {fmt}
              </span>
            ))}
          </div>
        </div>
      </motion.div>
    </motion.article>
  );
}