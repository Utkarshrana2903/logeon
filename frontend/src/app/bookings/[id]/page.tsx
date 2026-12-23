"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Film,
  Layers,
  LayoutGrid,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { MouseEvent, useEffect, useMemo, useState } from "react";

import {
  API_BASE_URL,
  apiFetch,
  EventItem,
  formatEventDate,
  formatMoney,
  formatRuntime,
  TicketItem,
} from "@/lib/api";
import { fallbackNameFromEmail, useAuthStore } from "@/store/authStore";
import { useToastStore } from "@/store/toastStore";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

function buildQrPayload(ticket: TicketItem): string {
  return JSON.stringify({
    ticket_id: ticket.id,
    event_id: ticket.event_id,
    event_seat_id: ticket.event_seat_id,
    ticket_code: ticket.ticket_code,
    signature: ticket.hmac_signature,
  });
}

function formatTimeUntilShow(iso?: string): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= -3 * 3600 * 1000) return "Screening completed";
  if (diffMs <= 0) return "Showtime underway";
  if (diffMs <= 30 * 60 * 1000) return "Doors open now";

  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  if (days > 0) return `Starts in ${days}d ${hours}h`;
  if (hours > 0) return `Starts in ${hours}h ${mins}m`;
  return `Starts in ${mins}m`;
}

function CollectorPassCard({
  ticket,
  index,
  total,
  eventInfo,
  holderName,
  isCopied,
  isDownloading,
  proofOpen,
  onToggleProof,
  onCopyQr,
  onDownloadPdf,
}: {
  ticket: TicketItem;
  index: number;
  total: number;
  eventInfo?: EventItem;
  holderName: string;
  isCopied: boolean;
  isDownloading: boolean;
  proofOpen: boolean;
  onToggleProof: () => void;
  onCopyQr: () => void;
  onDownloadPdf: () => void;
}) {
  const qrString = buildQrPayload(ticket);
  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(50);
  const rotateX = useSpring(0, { stiffness: 220, damping: 24 });
  const rotateY = useSpring(0, { stiffness: 220, damping: 24 });
  const foilGlow = useMotionTemplate`radial-gradient(420px circle at ${mouseX}% ${mouseY}%, rgba(229, 169, 60, 0.14), transparent 65%)`;

  function handleMove(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    mouseX.set(px);
    mouseY.set(py);
    // Gentle 3D foil tilt so the QR stays razor-sharp and scannable
    rotateX.set(((py - 50) / 50) * -2.6);
    rotateY.set(((px - 50) / 50) * 2.6);
  }

  function handleLeave() {
    rotateX.set(0);
    rotateY.set(0);
  }

  const isCheckedIn = Boolean(ticket.checked_in_at);

  return (
    <div style={{ perspective: 1300 }}>
      <motion.article
        style={{
          rotateX,
          rotateY,
          transformStyle: "preserve-3d",
        }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        className="relative grid grid-cols-1 overflow-hidden rounded-[16px] border border-white/[0.11] bg-[#101520] shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9),0_0_40px_-18px_rgba(229,169,60,0.22)] md:grid-cols-12"
      >
        {/* Top Warm Projection Hairline */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px bg-gradient-to-r from-transparent via-[#E5A93C]/55 to-transparent" />

        {/* Subtle Film Backdrop Wash Behind Ticket Face */}
        {eventInfo?.backdrop_url && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={eventInfo.backdrop_url}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-105 object-cover object-[center_20%] opacity-[0.11] blur-[2px]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#101520] via-[#101520]/90 to-[#0B0F18]" />
          </div>
        )}

        {/* Cursor-Driven Gold Specular Foil Sweep */}
        <motion.div
          style={{ background: foilGlow }}
          className="pointer-events-none absolute inset-0 z-10"
        />

        {/* LEFT 8 COLS: Collector's Ticket Face */}
        <div className="relative z-20 flex flex-col justify-between p-6 sm:p-7 md:col-span-8">
          <div>
            {/* Top Ticket Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-telemetry text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#E5A93C]">
                  <Ticket className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ADMIT ONE
                </span>
                <span className="text-white/20">·</span>
                <span className="text-[#94A3B8]">
                  Pass {index + 1} of {total}
                </span>
                <span className="text-white/20">·</span>
                <span className="text-[#CBD5E1]">{ticket.ticket_code}</span>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-telemetry text-[10px] font-medium ${
                  isCheckedIn
                    ? "border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#F59E0B]"
                    : "border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isCheckedIn
                      ? "bg-[#F59E0B]"
                      : "bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.85)]"
                  }`}
                />
                {isCheckedIn ? "Checked in" : "Valid for entry"}
              </span>
            </div>

            {/* Movie Poster + Title Block */}
            <div className="mt-5 flex items-start gap-4">
              {eventInfo?.poster_url && (
                <div className="poster-stage-wash hidden h-[108px] w-[74px] shrink-0 overflow-hidden rounded-[8px] border border-[#E5A93C]/30 shadow-[0_12px_28px_-8px_rgba(0,0,0,0.85)] sm:block">
                  <img
                    src={eventInfo.poster_url}
                    alt={eventInfo.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-plate text-3xl leading-[1.08] text-[#F8FAFC] sm:text-4xl">
                    {eventInfo?.title ?? "Logeon Live Screening"}
                  </h2>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {eventInfo?.format_label && (
                    <span className="font-telemetry rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/12 px-2.5 py-0.5 text-[10px] font-medium text-[#E5A93C]">
                      {eventInfo.format_label}
                    </span>
                  )}
                  <span className="font-telemetry rounded-full border border-white/10 bg-[#0B0E14]/70 px-2.5 py-0.5 text-[10px] text-[#CBD5E1]">
                    {holderName}
                  </span>
                </div>

                {eventInfo && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin
                        className="h-3.5 w-3.5 text-[#E5A93C]/80"
                        strokeWidth={1.5}
                      />
                      {eventInfo.venue.name}, {eventInfo.venue.city}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-telemetry text-[#CBD5E1]">
                      <Calendar
                        className="h-3.5 w-3.5 text-[#64748B]"
                        strokeWidth={1.5}
                      />
                      {formatEventDate(eventInfo.starts_at)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Bold Seat Telemetry Strip */}
            <div className="mt-6 grid grid-cols-2 gap-3 rounded-[10px] border border-white/[0.08] bg-[#0B0E14]/75 p-4 sm:grid-cols-4">
              <div>
                <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                  Section
                </div>
                <div className="mt-1 truncate text-sm font-semibold text-[#F8FAFC]">
                  {ticket.section}
                </div>
              </div>
              <div>
                <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                  Row
                </div>
                <div className="font-telemetry mt-1 text-xl font-bold leading-none text-[#E5A93C]">
                  {ticket.row_label}
                </div>
              </div>
              <div>
                <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                  Seat
                </div>
                <div className="font-telemetry mt-1 text-xl font-bold leading-none text-[#F8FAFC]">
                  #{ticket.seat_number}
                </div>
              </div>
              <div>
                <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                  Fare
                </div>
                <div className="font-telemetry mt-1 text-base font-semibold text-[#F8FAFC]">
                  {formatMoney(ticket.price_minor, eventInfo?.currency ?? "INR")}
                </div>
              </div>
            </div>

            {/* Expandable Cryptographic HMAC Proof */}
            <div className="mt-3.5">
              <button
                type="button"
                onClick={onToggleProof}
                className="inline-flex items-center gap-1.5 font-telemetry text-[11px] text-[#64748B] transition-colors hover:text-[#CBD5E1]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.5} />
                <span>HMAC-SHA256 cryptographic signature</span>
                {proofOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
              </button>

              <AnimatePresence initial={false}>
                {proofOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 rounded-[7px] border border-white/[0.08] bg-[#070A10] px-3 py-2.5 font-telemetry text-[11px] text-[#94A3B8]">
                      <div className="mb-1 text-[9px] uppercase tracking-wider text-[#64748B]">
                        Signed digest (verified statelessly at gate)
                      </div>
                      <div className="break-all text-[#CBD5E1]">
                        {ticket.hmac_signature}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Primary Stub Actions */}
          <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/[0.07] pt-5">
            <button
              type="button"
              disabled={isDownloading}
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-2 rounded-[7px] bg-[#E5A93C] px-4 py-2.5 text-xs font-semibold text-[#0B0E14] shadow-[0_8px_24px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              {isDownloading ? "Preparing PDF..." : "Download A5 PDF pass"}
            </button>

            <button
              type="button"
              onClick={onCopyQr}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-white/15 bg-[#161D2C] px-3.5 py-2.5 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
            >
              {isCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.75} />
                  Copied QR payload
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Copy QR JSON
                </>
              )}
            </button>
          </div>
        </div>

        {/* RIGHT 4 COLS: Perforated Optical Gate Stub */}
        <div
          className="relative z-20 flex flex-col items-center justify-center border-t border-dashed p-6 md:col-span-4 md:border-l md:border-t-0"
          style={{
            backgroundColor: "#0B0F18",
            borderColor: "rgba(255, 255, 255, 0.16)",
          }}
        >
          {/* Die-Cut Perforation Notches */}
          <span
            className="pointer-events-none absolute -left-3 -top-3 hidden h-6 w-6 rounded-full border border-white/[0.11] md:block"
            style={{ backgroundColor: "var(--bg-canvas)" }}
          />
          <span
            className="pointer-events-none absolute -bottom-3 -left-3 hidden h-6 w-6 rounded-full border border-white/[0.11] md:block"
            style={{ backgroundColor: "var(--bg-canvas)" }}
          />

          <div className="mb-3 flex items-center gap-1.5 font-telemetry text-[10px] uppercase tracking-[0.2em] text-[#94A3B8]">
            <QrCode className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
            Optical Gate Pass
          </div>

          {/* Framed High-Contrast QR with Viewfinder Brackets */}
          <div className="relative rounded-[12px] border border-[#E5A93C]/30 bg-white p-3.5 shadow-[0_14px_38px_-10px_rgba(0,0,0,0.85)]">
            <span className="pointer-events-none absolute -left-1.5 -top-1.5 h-3.5 w-3.5 rounded-tl-[4px] border-l-2 border-t-2 border-[#E5A93C]" />
            <span className="pointer-events-none absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-tr-[4px] border-r-2 border-t-2 border-[#E5A93C]" />
            <span className="pointer-events-none absolute -bottom-1.5 -left-1.5 h-3.5 w-3.5 rounded-bl-[4px] border-b-2 border-l-2 border-[#E5A93C]" />
            <span className="pointer-events-none absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 rounded-br-[4px] border-b-2 border-r-2 border-[#E5A93C]" />

            <QRCodeSVG
              value={qrString}
              size={156}
              level="M"
              className={isCheckedIn ? "opacity-35" : ""}
            />

            {isCheckedIn && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="-rotate-12 rounded-[4px] border-2 border-[#F59E0B] bg-[#0B0E14]/90 px-2.5 py-1 font-telemetry text-[11px] font-bold tracking-widest text-[#F59E0B]">
                  CHECKED IN
                </span>
              </div>
            )}
          </div>

          <div className="mt-4 text-center">
            <div className="font-telemetry text-xs font-semibold tracking-wider text-[#F8FAFC]">
              {ticket.ticket_code}
            </div>
            <div className="mt-1 font-telemetry text-[10px] text-[#64748B]">
              Row {ticket.row_label} · Seat #{ticket.seat_number} · Single-use scan
            </div>
          </div>
        </div>
      </motion.article>
    </div>
  );
}

export default function BookingTicketsPage() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const { accessToken, email, fullName, role, openAuthModal, refreshSession } =
    useAuthStore();
  const pushToast = useToastStore((s) => s.push);

  const [viewMode, setViewMode] = useState<"DECK" | "ALL">("DECK");
  const [activeIndex, setActiveIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [expandedProofId, setExpandedProofId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ["booking-tickets", bookingId, accessToken],
    queryFn: () =>
      apiFetch<TicketItem[]>(`/bookings/${bookingId}/tickets`, {}, accessToken),
    enabled: Boolean(bookingId && accessToken),
    refetchInterval: (query) => {
      const data = query.state.data;
      return !data || data.length === 0 ? 1500 : false;
    },
  });

  const tickets = useMemo(() => {
    const raw = ticketsQuery.data ?? [];
    return [...raw].sort((a, b) =>
      a.row_label === b.row_label
        ? a.seat_number - b.seat_number
        : a.row_label.localeCompare(b.row_label)
    );
  }, [ticketsQuery.data]);

  const firstEventId = tickets[0]?.event_id;

  const eventQuery = useQuery({
    queryKey: ["event", firstEventId],
    queryFn: () => apiFetch<EventItem>(`/events/${firstEventId}`),
    enabled: Boolean(firstEventId),
  });

  useEffect(() => {
    if (activeIndex >= tickets.length && tickets.length > 0) {
      setActiveIndex(0);
    }
  }, [tickets.length, activeIndex]);

  // Keyboard arrow navigation when browsing multiple passes in Deck view
  useEffect(() => {
    if (viewMode !== "DECK" || tickets.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        setActiveIndex((i) => (i + 1) % tickets.length);
      } else if (e.key === "ArrowLeft") {
        setActiveIndex((i) => (i - 1 + tickets.length) % tickets.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, tickets.length]);

  async function fetchPdfBlob(ticket: TicketItem): Promise<Blob> {
    let token = accessToken;
    let res = await fetch(`${API_BASE_URL}/tickets/${ticket.id}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (res.status === 401) {
      token = await refreshSession();
      if (token) {
        res = await fetch(`${API_BASE_URL}/tickets/${ticket.id}/pdf`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    }

    if (!res.ok) {
      throw new Error("PDF is still generating — retry in a moment.");
    }
    return res.blob();
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function handleDownloadPdf(ticket: TicketItem) {
    if (!accessToken) return;
    setDownloadError(null);
    setDownloadingId(ticket.id);
    try {
      const blob = await fetchPdfBlob(ticket);
      triggerBlobDownload(blob, `${ticket.ticket_code}.pdf`);
      pushToast({
        variant: "success",
        title: `Downloaded ${ticket.ticket_code}.pdf`,
        description: "A5 PDF pass rendered by ReportLab & Celery.",
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not download PDF pass";
      setDownloadError(msg);
      pushToast({ variant: "error", title: "Download failed", description: msg });
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDownloadAllPdfs() {
    if (!accessToken || tickets.length === 0 || downloadingAll) return;
    setDownloadError(null);
    setDownloadingAll(true);
    try {
      let downloaded = 0;
      for (const ticket of tickets) {
        const blob = await fetchPdfBlob(ticket);
        triggerBlobDownload(blob, `${ticket.ticket_code}.pdf`);
        downloaded++;
      }
      pushToast({
        variant: "success",
        title: `Downloaded ${downloaded} PDF passes`,
        description: "All signed A5 passes saved to your downloads folder.",
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Some PDFs are still generating";
      setDownloadError(msg);
      pushToast({ variant: "error", title: "Download interrupted", description: msg });
    } finally {
      setDownloadingAll(false);
    }
  }

  async function handleCopyQr(ticket: TicketItem) {
    const payload = buildQrPayload(ticket);
    await navigator.clipboard.writeText(payload);
    setCopiedId(ticket.id);
    pushToast({
      variant: "info",
      title: "Copied signed QR payload",
      description: `Ticket ${ticket.ticket_code} JSON copied to clipboard.`,
    });
    setTimeout(
      () => setCopiedId((curr) => (curr === ticket.id ? null : curr)),
      2000
    );
  }

  // Group seats by section for the Order Folio sidebar
  const itemizedReceipt = useMemo(() => {
    const map = new Map<
      string,
      { section: string; count: number; totalMinor: number }
    >();
    for (const t of tickets) {
      const existing = map.get(t.section);
      if (!existing) {
        map.set(t.section, {
          section: t.section,
          count: 1,
          totalMinor: t.price_minor,
        });
      } else {
        existing.count++;
        existing.totalMinor += t.price_minor;
      }
    }
    return Array.from(map.values());
  }, [tickets]);

  const totalMinor = tickets.reduce((sum, t) => sum + t.price_minor, 0);
  const eventInfo = eventQuery.data;
  const runtime = formatRuntime(eventInfo?.runtime_mins);
  const countdown = formatTimeUntilShow(eventInfo?.starts_at);
  const holderName = fullName?.trim() || fallbackNameFromEmail(email);
  const isStaff = role === "ORGANIZER" || role === "ADMIN";
  const checkedInCount = tickets.filter((t) => Boolean(t.checked_in_at)).length;
  const activeTicket = tickets[activeIndex];

  return (
    <div className="min-h-screen w-full bg-[#0B0E14] pb-20">
      {/* FULL-BLEED THEATRICAL CONFIRMATION BANNER */}
      <section className="relative w-full overflow-hidden border-b border-white/[0.07]">
        {/* Ambilight Backdrop Color Bleed */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {eventInfo?.backdrop_url ? (
            <img
              src={eventInfo.backdrop_url}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-110 object-cover opacity-25 blur-3xl"
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(ellipse_at_80%_20%,rgba(229,169,60,0.2),transparent_65%)]" />
          )}
        </div>

        {eventInfo?.backdrop_url && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={eventInfo.backdrop_url}
              alt={eventInfo.title}
              className="h-full w-full object-cover object-[center_20%] opacity-35"
            />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/86 to-[#0B0E14]/55" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-transparent to-[#0B0E14]/65" />

        <div className="relative z-10 mx-auto max-w-[1440px] px-6 pb-8 pt-6 lg:px-10">
          {/* Top Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0B0E14]/70 px-3.5 py-1.5 text-[#CBD5E1] backdrop-blur-md transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC]"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                My passes & profile
              </Link>
              <Link
                href="/"
                className="hidden transition-colors hover:text-[#F8FAFC] sm:inline"
              >
                Box office
              </Link>
            </div>

            <div className="flex items-center gap-2.5">
              {isStaff && (
                <Link
                  href="/organizer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E5A93C]/35 bg-[#0B0E14]/75 px-3.5 py-1.5 text-xs font-medium text-[#E5A93C] backdrop-blur-md transition-colors hover:bg-[#E5A93C]/15"
                >
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Open gate scanner
                </Link>
              )}

              {tickets.length > 1 && (
                <button
                  type="button"
                  disabled={downloadingAll}
                  onClick={handleDownloadAllPdfs}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E5A93C] px-4 py-1.5 text-xs font-semibold text-[#0B0E14] shadow-[0_8px_22px_-8px_rgba(229,169,60,0.6)] transition-colors hover:bg-[#F0BA58] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {downloadingAll
                    ? "Downloading..."
                    : `Download all (${tickets.length}) PDFs`}
                </button>
              )}
            </div>
          </div>

          {/* Banner Title + Order Telemetry */}
          <div className="mt-7 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#10B981]/12 px-3 py-0.5 font-telemetry text-[11px] font-medium text-[#10B981]">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Order confirmed
                </span>
                {countdown && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5A93C]/35 bg-[#0B0E14]/70 px-3 py-0.5 font-telemetry text-[11px] text-[#E5A93C] backdrop-blur-md">
                    <Clock className="h-3 w-3" strokeWidth={1.5} />
                    {countdown}
                  </span>
                )}
                <span className="font-telemetry text-[11px] text-[#94A3B8]">
                  Ref #{bookingId.slice(0, 8).toUpperCase()}
                </span>
              </div>

              <h1 className="font-plate mt-2.5 text-4xl leading-[1.05] text-[#F8FAFC] sm:text-5xl">
                {eventInfo?.title ?? "Your Digital Cinema Passes"}
              </h1>

              {eventInfo && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#CBD5E1]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                    {eventInfo.venue.name}, {eventInfo.venue.city}
                  </span>
                  <span className="text-white/25">·</span>
                  <span className="inline-flex items-center gap-1.5 font-telemetry">
                    <Calendar className="h-3.5 w-3.5 text-[#94A3B8]" strokeWidth={1.5} />
                    {formatEventDate(eventInfo.starts_at)}
                  </span>
                  {runtime && (
                    <>
                      <span className="text-white/25">·</span>
                      <span className="font-telemetry text-[#94A3B8]">{runtime}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {tickets.length > 0 && (
              <div className="flex items-center gap-6 rounded-[12px] border border-white/[0.09] bg-[#0B0E14]/75 px-5 py-3.5 backdrop-blur-md">
                <div>
                  <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                    Seats Issued
                  </div>
                  <div className="font-telemetry mt-0.5 text-lg font-semibold text-[#F8FAFC]">
                    {tickets.map((t) => `${t.row_label}${t.seat_number}`).join(", ")}
                  </div>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div className="text-right">
                  <div className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                    Total Paid
                  </div>
                  <div className="font-telemetry mt-0.5 text-xl font-bold text-[#E5A93C]">
                    {formatMoney(totalMinor, eventInfo?.currency ?? "INR")}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MAIN 1440PX CONTENT AREA */}
      <div className="mx-auto max-w-[1440px] px-6 pt-8 lg:px-10">
        {!accessToken ? (
          <div className="mx-auto max-w-xl rounded-[14px] border border-white/[0.08] bg-[#101520] p-10 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/10 text-[#E5A93C]">
              <Lock className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <h2 className="font-plate mt-4 text-3xl text-[#F8FAFC]">
              Sign in to unlock your passes
            </h2>
            <p className="mt-2 text-xs text-[#94A3B8]">
              Authenticate with the account that placed this booking to view your
              HMAC-signed QR codes and download PDFs.
            </p>
            <button
              type="button"
              onClick={openAuthModal}
              className="mt-6 rounded-full bg-[#E5A93C] px-6 py-2.5 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#F0BA58]"
            >
              Sign in
            </button>
          </div>
        ) : ticketsQuery.isError ? (
          <div className="rounded-[12px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-6 text-sm text-[#FCA5A5]">
            Could not retrieve passes for this order. Make sure you are signed in as
            the booking owner.
          </div>
        ) : tickets.length === 0 ? (
          <div className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-8">
            <div className="flex items-center gap-2 font-telemetry text-xs text-[#E5A93C]">
              <Sparkles className="h-4 w-4 animate-pulse" strokeWidth={1.5} />
              Issuing HMAC-signed QR passes & rendering A5 PDFs via Celery...
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
              <div className="space-y-3 md:col-span-8">
                <div className="skeleton-pulse h-8 w-64 rounded-[6px]" />
                <div className="skeleton-pulse h-4 w-80 rounded-[4px]" />
                <div className="skeleton-pulse h-24 w-full rounded-[10px]" />
              </div>
              <div className="flex items-center justify-center md:col-span-4">
                <div className="skeleton-pulse h-44 w-44 rounded-[10px]" />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* LEFT 8 COLS: Interactive Collector's Pass Deck */}
            <div className="lg:col-span-8">
              {/* Pass Deck Switcher & Seat Pill Bar */}
              {tickets.length > 1 && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-white/[0.08] bg-[#101520]/85 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                      Seats:
                    </span>
                    {tickets.map((t, idx) => {
                      const isCurrent = viewMode === "DECK" && idx === activeIndex;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setViewMode("DECK");
                            setActiveIndex(idx);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-telemetry text-xs font-medium transition-all ${
                            isCurrent
                              ? "border-[#E5A93C] bg-[#E5A93C] text-[#0B0E14] shadow-[0_6px_16px_-6px_rgba(229,169,60,0.65)]"
                              : "border-white/10 bg-[#0B0E14] text-[#CBD5E1] hover:border-white/25 hover:text-[#F8FAFC]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              t.checked_in_at
                                ? "bg-[#F59E0B]"
                                : isCurrent
                                  ? "bg-[#0B0E14]"
                                  : "bg-[#10B981]"
                            }`}
                          />
                          {t.row_label}
                          {t.seat_number}
                        </button>
                      );
                    })}
                  </div>

                  {/* Deck vs Show All Toggle */}
                  <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#0B0E14] p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("DECK")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                        viewMode === "DECK"
                          ? "bg-[#1F293D] text-[#F8FAFC]"
                          : "text-[#94A3B8] hover:text-[#F1F5F9]"
                      }`}
                    >
                      <Layers className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                      Deck
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("ALL")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                        viewMode === "ALL"
                          ? "bg-[#1F293D] text-[#F8FAFC]"
                          : "text-[#94A3B8] hover:text-[#F1F5F9]"
                      }`}
                    >
                      <LayoutGrid className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                      All ({tickets.length})
                    </button>
                  </div>
                </div>
              )}

              {downloadError && (
                <div className="mb-4 rounded-[8px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
                  {downloadError}
                </div>
              )}

              {/* Focused Deck View OR All Passes Stacked */}
              {viewMode === "DECK" && activeTicket ? (
                <div>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTicket.id}
                      initial={{ opacity: 0, x: 18, scale: 0.99 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -18, scale: 0.99 }}
                      transition={{ duration: 0.24, ease: EASE_CINEMA }}
                    >
                      <CollectorPassCard
                        ticket={activeTicket}
                        index={activeIndex}
                        total={tickets.length}
                        eventInfo={eventInfo}
                        holderName={holderName}
                        isCopied={copiedId === activeTicket.id}
                        isDownloading={downloadingId === activeTicket.id}
                        proofOpen={expandedProofId === activeTicket.id}
                        onToggleProof={() =>
                          setExpandedProofId(
                            expandedProofId === activeTicket.id
                              ? null
                              : activeTicket.id
                          )
                        }
                        onCopyQr={() => handleCopyQr(activeTicket)}
                        onDownloadPdf={() => handleDownloadPdf(activeTicket)}
                      />
                    </motion.div>
                  </AnimatePresence>

                  {/* Previous / Next Controls */}
                  {tickets.length > 1 && (
                    <div className="mt-4 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveIndex(
                            (i) => (i - 1 + tickets.length) % tickets.length
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#101520] px-3.5 py-1.5 text-xs text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC]"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous seat
                      </button>

                      <span className="font-telemetry text-[11px] text-[#64748B]">
                        Pass {activeIndex + 1} of {tickets.length} · Use ← / → keys
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveIndex((i) => (i + 1) % tickets.length)
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#101520] px-3.5 py-1.5 text-xs text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC]"
                      >
                        Next seat
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {tickets.map((ticket, index) => (
                    <motion.div
                      key={ticket.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: index * 0.05,
                        ease: EASE_CINEMA,
                      }}
                    >
                      <CollectorPassCard
                        ticket={ticket}
                        index={index}
                        total={tickets.length}
                        eventInfo={eventInfo}
                        holderName={holderName}
                        isCopied={copiedId === ticket.id}
                        isDownloading={downloadingId === ticket.id}
                        proofOpen={expandedProofId === ticket.id}
                        onToggleProof={() =>
                          setExpandedProofId(
                            expandedProofId === ticket.id ? null : ticket.id
                          )
                        }
                        onCopyQr={() => handleCopyQr(ticket)}
                        onDownloadPdf={() => handleDownloadPdf(ticket)}
                      />
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* RIGHT 4 COLS: Order Receipt & Showtime Companion */}
            <aside className="space-y-5 lg:col-span-4">
              {/* Order Receipt Card */}
              <div className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-5">
                <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
                  <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                    Order Receipt
                  </h2>
                  <span className="font-telemetry text-[10px] text-[#10B981]">
                    PAID · ACID COMMITTED
                  </span>
                </div>

                <div className="mt-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Pass holder</span>
                    <span className="font-medium text-[#F1F5F9]">{holderName}</span>
                  </div>
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Order reference</span>
                    <span className="font-telemetry text-[#CBD5E1]">
                      #{bookingId.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Gate check-in</span>
                    <span className="font-telemetry text-[#CBD5E1]">
                      {checkedInCount} / {tickets.length} scanned
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4 text-xs">
                  {itemizedReceipt.map((line) => (
                    <div
                      key={line.section}
                      className="flex items-center justify-between text-[#94A3B8]"
                    >
                      <span>
                        {line.count} × {line.section}
                      </span>
                      <span className="font-telemetry text-[#CBD5E1]">
                        {formatMoney(line.totalMinor, eventInfo?.currency ?? "INR")}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Convenience fee</span>
                    <span className="font-telemetry text-[#10B981]">Waived (₹0)</span>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-white/[0.07] pt-3">
                    <span className="font-medium text-[#F1F5F9]">Total paid</span>
                    <span className="font-telemetry text-xl font-bold text-[#F8FAFC]">
                      {formatMoney(totalMinor, eventInfo?.currency ?? "INR")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Auditorium Entry Checklist */}
              <div className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-5">
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#F8FAFC]">
                  <Film className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                  Auditorium Entry Guide
                </div>

                <ul className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-[#94A3B8]">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5A93C]" />
                    <span>
                      Arrive <strong className="text-[#E2E8F0]">15 minutes before showtime</strong> for smooth lobby entry and concessions.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5A93C]" />
                    <span>
                      Present your <strong className="text-[#E2E8F0]">screen QR or A5 PDF pass</strong> at the optical gate. Each code is HMAC-SHA256 signed and single-use.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5A93C]" />
                    <span>
                      All confirmed passes stay synced inside your{" "}
                      <Link
                        href="/profile"
                        className="text-[#E5A93C] underline-offset-2 hover:underline"
                      >
                        Profile → My Passes
                      </Link>{" "}
                      hub across devices.
                    </span>
                  </li>
                </ul>

                {eventInfo && (
                  <div className="mt-5 flex flex-col gap-2 border-t border-white/[0.07] pt-4">
                    <Link
                      href={`/events/${eventInfo.id}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-white/15 bg-[#161D2C] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
                    >
                      View auditorium 3D seat map
                    </Link>
                    <Link
                      href="/"
                      className="inline-flex items-center justify-center rounded-[7px] px-3.5 py-2 text-xs text-[#94A3B8] transition-colors hover:text-[#F8FAFC]"
                    >
                      Explore more showtimes
                    </Link>
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}