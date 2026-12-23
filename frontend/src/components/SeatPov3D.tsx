"use client";

import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Compass,
  Eye,
  Maximize2,
  Move,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { MouseEvent, useEffect, useMemo } from "react";

import { formatMoney, LiveSeatItem } from "@/lib/api";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface SeatSightline {
  depthRatio: number; // 0 = front row, 1 = back row
  panRatio: number; // -1 = far left, 0 = center, +1 = far right
  angleDeg: number; // 0..32 off-axis viewing angle
  fovPct: number; // % of horizontal field of view filled by screen
  score: number; // 68..99 overall sightline score
  zoneLabel: string;
  gazeLabel: string;
  rowsAhead: number;
}

export function computeSeatSightline(
  seat: LiveSeatItem,
  allSeats: LiveSeatItem[],
  venueType: string = "CINEMA"
): SeatSightline {
  if (allSeats.length === 0) {
    return {
      depthRatio: 0.5,
      panRatio: 0,
      angleDeg: 0,
      fovPct: 64,
      score: 94,
      zoneLabel: "Acoustic Sweetspot",
      gazeLabel: "Eye-level center",
      rowsAhead: 3,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const distinctYs = new Set<number>();

  for (const s of allSeats) {
    if (s.x_coord < minX) minX = s.x_coord;
    if (s.x_coord > maxX) maxX = s.x_coord;
    if (s.y_coord < minY) minY = s.y_coord;
    if (s.y_coord > maxY) maxY = s.y_coord;
    distinctYs.add(Math.round(s.y_coord));
  }

  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);

  const depthRatio = Math.max(0, Math.min(1, (seat.y_coord - minY) / spanY));
  const panRatio = Math.max(
    -1,
    Math.min(1, ((seat.x_coord - (minX + maxX) / 2) / (spanX / 2)))
  );

  // Off-axis viewing angle increases more sharply near the front rows
  const distFactor = 0.55 + depthRatio * 0.95;
  const angleDeg = Math.round(
    Math.min(34, (Math.abs(panRatio) * 28) / distFactor)
  );

  // Screen horizontal FOV fill: larger near front, tighter in back
  const fovPct = Math.round(88 - depthRatio * 34 - Math.abs(panRatio) * 6);

  // Sweet spot peaks around depth 0.52..0.72 and pan 0
  const idealDepth = venueType === "ARENA" ? 0.35 : 0.62;
  const depthPenalty = Math.abs(depthRatio - idealDepth) * 24;
  const panPenalty = Math.abs(panRatio) * 16;
  const tierBonus = seat.tier === "VIP" ? 5 : seat.tier === "STANDARD" ? 3 : 0;
  const score = Math.max(
    68,
    Math.min(99, Math.round(96 - depthPenalty - panPenalty + tierBonus))
  );

  const sortedYs = Array.from(distinctYs).sort((a, b) => a - b);
  const rowIndex = sortedYs.findIndex((y) => Math.abs(y - seat.y_coord) <= 6);
  const rowsAhead = Math.max(0, rowIndex >= 0 ? rowIndex : Math.round(depthRatio * 6));

  let zoneLabel = "Balanced View";
  if (venueType === "ARENA") {
    zoneLabel =
      seat.tier === "VIP"
        ? "Front-Row Stage Energy"
        : seat.tier === "STANDARD"
          ? "Direct Soundboard Mix"
          : "Panoramic Arena Sweep";
  } else if (seat.tier === "VIP") {
    zoneLabel =
      Math.abs(panRatio) < 0.38
        ? "Gold Recliner Sweetspot"
        : "Elevated VIP Lounge";
  } else if (depthRatio < 0.28) {
    zoneLabel = "Front-Row Immersion";
  } else if (Math.abs(panRatio) < 0.35) {
    zoneLabel = "Dolby / IMAX Sweetspot";
  } else {
    zoneLabel = "Side Wing Perspective";
  }

  const gazeLabel =
    depthRatio < 0.25
      ? "Slight upward tilt (+11°)"
      : depthRatio < 0.72
        ? "Natural eye-level (0°)"
        : "Elevated stadium rake (-6°)";

  return {
    depthRatio,
    panRatio,
    angleDeg,
    fovPct,
    score,
    zoneLabel,
    gazeLabel,
    rowsAhead,
  };
}

interface SeatPovViewportProps {
  seat: LiveSeatItem;
  allSeats: LiveSeatItem[];
  movieTitle: string;
  backdropUrl?: string | null;
  posterUrl?: string | null;
  formatLabel?: string | null;
  venueName: string;
  venueType?: string;
  compact?: boolean;
  onExpand?: () => void;
}

export function SeatPovViewport({
  seat,
  allSeats,
  movieTitle,
  backdropUrl,
  posterUrl,
  formatLabel,
  venueName,
  venueType = "CINEMA",
  compact = false,
  onExpand,
}: SeatPovViewportProps) {
  const isArena = venueType === "ARENA";
  const sightline = useMemo(
    () => computeSeatSightline(seat, allSeats, venueType),
    [seat, allSeats, venueType]
  );

  // Subtle head-turn parallax inside the 3D auditorium
  const lookX = useMotionValue(0); // -0.5 .. 0.5
  const lookY = useMotionValue(0); // -0.5 .. 0.5
  const smoothLookX = useSpring(lookX, { stiffness: 150, damping: 24 });
  const smoothLookY = useSpring(lookY, { stiffness: 150, damping: 24 });

  const baseYaw = -sightline.panRatio * (compact ? 14 : 18); // seated right -> look left
  const basePitch = (0.52 - sightline.depthRatio) * (compact ? 9 : 13); // front -> tilt up
  const baseScale = 1.24 - sightline.depthRatio * 0.42; // 1.24 near front -> 0.82 at back
  const baseShiftX = -sightline.panRatio * (compact ? 26 : 52);
  const baseShiftY = (sightline.depthRatio - 0.35) * (compact ? 14 : 26);

  const headYaw = useTransform(smoothLookX, [-0.5, 0.5], [10, -10]);
  const headPitch = useTransform(smoothLookY, [-0.5, 0.5], [7, -7]);
  const fgShiftX = useTransform(smoothLookX, [-0.5, 0.5], [-14, 14]);
  const fgShiftY = useTransform(smoothLookY, [-0.5, 0.5], [-6, 6]);

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    lookX.set((e.clientX - rect.left) / rect.width - 0.5);
    lookY.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleMouseLeave() {
    lookX.set(0);
    lookY.set(0);
  }

  const screenImage = backdropUrl || posterUrl || null;
  const visibleRowsAhead = Math.min(4, sightline.rowsAhead);
  const seatsPerSilhouetteRow = compact ? 7 : 11;

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`group/pov relative w-full select-none overflow-hidden rounded-[10px] border border-white/10 bg-[#05070B] ${
        compact ? "h-[195px]" : "h-[360px] sm:h-[440px]"
      }`}
      style={{ perspective: compact ? "620px" : "920px" }}
    >
      {/* Ambient Projection Light Spill on Auditorium Ceiling & Walls */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isArena
            ? "radial-gradient(ellipse 75% 60% at 50% 42%, rgba(229,169,60,0.22), rgba(6,182,212,0.08) 45%, #05070B 82%)"
            : "radial-gradient(ellipse 78% 58% at 50% 38%, rgba(229,169,60,0.16), rgba(99,130,190,0.09) 46%, #05070B 84%)",
        }}
      />

      {/* 3D Auditorium Camera Rig (reacts smoothly to seat coords + mouse head-turn) */}
      <motion.div
        style={{
          rotateY: headYaw,
          rotateX: headPitch,
          transformStyle: "preserve-3d",
        }}
        className="absolute inset-0 flex items-center justify-center"
      >
        <motion.div
          animate={{
            rotateY: baseYaw,
            rotateX: basePitch,
            x: baseShiftX,
            y: baseShiftY,
            scale: baseScale,
          }}
          transition={{ duration: 0.55, ease: EASE_CINEMA }}
          style={{ transformStyle: "preserve-3d" }}
          className="relative flex h-full w-full items-center justify-center"
        >
          {/* Left Receding Acoustic Side Wall with Warm Amber Sconces */}
          <div
            className="pointer-events-none absolute inset-y-4 -left-10 w-[34%] origin-left border-r border-white/[0.06]"
            style={{
              transform: "rotateY(64deg) translateZ(-40px)",
              background:
                "linear-gradient(90deg, #070A10 0%, #101624 60%, rgba(229,169,60,0.08) 100%)",
            }}
          >
            <div className="flex h-full items-center justify-around px-3">
              {[0, 1, 2].map((lamp) => (
                <div key={lamp} className="flex flex-col items-center gap-1 opacity-75">
                  <div className="h-7 w-1.5 rounded-full bg-[#E5A93C]/70 blur-[2px]" />
                  <div className="h-3 w-1 rounded-full bg-[#FDE68A]" />
                </div>
              ))}
            </div>
          </div>

          {/* Right Receding Acoustic Side Wall with Warm Amber Sconces */}
          <div
            className="pointer-events-none absolute inset-y-4 -right-10 w-[34%] origin-right border-l border-white/[0.06]"
            style={{
              transform: "rotateY(-64deg) translateZ(-40px)",
              background:
                "linear-gradient(270deg, #070A10 0%, #101624 60%, rgba(229,169,60,0.08) 100%)",
            }}
          >
            <div className="flex h-full items-center justify-around px-3">
              {[0, 1, 2].map((lamp) => (
                <div key={lamp} className="flex flex-col items-center gap-1 opacity-75">
                  <div className="h-7 w-1.5 rounded-full bg-[#E5A93C]/70 blur-[2px]" />
                  <div className="h-3 w-1 rounded-full bg-[#FDE68A]" />
                </div>
              ))}
            </div>
          </div>

          {/* Auditorium Floor Perspective Plane with Glowing Amber Aisle Step-Lights */}
          <div
            className="pointer-events-none absolute -bottom-16 inset-x-[-20%] h-[58%] origin-bottom"
            style={{
              transform: "rotateX(74deg)",
              background:
                "linear-gradient(180deg, rgba(229,169,60,0.08) 0%, #090D16 45%, #05070B 100%)",
            }}
          >
            <div className="mx-auto flex h-full w-[58%] justify-between px-4 opacity-50">
              <div className="h-full w-px border-l border-dashed border-[#E5A93C]/65" />
              <div className="h-full w-px border-l border-dashed border-[#E5A93C]/65" />
            </div>
          </div>

          {/* Center Focal Target: Curved Cinema Screen OR Proscenium Concert Stage */}
          {isArena ? (
            <div
              className="relative -mt-8 flex flex-col items-center"
              style={{
                width: compact ? "74%" : "70%",
                transform: "translateZ(-30px)",
              }}
            >
              {/* Concert Truss & Spotlights */}
              <div className="relative aspect-[16/8.5] w-full overflow-hidden rounded-[8px] border border-[#E5A93C]/40 bg-[#0B101C] shadow-[0_0_65px_-12px_rgba(229,169,60,0.45)]">
                {/* Volumetric Stage Beams */}
                <div
                  className="absolute inset-0 opacity-85"
                  style={{
                    background:
                      "conic-gradient(from 150deg at 22% 0%, transparent 0deg, rgba(229,169,60,0.34) 18deg, transparent 36deg), conic-gradient(from 170deg at 50% 0%, transparent 0deg, rgba(6,182,212,0.28) 20deg, transparent 40deg), conic-gradient(from 190deg at 78% 0%, transparent 0deg, rgba(229,169,60,0.34) 18deg, transparent 36deg)",
                  }}
                />
                <div className="absolute inset-x-0 bottom-0 h-[36%] border-t border-[#E5A93C]/45 bg-gradient-to-t from-[#171E2E] to-[#111726]" />
                <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
                  <span className="font-telemetry text-[9px] tracking-[0.26em] text-[#E5A93C]">
                    LIVE PROSCENIUM STAGE
                  </span>
                  <div
                    className={`font-plate mt-1 text-[#F8FAFC] drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] ${
                      compact ? "text-lg" : "text-3xl"
                    }`}
                  >
                    {movieTitle}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 font-telemetry text-[8px] tracking-[0.24em] text-[#64748B]">
                {venueName.toUpperCase()}
              </div>
            </div>
          ) : (
            <div
              className="relative -mt-7 flex flex-col items-center"
              style={{
                width: compact ? "76%" : "72%",
                transform: "translateZ(-25px)",
              }}
            >
              {/* Soft Wall Reflection Aura Around the Screen */}
              <div className="pointer-events-none absolute -inset-4 rounded-[20px] bg-[#E5A93C]/12 blur-2xl" />

              {/* Curved IMAX / Dolby Projection Screen */}
              <div className="relative aspect-[21/9.5] w-full overflow-hidden rounded-[10px] border border-white/20 bg-[#0A0E17] shadow-[0_18px_60px_-8px_rgba(0,0,0,0.95),0_0_48px_-14px_rgba(229,169,60,0.35)]">
                {screenImage ? (
                  <img
                    src={screenImage}
                    alt={movieTitle}
                    className="h-full w-full object-cover object-[center_22%] brightness-105 contrast-105"
                  />
                ) : (
                  <div className="poster-stage-wash flex h-full w-full items-center justify-center">
                    <span className="font-plate text-xl text-[#F8FAFC]">
                      {movieTitle}
                    </span>
                  </div>
                )}

                {/* Subtle Curved-Screen Edge Shading & Projection Scan Sheen */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(90deg, rgba(5,7,11,0.38) 0%, transparent 12%, transparent 88%, rgba(5,7,11,0.38) 100%)",
                  }}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent" />
                <div className="pointer-events-none absolute bottom-1.5 right-2.5 font-telemetry text-[8px] tracking-[0.2em] text-white/60">
                  {formatLabel ?? "IMAX LASER"}
                </div>
              </div>

              {/* Subtle Stage Apron Under Screen */}
              <div className="mt-1.5 h-[2px] w-[88%] rounded-full bg-gradient-to-r from-transparent via-[#E5A93C]/50 to-transparent" />
              <div className="mt-1 font-telemetry text-[8px] tracking-[0.22em] text-[#64748B]">
                {venueName.toUpperCase()}
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>

      {/* Foreground Layer: Silhouettes of Seat Rows Ahead of You (Depth Parallax) */}
      <motion.div
        style={{ x: fgShiftX, y: fgShiftY }}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end"
      >
        {Array.from({ length: visibleRowsAhead }).map((_, idx) => {
          const depth = visibleRowsAhead - idx; // 1 = closest row right in front of you
          const rowScale = 1 - (depth - 1) * 0.14;
          const rowOpacity = 0.92 - (depth - 1) * 0.2;
          const bottomOffset = (depth - 1) * (compact ? 11 : 18);

          return (
            <div
              key={idx}
              style={{
                transform: `translateY(${-bottomOffset}px) scale(${rowScale})`,
                opacity: rowOpacity,
              }}
              className="absolute inset-x-[-6%] bottom-[-6px] flex items-end justify-center gap-2"
            >
              {Array.from({ length: seatsPerSilhouetteRow }).map((__, sIdx) => (
                <div
                  key={sIdx}
                  className={`rounded-t-[10px] border-t ${
                    seat.tier === "VIP"
                      ? "border-[#E5A93C]/25 bg-gradient-to-b from-[#161D2C] to-[#070A10]"
                      : "border-white/[0.08] bg-gradient-to-b from-[#121826] to-[#06080D]"
                  } ${compact ? "h-8 w-9" : "h-14 w-14"}`}
                />
              ))}
            </div>
          );
        })}

        {/* Bottom Dark Floor Gradient */}
        <div
          className={`w-full bg-gradient-to-t from-[#05070B] via-[#05070B]/70 to-transparent ${
            compact ? "h-10" : "h-16"
          }`}
        />
      </motion.div>

      {/* Top HUD Strip: Seat Badge + Sightline Score + Expand */}
      <div className="absolute inset-x-2.5 top-2.5 z-20 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0B0E14]/80 px-2.5 py-1 font-telemetry text-[10px] text-[#F8FAFC] backdrop-blur-md">
          <Eye className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.75} />
          <span>
            Row {seat.row_label} · Seat {seat.seat_number}
          </span>
          <span className="text-white/25">|</span>
          <span className="text-[#10B981]">{sightline.score}/100</span>
        </div>

        {compact && onExpand ? (
          <button
            type="button"
            onClick={onExpand}
            className="inline-flex items-center gap-1 rounded-full border border-[#E5A93C]/45 bg-[#0B0E14]/85 px-2.5 py-1 font-telemetry text-[10px] font-medium text-[#E5A93C] backdrop-blur-md transition-colors hover:bg-[#E5A93C] hover:text-[#0B0E14]"
          >
            <Maximize2 className="h-2.5 w-2.5" strokeWidth={1.75} />
            3D View
          </button>
        ) : (
          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-[#0B0E14]/75 px-2.5 py-1 font-telemetry text-[10px] text-[#94A3B8] backdrop-blur-md sm:inline-flex">
            <Move className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
            Move cursor to look around
          </span>
        )}
      </div>

      {/* Bottom HUD Caption */}
      <div className="pointer-events-none absolute inset-x-3 bottom-2 z-20 flex items-center justify-between font-telemetry text-[10px] text-[#CBD5E1]">
        <span className="truncate">{sightline.zoneLabel}</span>
        <span className="shrink-0 text-[#94A3B8]">
          {sightline.angleDeg === 0 ? "Dead center" : `${sightline.angleDeg}° angle`} ·{" "}
          {sightline.fovPct}% FOV
        </span>
      </div>
    </div>
  );
}

interface SeatPovModalProps {
  seat: LiveSeatItem | null;
  allSeats: LiveSeatItem[];
  selectedIds: string[];
  myHeldIds: string[];
  currency: string;
  movieTitle: string;
  backdropUrl?: string | null;
  posterUrl?: string | null;
  formatLabel?: string | null;
  venueName: string;
  venueType?: string;
  disabled?: boolean;
  onClose: () => void;
  onFocusSeat: (seat: LiveSeatItem) => void;
  onToggleSeat: (seat: LiveSeatItem) => void;
}

export function SeatPovModal({
  seat,
  allSeats,
  selectedIds,
  myHeldIds,
  currency,
  movieTitle,
  backdropUrl,
  posterUrl,
  formatLabel,
  venueName,
  venueType = "CINEMA",
  disabled = false,
  onClose,
  onFocusSeat,
  onToggleSeat,
}: SeatPovModalProps) {
  useEffect(() => {
    if (!seat) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [seat, onClose]);

  const neighbors = useMemo(() => {
    if (!seat) return { left: null, right: null, forward: null, back: null };

    const sameRow = allSeats
      .filter((s) => s.row_label === seat.row_label)
      .sort((a, b) => a.seat_number - b.seat_number);
    const idx = sameRow.findIndex((s) => s.event_seat_id === seat.event_seat_id);

    const rowOrder = Array.from(
      new Map(allSeats.map((s) => [s.row_label, s.y_coord])).entries()
    )
      .sort((a, b) => a[1] - b[1])
      .map(([label]) => label);
    const rIdx = rowOrder.indexOf(seat.row_label);

    const findClosestInRow = (rowLabel?: string): LiveSeatItem | null => {
      if (!rowLabel) return null;
      const candidates = allSeats.filter((s) => s.row_label === rowLabel);
      if (candidates.length === 0) return null;
      return candidates.reduce((best, curr) =>
        Math.abs(curr.x_coord - seat.x_coord) < Math.abs(best.x_coord - seat.x_coord)
          ? curr
          : best
      );
    };

    return {
      left: idx > 0 ? sameRow[idx - 1] : null,
      right: idx >= 0 && idx < sameRow.length - 1 ? sameRow[idx + 1] : null,
      forward: rIdx > 0 ? findClosestInRow(rowOrder[rIdx - 1]) : null,
      back:
        rIdx >= 0 && rIdx < rowOrder.length - 1
          ? findClosestInRow(rowOrder[rIdx + 1])
          : null,
    };
  }, [seat, allSeats]);

  const sightline = useMemo(
    () => (seat ? computeSeatSightline(seat, allSeats, venueType) : null),
    [seat, allSeats, venueType]
  );

  const isSelected = seat ? selectedIds.includes(seat.event_seat_id) : false;
  const isMyHold = seat ? myHeldIds.includes(seat.event_seat_id) : false;
  const isBooked = seat?.status === "BOOKED";
  const isHeldOther = seat?.status === "HELD" && !isMyHold;
  const canToggle = Boolean(seat) && !disabled && !isBooked && !isHeldOther && !isMyHold;

  return (
    <AnimatePresence>
      {seat && sightline && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.28, ease: EASE_CINEMA }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl overflow-hidden rounded-[14px] border border-white/15 bg-[#101520] shadow-[0_36px_90px_rgba(0,0,0,0.9)]"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-telemetry text-[11px] text-[#E5A93C]">
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>3D First-Person Seat View</span>
                  <span className="text-white/25">·</span>
                  <span className="text-[#CBD5E1]">{venueName}</span>
                </div>
                <h2 className="font-display mt-0.5 text-lg font-semibold text-[#F8FAFC]">
                  {seat.section} — Row {seat.row_label}, Seat {seat.seat_number}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/10 p-2 text-[#94A3B8] transition-colors hover:border-white/25 hover:text-[#F8FAFC]"
                aria-label="Close 3D seat view"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Full Widescreen Interactive 3D Viewport */}
            <div className="p-5 pb-0">
              <SeatPovViewport
                seat={seat}
                allSeats={allSeats}
                movieTitle={movieTitle}
                backdropUrl={backdropUrl}
                posterUrl={posterUrl}
                formatLabel={formatLabel}
                venueName={venueName}
                venueType={venueType}
                compact={false}
              />
            </div>

            {/* Sightline Telemetry Grid */}
            <div className="grid grid-cols-2 gap-3 px-5 pt-4 sm:grid-cols-4">
              <div className="rounded-[8px] border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 font-telemetry text-[10px] text-[#64748B]">
                  <Sparkles className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                  SIGHTLINE SCORE
                </div>
                <div className="font-telemetry mt-1 text-base font-semibold text-[#10B981]">
                  {sightline.score}{" "}
                  <span className="text-xs font-normal text-[#64748B]">/ 100</span>
                </div>
              </div>

              <div className="rounded-[8px] border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 font-telemetry text-[10px] text-[#64748B]">
                  <Compass className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                  VIEWING ANGLE
                </div>
                <div className="font-telemetry mt-1 text-base font-semibold text-[#F8FAFC]">
                  {sightline.angleDeg === 0 ? "0° Center" : `${sightline.angleDeg}° Off-Axis`}
                </div>
              </div>

              <div className="rounded-[8px] border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 font-telemetry text-[10px] text-[#64748B]">
                  <Volume2 className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                  EXPERIENCE ZONE
                </div>
                <div className="mt-1 truncate text-xs font-medium text-[#F8FAFC]">
                  {sightline.zoneLabel}
                </div>
              </div>

              <div className="rounded-[8px] border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5">
                <div className="font-telemetry text-[10px] text-[#64748B]">
                  GAZE & ELEVATION
                </div>
                <div className="mt-1 truncate text-xs font-medium text-[#CBD5E1]">
                  {sightline.gazeLabel}
                </div>
              </div>
            </div>

            {/* Bottom Controls: Step Neighbor Seats + Direct Seat Selection */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] bg-[#0B0E14]/70 px-5 py-4">
              {/* Walk Seat-to-Seat Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                  Step seat:
                </span>
                <button
                  type="button"
                  disabled={!neighbors.left}
                  onClick={() => neighbors.left && onFocusSeat(neighbors.left)}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-white/10 bg-[#131823] px-2.5 py-1.5 font-telemetry text-[11px] text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC] disabled:opacity-30"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Left
                </button>
                <button
                  type="button"
                  disabled={!neighbors.right}
                  onClick={() => neighbors.right && onFocusSeat(neighbors.right)}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-white/10 bg-[#131823] px-2.5 py-1.5 font-telemetry text-[11px] text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC] disabled:opacity-30"
                >
                  Right
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={!neighbors.forward}
                  onClick={() => neighbors.forward && onFocusSeat(neighbors.forward)}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-white/10 bg-[#131823] px-2.5 py-1.5 font-telemetry text-[11px] text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC] disabled:opacity-30"
                >
                  <ArrowUp className="h-3 w-3" />
                  Closer
                </button>
                <button
                  type="button"
                  disabled={!neighbors.back}
                  onClick={() => neighbors.back && onFocusSeat(neighbors.back)}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-white/10 bg-[#131823] px-2.5 py-1.5 font-telemetry text-[11px] text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC] disabled:opacity-30"
                >
                  <ArrowDown className="h-3 w-3" />
                  Back
                </button>
              </div>

              {/* Select / Status CTA */}
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="font-telemetry text-[10px] text-[#64748B]">
                    Seat fare
                  </div>
                  <div className="font-telemetry text-sm font-semibold text-[#F8FAFC]">
                    {formatMoney(seat.price_minor, currency)}
                  </div>
                </div>

                {canToggle ? (
                  <button
                    type="button"
                    onClick={() => onToggleSeat(seat)}
                    className={`inline-flex items-center gap-1.5 rounded-[7px] px-4 py-2 text-xs font-semibold transition-colors ${
                      isSelected
                        ? "border border-[#06B6D4]/50 bg-[#06B6D4]/15 text-[#67E8F9] hover:bg-[#06B6D4]/25"
                        : "bg-[#E5A93C] text-[#0B0E14] hover:bg-[#F0BA58]"
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        Selected · Remove
                      </>
                    ) : (
                      <>Select Row {seat.row_label}-{seat.seat_number}</>
                    )}
                  </button>
                ) : (
                  <span className="rounded-[6px] border border-white/10 bg-[#131823] px-3.5 py-2 font-telemetry text-xs text-[#94A3B8]">
                    {isMyHold
                      ? "Held by you"
                      : isBooked
                        ? "Already booked"
                        : isHeldOther
                          ? "Held by another buyer"
                          : "Locked"}
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}