"use client";

import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useMemo, useState } from "react";

import { formatMoney, LiveSeatItem } from "@/lib/api";

interface SeatMapSvgProps {
  seats: LiveSeatItem[];
  selectedIds: string[];
  myHeldIds: string[];
  flashedIds?: string[];
  currency: string;
  sseConnected: boolean;
  disabled?: boolean;
  onToggleSeat: (seat: LiveSeatItem) => void;
}

const TIER_LABELS: Record<string, string> = {
  VIP: "FLOOR VIP",
  STANDARD: "LOWER BOWL",
  BALCONY: "UPPER BALCONY",
};

export function SeatMapSvg({
  seats,
  selectedIds,
  myHeldIds,
  flashedIds = [],
  currency,
  sseConnected,
  disabled = false,
  onToggleSeat,
}: SeatMapSvgProps) {
  const [zoom, setZoom] = useState(1);
  const [hoveredSeat, setHoveredSeat] = useState<LiveSeatItem | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const myHeldSet = useMemo(() => new Set(myHeldIds), [myHeldIds]);
  const flashedSet = useMemo(() => new Set(flashedIds), [flashedIds]);

  const geometry = useMemo(() => {
    if (seats.length === 0) {
      return {
        viewBox: "0 0 900 540",
        minX: 100,
        maxX: 800,
        minY: 120,
        stageX: 150,
        stageWidth: 600,
        rowLabels: [] as { label: string; x: number; y: number }[],
        tierBands: [] as {
          tier: string;
          label: string;
          x: number;
          y: number;
          width: number;
          height: number;
        }[],
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const rowBounds = new Map<string, { minX: number; maxX: number; y: number }>();
    const tierY = new Map<string, { minY: number; maxY: number }>();

    for (const s of seats) {
      if (s.x_coord < minX) minX = s.x_coord;
      if (s.x_coord > maxX) maxX = s.x_coord;
      if (s.y_coord < minY) minY = s.y_coord;
      if (s.y_coord > maxY) maxY = s.y_coord;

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

      const t = tierY.get(s.tier);
      if (!t) {
        tierY.set(s.tier, { minY: s.y_coord, maxY: s.y_coord });
      } else {
        t.minY = Math.min(t.minY, s.y_coord);
        t.maxY = Math.max(t.maxY, s.y_coord);
      }
    }

    const padX = 64;
    const topSpace = 112;
    const padBottom = 40;
    const vbX = Math.floor(minX - padX);
    const vbY = Math.floor(minY - topSpace);
    const vbW = Math.ceil(maxX - minX + padX * 2);
    const vbH = Math.ceil(maxY - minY + topSpace + padBottom);

    const labels = Array.from(rowBounds.entries()).map(([label, pos]) => ({
      label,
      x: pos.minX - 28,
      y: pos.y + 3.5,
    }));

    const bands = Array.from(tierY.entries()).map(([tier, b]) => ({
      tier,
      label: TIER_LABELS[tier] ?? tier,
      x: minX - 42,
      y: b.minY - 15,
      width: maxX - minX + 84,
      height: b.maxY - b.minY + 30,
    }));

    return {
      viewBox: `${vbX} ${vbY} ${vbW} ${vbH}`,
      minX,
      maxX,
      minY,
      stageX: minX + (maxX - minX) * 0.08,
      stageWidth: (maxX - minX) * 0.84,
      rowLabels: labels,
      tierBands: bands,
    };
  }, [seats]);

  const stageY = geometry.minY - 82;
  const stageCenterX = geometry.stageX + geometry.stageWidth / 2;

  return (
    <div
      className="flex flex-col rounded-[8px] border"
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
                sseConnected ? "bg-[#06B6D4]" : "bg-[#64748B]"
              }`}
            />
            {sseConnected ? "Live SSE stream" : "Connecting..."}
          </span>

          <span className="hidden h-3 w-px bg-white/10 sm:inline-block" />

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] border border-[#E5A93C] bg-[#1C2333]" />
              VIP
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] border border-white/25 bg-[#1C2333]" />
              Available
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#06B6D4]" />
              Selected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#F59E0B]" />
              Held
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1F2937] opacity-50" />
              Booked
            </span>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
            className="rounded-[4px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <span className="font-telemetry w-11 text-center text-xs text-[#94A3B8]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            className="rounded-[4px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-[4px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
            aria-label="Reset zoom"
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* SVG Arena Floor */}
      <div className="relative overflow-auto bg-[#0B0E14] p-4">
        <div
          className="mx-auto origin-top transition-transform duration-200 ease-out"
          style={{ width: `${zoom * 100}%`, minWidth: "580px" }}
        >
          <svg
            viewBox={geometry.viewBox}
            className="h-auto w-full select-none"
            role="img"
            aria-label="Interactive stadium seat map"
          >
            <defs>
              <radialGradient id="stageGlow" cx="50%" cy="0%" r="75%">
                <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.16" />
                <stop offset="65%" stopColor="#E5A93C" stopOpacity="0.03" />
                <stop offset="100%" stopColor="#0B0E14" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Subtle Acoustic Stage Wash */}
            <ellipse
              cx={stageCenterX}
              cy={stageY + 52}
              rx={geometry.stageWidth * 0.62}
              ry={78}
              fill="url(#stageGlow)"
            />

            {/* Curved Proscenium Stage */}
            <g>
              <path
                d={`M ${geometry.stageX} ${stageY + 12}
                    L ${geometry.stageX + geometry.stageWidth} ${stageY + 12}
                    L ${geometry.stageX + geometry.stageWidth - 20} ${stageY + 42}
                    Q ${stageCenterX} ${stageY + 54} ${geometry.stageX + 20} ${stageY + 42}
                    Z`}
                fill="#131823"
                stroke="rgba(229, 169, 60, 0.45)"
                strokeWidth={1.2}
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
                STAGE — LOGEON GRAND ARENA
              </text>
            </g>

            {/* Tier Zone Bands */}
            {geometry.tierBands.map((band) => (
              <g key={band.tier}>
                <rect
                  x={band.x}
                  y={band.y}
                  width={band.width}
                  height={band.height}
                  rx={6}
                  fill={band.tier === "VIP" ? "rgba(229, 169, 60, 0.035)" : "rgba(255, 255, 255, 0.015)"}
                  stroke={
                    band.tier === "VIP"
                      ? "rgba(229, 169, 60, 0.16)"
                      : "rgba(255, 255, 255, 0.05)"
                  }
                  strokeWidth={1}
                />
                <text
                  x={band.x + band.width - 10}
                  y={band.y + 12}
                  textAnchor="end"
                  fill={band.tier === "VIP" ? "rgba(229, 169, 60, 0.7)" : "rgba(148, 163, 184, 0.45)"}
                  fontSize={8.5}
                  fontFamily="var(--font-jetbrains), monospace"
                  letterSpacing="0.14em"
                >
                  {band.label}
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
                fontFamily="var(--font-jetbrains), monospace"
              >
                {row.label}
              </text>
            ))}

            {/* 250 Numbered Seats */}
            {seats.map((seat) => {
              const isSelected = selectedSet.has(seat.event_seat_id);
              const isMyHold = myHeldSet.has(seat.event_seat_id);
              const isBooked = seat.status === "BOOKED";
              const isHeldOther = seat.status === "HELD" && !isMyHold;
              const isHovered = hoveredSeat?.event_seat_id === seat.event_seat_id;
              const isFlashed = flashedSet.has(seat.event_seat_id);
              const clickable = !disabled && !isBooked && !isHeldOther && !isMyHold;

              let fill = "#182030";
              let stroke =
                seat.tier === "VIP"
                  ? "rgba(229, 169, 60, 0.75)"
                  : "rgba(255, 255, 255, 0.22)";
              let textFill = "#94A3B8";
              let opacity = 1;

              if (isBooked) {
                fill = "#151B26";
                stroke = "rgba(255, 255, 255, 0.06)";
                textFill = "#475569";
                opacity = 0.45;
              } else if (isMyHold) {
                fill = "#10B981";
                stroke = "#34D399";
                textFill = "#0B0E14";
              } else if (isSelected) {
                fill = "#06B6D4";
                stroke = "#67E8F9";
                textFill = "#0B0E14";
              } else if (isHeldOther) {
                fill = "#F59E0B";
                stroke = "#FBBF24";
                textFill = "#0B0E14";
                opacity = 0.9;
              } else if (isHovered && clickable) {
                fill = "#243047";
                stroke = "#F1F5F9";
                textFill = "#F1F5F9";
              }

              return (
                <g
                  key={seat.event_seat_id}
                  className={clickable ? "cursor-pointer" : "cursor-not-allowed"}
                  onMouseEnter={() => setHoveredSeat(seat)}
                  onMouseLeave={() => setHoveredSeat(null)}
                  onClick={() => {
                    if (clickable) onToggleSeat(seat);
                  }}
                >
                  {isFlashed && (
                    <rect
                      x={seat.x_coord - 11}
                      y={seat.y_coord - 11}
                      width={22}
                      height={22}
                      rx={4}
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
                  <rect
                    x={seat.x_coord - 9}
                    y={seat.y_coord - 9}
                    width={18}
                    height={18}
                    rx={3.5}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected || isMyHold || isHovered ? 1.6 : 1}
                    opacity={opacity}
                  />
                  <text
                    x={seat.x_coord}
                    y={seat.y_coord + 2.8}
                    textAnchor="middle"
                    fill={textFill}
                    fontSize={7.5}
                    fontWeight={isSelected || isMyHold || isHeldOther ? 600 : 400}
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

      {/* Bottom Inspection Telemetry Bar */}
      <div
        className="flex min-h-[44px] items-center justify-between border-t px-4 py-2 text-xs"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {hoveredSeat ? (
          <div className="flex flex-wrap items-center gap-3 font-telemetry">
            <span className="font-medium text-[#F1F5F9]">
              {hoveredSeat.section} · Row {hoveredSeat.row_label}, Seat{" "}
              {hoveredSeat.seat_number}
            </span>
            <span className="text-[#64748B]">|</span>
            <span className="text-[#E5A93C]">
              {formatMoney(hoveredSeat.price_minor, currency)}
            </span>
            <span className="text-[#64748B]">|</span>
            <span
              className={
                hoveredSeat.status === "AVAILABLE"
                  ? "text-[#10B981]"
                  : hoveredSeat.status === "HELD"
                    ? "text-[#F59E0B]"
                    : "text-[#64748B]"
              }
            >
              {hoveredSeat.status}
            </span>
          </div>
        ) : (
          <span className="text-[#64748B]">
            Hover any seat to inspect section and INR fare. Select up to 6 seats per order.
          </span>
        )}
      </div>
    </div>
  );
}