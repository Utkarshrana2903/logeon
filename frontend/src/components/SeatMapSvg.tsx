"use client";

import { Box, Eye, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useMemo, useState } from "react";

import { computeSeatSightline } from "@/components/SeatPov3D";
import { formatMoney, LiveSeatItem } from "@/lib/api";

interface SeatMapSvgProps {
  seats: LiveSeatItem[];
  selectedIds: string[];
  myHeldIds: string[];
  focusedSeatId?: string | null;
  flashedIds?: string[];
  currency: string;
  sseConnected: boolean;
  venueType?: "ARENA" | "CINEMA" | string;
  venueName?: string;
  disabled?: boolean;
  onToggleSeat: (seat: LiveSeatItem) => void;
  onInspectSeat?: (seat: LiveSeatItem) => void;
}

export function SeatMapSvg({
  seats,
  selectedIds,
  myHeldIds,
  focusedSeatId = null,
  flashedIds = [],
  currency,
  sseConnected,
  venueType = "ARENA",
  venueName = "Logeon Grand Arena",
  disabled = false,
  onToggleSeat,
  onInspectSeat,
}: SeatMapSvgProps) {
  const [zoom, setZoom] = useState(1);
  const [raked3d, setRaked3d] = useState(true);
  const [hoveredSeat, setHoveredSeat] = useState<LiveSeatItem | null>(null);

  const isCinema = venueType === "CINEMA";

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const myHeldSet = useMemo(() => new Set(myHeldIds), [myHeldIds]);
  const flashedSet = useMemo(() => new Set(flashedIds), [flashedIds]);

  const hoveredSightline = useMemo(
    () => (hoveredSeat ? computeSeatSightline(hoveredSeat, seats, venueType) : null),
    [hoveredSeat, seats, venueType]
  );

  const geometry = useMemo(() => {
    if (seats.length === 0) {
      return {
        viewBox: "0 0 900 540",
        minX: 100,
        maxX: 800,
        minY: 120,
        maxY: 460,
        stageX: 150,
        stageWidth: 600,
        rowLabels: [] as { label: string; x: number; y: number }[],
        tierBands: [] as {
          tier: string;
          label: string;
          priceMinor: number;
          x: number;
          y: number;
          width: number;
          height: number;
        }[],
        aisleXs: [] as number[],
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const rowBounds = new Map<string, { minX: number; maxX: number; y: number }>();
    const tierInfo = new Map<
      string,
      { minY: number; maxY: number; section: string; priceMinor: number }
    >();
    const uniqueXs = new Set<number>();

    for (const s of seats) {
      if (s.x_coord < minX) minX = s.x_coord;
      if (s.x_coord > maxX) maxX = s.x_coord;
      if (s.y_coord < minY) minY = s.y_coord;
      if (s.y_coord > maxY) maxY = s.y_coord;
      uniqueXs.add(s.x_coord);

      const r = rowBounds.get(s.row_label);
      if (!r) {
        rowBounds.set(s.row_label, {
          minX: s.x_coord,
          maxX: s.x_coord,
          y: s.y_coord,
        });
      } else {
        r.minX = Math.min(r.minX, s.x_coord);
        r.maxX = Math.max(r.maxX, s.x_coord);
      }

      const t = tierInfo.get(s.tier);
      if (!t) {
        tierInfo.set(s.tier, {
          minY: s.y_coord,
          maxY: s.y_coord,
          section: s.section,
          priceMinor: s.price_minor,
        });
      } else {
        t.minY = Math.min(t.minY, s.y_coord);
        t.maxY = Math.max(t.maxY, s.y_coord);
      }
    }

    const sortedXs = Array.from(uniqueXs).sort((a, b) => a - b);
    const aisleXs: number[] = [];
    if (sortedXs.length > 2) {
      const diffs = sortedXs.slice(1).map((x, i) => x - sortedXs[i]);
      const basePitch = Math.min(...diffs);
      for (let i = 1; i < sortedXs.length; i++) {
        if (sortedXs[i] - sortedXs[i - 1] > basePitch * 1.45) {
          aisleXs.push((sortedXs[i] + sortedXs[i - 1]) / 2);
        }
      }
    }

    const padX = 72;
    const topSpace = isCinema ? 132 : 122;
    const padBottom = 50;
    const vbX = Math.floor(minX - padX);
    const vbY = Math.floor(minY - topSpace);
    const vbW = Math.ceil(maxX - minX + padX * 2);
    const vbH = Math.ceil(maxY - minY + topSpace + padBottom);

    const labels = Array.from(rowBounds.entries()).map(([label, pos]) => ({
      label,
      x: pos.minX - 32,
      y: pos.y + 3.5,
    }));

    // Dedicated header space above each tier's top row so labels never overlap seats
    const bands = Array.from(tierInfo.entries()).map(([tier, b]) => ({
      tier,
      label: b.section.toUpperCase(),
      priceMinor: b.priceMinor,
      x: minX - 48,
      y: b.minY - 26,
      width: maxX - minX + 96,
      height: b.maxY - b.minY + 43,
    }));

    return {
      viewBox: `${vbX} ${vbY} ${vbW} ${vbH}`,
      minX,
      maxX,
      minY,
      maxY,
      stageX: minX + (maxX - minX) * (isCinema ? 0.03 : 0.08),
      stageWidth: (maxX - minX) * (isCinema ? 0.94 : 0.84),
      rowLabels: labels,
      tierBands: bands,
      aisleXs,
    };
  }, [seats, isCinema]);

  const stageY = geometry.minY - 96;
  const stageCenterX = geometry.stageX + geometry.stageWidth / 2;

  return (
    <div
      className="flex flex-col overflow-hidden rounded-[12px] border"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Top Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
          <span className="flex items-center gap-1.5 font-telemetry">
            <span
              className={`h-2 w-2 rounded-full ${
                sseConnected
                  ? "bg-[#06B6D4] shadow-[0_0_8px_rgba(6,182,212,0.8)]"
                  : "bg-[#64748B]"
              }`}
            />
            {sseConnected ? "Live SSE stream" : "Connecting..."}
          </span>

          <span className="hidden h-3 w-px bg-white/10 sm:inline-block" />

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-[#E5A93C] bg-[#1C2333]" />
              {isCinema ? "VIP / Recliner" : "VIP"}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-white/25 bg-[#1C2333]" />
              Available
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#06B6D4]" />
              Selected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#F59E0B]" />
              Held
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#1F2937] opacity-55" />
              Booked
            </span>
          </div>
        </div>

        {/* 3D Floor Toggle + Zoom Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRaked3d((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 font-telemetry text-[11px] font-medium transition-colors ${
              raked3d
                ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                : "border-white/10 bg-[#0B0E14] text-[#94A3B8] hover:border-white/25 hover:text-[#F1F5F9]"
            }`}
            title="Toggle 3D auditorium perspective tilt"
          >
            <Box className="h-3.5 w-3.5" strokeWidth={1.5} />
            {raked3d ? "3D Raked" : "2D Flat"}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))
              }
              className="rounded-[5px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <span className="font-telemetry w-10 text-center text-[11px] text-[#94A3B8]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))
              }
              className="rounded-[5px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="rounded-[5px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
              aria-label="Reset zoom"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* SVG Auditorium Floor (with optional 3D Stadium Rake Perspective) */}
      <div
        className="relative overflow-auto bg-[#080B11] p-4 sm:p-6"
        style={{ perspective: "1300px" }}
      >
        <div
          className="mx-auto origin-top transition-all duration-500 ease-out"
          style={{
            width: `${zoom * 100}%`,
            minWidth: "560px",
            transform: raked3d ? "rotateX(19deg) scale(0.98)" : "rotateX(0deg)",
            transformStyle: "preserve-3d",
          }}
        >
          <svg
            viewBox={geometry.viewBox}
            className="h-auto w-full select-none"
            role="img"
            aria-label={
              isCinema
                ? "Interactive 3D cinema auditorium seat map"
                : "Interactive 3D stadium seat map"
            }
          >
            <defs>
              <radialGradient id="stageGlow" cx="50%" cy="0%" r="75%">
                <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.18" />
                <stop offset="65%" stopColor="#E5A93C" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#080B11" stopOpacity="0" />
              </radialGradient>

              <linearGradient id="cinemaBeam" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.28" />
                <stop offset="48%" stopColor="#8B9BB4" stopOpacity="0.07" />
                <stop offset="100%" stopColor="#080B11" stopOpacity="0" />
              </linearGradient>

              <filter id="seatShadow" x="-20%" y="-20%" width="140%" height="160%">
                <feDropShadow dx="0" dy="2.2" stdDeviation="1.2" floodColor="#000000" floodOpacity="0.65" />
              </filter>

              <filter id="selectedGlow" x="-35%" y="-35%" width="170%" height="170%">
                <feDropShadow dx="0" dy="0" stdDeviation="2.8" floodColor="#06B6D4" floodOpacity="0.65" />
              </filter>
            </defs>

            {isCinema ? (
              <g>
                {/* Volumetric Projection Light Cone */}
                <path
                  d={`M ${geometry.stageX + 18} ${stageY + 26}
                      L ${geometry.stageX + geometry.stageWidth - 18} ${stageY + 26}
                      L ${geometry.stageX + geometry.stageWidth + 36} ${geometry.minY + 145}
                      L ${geometry.stageX - 36} ${geometry.minY + 145}
                      Z`}
                  fill="url(#cinemaBeam)"
                  style={{ pointerEvents: "none" }}
                />

                {/* Curved IMAX / Dolby Projection Screen */}
                <path
                  d={`M ${geometry.stageX} ${stageY + 28}
                      Q ${stageCenterX} ${stageY + 2} ${geometry.stageX + geometry.stageWidth} ${stageY + 28}`}
                  fill="none"
                  stroke="#E5A93C"
                  strokeWidth={4}
                  strokeLinecap="round"
                  opacity={0.92}
                />
                <path
                  d={`M ${geometry.stageX + 8} ${stageY + 33}
                      Q ${stageCenterX} ${stageY + 9} ${geometry.stageX + geometry.stageWidth - 8} ${stageY + 33}`}
                  fill="none"
                  stroke="rgba(241, 245, 249, 0.3)"
                  strokeWidth={1}
                />
                <text
                  x={stageCenterX}
                  y={stageY + 52}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize={9.5}
                  fontFamily="var(--font-jetbrains), monospace"
                  letterSpacing="0.24em"
                >
                  SCREEN THIS WAY · {venueName.toUpperCase()}
                </text>
              </g>
            ) : (
              <g>
                <ellipse
                  cx={stageCenterX}
                  cy={stageY + 54}
                  rx={geometry.stageWidth * 0.64}
                  ry={82}
                  fill="url(#stageGlow)"
                />
                <path
                  d={`M ${geometry.stageX} ${stageY + 12}
                      L ${geometry.stageX + geometry.stageWidth} ${stageY + 12}
                      L ${geometry.stageX + geometry.stageWidth - 20} ${stageY + 42}
                      Q ${stageCenterX} ${stageY + 54} ${geometry.stageX + 20} ${stageY + 42}
                      Z`}
                  fill="#131823"
                  stroke="rgba(229, 169, 60, 0.5)"
                  strokeWidth={1.3}
                />
                <text
                  x={stageCenterX}
                  y={stageY + 33}
                  textAnchor="middle"
                  fill="#E5A93C"
                  fontSize={11}
                  fontFamily="var(--font-jetbrains), monospace"
                  letterSpacing="0.22em"
                >
                  STAGE — {venueName.toUpperCase()}
                </text>
              </g>
            )}

            {/* Clean Tier Zone Bands with Non-Overlapping Section Name + Price Headers */}
            {geometry.tierBands.map((band) => (
              <g key={band.tier}>
                <rect
                  x={band.x}
                  y={band.y}
                  width={band.width}
                  height={band.height}
                  rx={8}
                  fill={
                    band.tier === "VIP"
                      ? "rgba(229, 169, 60, 0.04)"
                      : "rgba(255, 255, 255, 0.015)"
                  }
                  stroke={
                    band.tier === "VIP"
                      ? "rgba(229, 169, 60, 0.2)"
                      : "rgba(255, 255, 255, 0.06)"
                  }
                  strokeWidth={1}
                />
                <text
                  x={band.x + 12}
                  y={band.y + 11}
                  textAnchor="start"
                  fill={
                    band.tier === "VIP"
                      ? "rgba(229, 169, 60, 0.85)"
                      : "rgba(148, 163, 184, 0.72)"
                  }
                  fontSize={8}
                  fontWeight={600}
                  fontFamily="var(--font-jetbrains), monospace"
                  letterSpacing="0.14em"
                >
                  {band.label}
                </text>
                <text
                  x={band.x + band.width - 12}
                  y={band.y + 11}
                  textAnchor="end"
                  fill={
                    band.tier === "VIP"
                      ? "rgba(253, 230, 138, 0.85)"
                      : "rgba(148, 163, 184, 0.65)"
                  }
                  fontSize={8}
                  fontFamily="var(--font-jetbrains), monospace"
                >
                  {formatMoney(band.priceMinor, currency)}
                </text>
              </g>
            ))}

            {/* Detected Aisle Walkways */}
            {isCinema &&
              geometry.aisleXs.map((ax) => (
                <g key={ax} style={{ pointerEvents: "none" }}>
                  <line
                    x1={ax}
                    y1={geometry.minY - 12}
                    x2={ax}
                    y2={geometry.maxY + 14}
                    stroke="rgba(229, 169, 60, 0.14)"
                    strokeDasharray="3 5"
                    strokeWidth={1}
                  />
                  <text
                    x={ax}
                    y={geometry.maxY + 30}
                    textAnchor="middle"
                    fill="#475569"
                    fontSize={7.5}
                    fontFamily="var(--font-jetbrains), monospace"
                    letterSpacing="0.18em"
                  >
                    AISLE
                  </text>
                </g>
              ))}

            {/* Row Labels */}
            {geometry.rowLabels.map((row) => (
              <text
                key={row.label}
                x={row.x}
                y={row.y}
                textAnchor="middle"
                fill="#64748B"
                fontSize={10}
                fontWeight={500}
                fontFamily="var(--font-jetbrains), monospace"
              >
                {row.label}
              </text>
            ))}

            {/* 3D-Sculpted Interactive Auditorium Chairs */}
            {seats.map((seat) => {
              const isSelected = selectedSet.has(seat.event_seat_id);
              const isMyHold = myHeldSet.has(seat.event_seat_id);
              const isFocused = focusedSeatId === seat.event_seat_id;
              const isBooked = seat.status === "BOOKED";
              const isHeldOther = seat.status === "HELD" && !isMyHold;
              const isHovered = hoveredSeat?.event_seat_id === seat.event_seat_id;
              const isFlashed = flashedSet.has(seat.event_seat_id);
              const clickable = !disabled && !isBooked && !isHeldOther && !isMyHold;
              const isRecliner = isCinema && seat.tier === "VIP";

              const w = isRecliner ? 23 : 19;
              const h = isRecliner ? 20 : 18;
              const rx = isRecliner ? 5 : 4;

              let fill = "#1A2334";
              let backFill = "#232F46";
              let stroke =
                seat.tier === "VIP"
                  ? "rgba(229, 169, 60, 0.85)"
                  : "rgba(255, 255, 255, 0.24)";
              let textFill = "#CBD5E1";
              let opacity = 1;

              if (isBooked) {
                fill = "#131822";
                backFill = "#181E2B";
                stroke = "rgba(255, 255, 255, 0.06)";
                textFill = "#475569";
                opacity = 0.42;
              } else if (isMyHold) {
                fill = "#10B981";
                backFill = "#34D399";
                stroke = "#6EE7B7";
                textFill = "#0B0E14";
              } else if (isSelected) {
                fill = "#06B6D4";
                backFill = "#22D3EE";
                stroke = "#A5F3FC";
                textFill = "#0B0E14";
              } else if (isHeldOther) {
                fill = "#F59E0B";
                backFill = "#FBBF24";
                stroke = "#FDE68A";
                textFill = "#0B0E14";
                opacity = 0.92;
              } else if (isHovered && clickable) {
                fill = "#28354E";
                backFill = "#334363";
                stroke = "#F8FAFC";
                textFill = "#F8FAFC";
              }

              return (
                <g
                  key={seat.event_seat_id}
                  filter={isSelected ? "url(#selectedGlow)" : "url(#seatShadow)"}
                  style={{
                    transformBox: "fill-box",
                    transformOrigin: "center",
                  }}
                  className={
                    clickable
                      ? "cursor-pointer transition-transform duration-150 ease-out hover:scale-115 active:scale-95"
                      : "cursor-pointer"
                  }
                  onMouseEnter={() => setHoveredSeat(seat)}
                  onMouseLeave={() => setHoveredSeat(null)}
                  onClick={() => {
                    if (clickable) {
                      onToggleSeat(seat);
                    } else if (onInspectSeat) {
                      onInspectSeat(seat);
                    }
                  }}
                >
                  {/* SSE Live Update Ripple */}
                  {isFlashed && (
                    <rect
                      x={seat.x_coord - w / 2 - 3}
                      y={seat.y_coord - h / 2 - 3}
                      width={w + 6}
                      height={h + 6}
                      rx={rx + 2}
                      fill="none"
                      stroke={
                        seat.status === "HELD"
                          ? "#F59E0B"
                          : seat.status === "BOOKED"
                            ? "#EF4444"
                            : "#10B981"
                      }
                      className="sse-seat-flash"
                    />
                  )}

                  {/* Active 3D POV Focus Ring */}
                  {isFocused && (
                    <rect
                      x={seat.x_coord - w / 2 - 3}
                      y={seat.y_coord - h / 2 - 3}
                      width={w + 6}
                      height={h + 6}
                      rx={rx + 2}
                      fill="none"
                      stroke="#E5A93C"
                      strokeWidth={1.3}
                      strokeDasharray="2.5 2"
                    />
                  )}

                  {/* Left & Right 3D Armrests */}
                  <rect
                    x={seat.x_coord - w / 2 - 1.5}
                    y={seat.y_coord - h / 2 + 4}
                    width={2.5}
                    height={h - 6}
                    rx={1}
                    fill={stroke}
                    opacity={opacity * 0.55}
                  />
                  <rect
                    x={seat.x_coord + w / 2 - 1}
                    y={seat.y_coord - h / 2 + 4}
                    width={2.5}
                    height={h - 6}
                    rx={1}
                    fill={stroke}
                    opacity={opacity * 0.55}
                  />

                  {/* Main Sculpted Seat Cushion */}
                  <rect
                    x={seat.x_coord - w / 2}
                    y={seat.y_coord - h / 2}
                    width={w}
                    height={h}
                    rx={rx}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected || isMyHold || isHovered ? 1.5 : 1}
                    opacity={opacity}
                  />

                  {/* Raised Backrest Rim (gives 3D chair depth) */}
                  <rect
                    x={seat.x_coord - w / 2 + 2.5}
                    y={seat.y_coord + h / 2 - 4.5}
                    width={w - 5}
                    height={3.2}
                    rx={1.5}
                    fill={backFill}
                    opacity={opacity * 0.9}
                    style={{ pointerEvents: "none" }}
                  />

                  {/* Gold Headrest Bar on VIP / Recliners */}
                  {isRecliner && (
                    <rect
                      x={seat.x_coord - w / 2 + 4.5}
                      y={seat.y_coord - h / 2 + 2}
                      width={w - 9}
                      height={2.2}
                      rx={1}
                      fill={
                        isSelected || isMyHold || isHeldOther ? "#0B0E14" : "#E5A93C"
                      }
                      opacity={opacity * 0.8}
                      style={{ pointerEvents: "none" }}
                    />
                  )}

                  {/* Seat Number */}
                  <text
                    x={seat.x_coord}
                    y={seat.y_coord + (isRecliner ? 2.5 : 1.8)}
                    textAnchor="middle"
                    fill={textFill}
                    fontSize={7.5}
                    fontWeight={isSelected || isMyHold || isHeldOther ? 700 : 500}
                    fontFamily="var(--font-jetbrains), monospace"
                    opacity={opacity}
                    style={{ pointerEvents: "none" }}
                  >
                    {seat.seat_number}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Bottom Inspection & Sightline Telemetry Bar */}
      <div
        className="flex min-h-[46px] items-center justify-between gap-3 border-t px-4 py-2 text-xs"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {hoveredSeat && hoveredSightline ? (
          <div className="flex flex-wrap items-center gap-3 font-telemetry">
            <span className="font-medium text-[#F8FAFC]">
              {hoveredSeat.section} · Row {hoveredSeat.row_label}, Seat{" "}
              {hoveredSeat.seat_number}
            </span>
            <span className="text-[#475569]">|</span>
            <span className="text-[#E5A93C]">
              {formatMoney(hoveredSeat.price_minor, currency)}
            </span>
            <span className="text-[#475569]">|</span>
            <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
              <Eye className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
              Sightline {hoveredSightline.score}/100 ({hoveredSightline.zoneLabel})
            </span>
          </div>
        ) : (
          <span className="flex items-center gap-2 text-[#64748B]">
            <Eye className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
            Click any seat to select it and preview its live 3D view of the{" "}
            {isCinema ? "screen" : "stage"}. Up to 6 seats per order.
          </span>
        )}
      </div>
    </div>
  );
}