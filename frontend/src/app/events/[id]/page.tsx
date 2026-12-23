"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Calendar,
  Clock,
  CreditCard,
  Eye,
  Film,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { SeatMapSvg } from "@/components/SeatMapSvg";
import {
  computeSeatSightline,
  SeatPovModal,
  SeatPovViewport,
} from "@/components/SeatPov3D";
import {
  API_BASE_URL,
  apiFetch,
  ApiError,
  BookingResponse,
  CheckoutResponse,
  EventItem,
  EventSeatMap,
  formatEventDate,
  formatMoney,
  formatRuntime,
  LiveSeatItem,
} from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useBookingHistoryStore } from "@/store/bookingHistoryStore";
import { useToastStore } from "@/store/toastStore";

const MAX_SEATS = 6;
const HOLD_DURATION_SECS = 600;
const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function EventSeatMapPage() {
  const params = useParams<{ id: string }>();
  const eventId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accessToken, openAuthModal } = useAuthStore();
  const addBookingToHistory = useBookingHistoryStore((s) => s.addBooking);
  const pushToast = useToastStore((s) => s.push);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [focusedSeatId, setFocusedSeatId] = useState<string | null>(null);
  const [povModalOpen, setPovModalOpen] = useState(false);
  const [flashedIds, setFlashedIds] = useState<string[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [sseConnected, setSseConnected] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"hold" | "pay" | "release" | null>(
    null
  );
  const [simulating, setSimulating] = useState(false);

  const eventQuery = useQuery({
    queryKey: ["event", eventId],
    queryFn: () => apiFetch<EventItem>(`/events/${eventId}`),
    enabled: Boolean(eventId),
  });

  const seatMapQuery = useQuery({
    queryKey: ["seat-map", eventId],
    queryFn: () => apiFetch<EventSeatMap>(`/events/${eventId}/seats`),
    enabled: Boolean(eventId),
  });

  // Live SSE subscription: patches HELD / AVAILABLE / BOOKED deltas & flashes changed seats
  useEffect(() => {
    if (!eventId) return;

    const es = new EventSource(`${API_BASE_URL}/events/${eventId}/stream`);

    es.addEventListener("connected", () => {
      setSseConnected(true);
    });

    es.addEventListener("seat_update", (evt) => {
      try {
        const update = JSON.parse((evt as MessageEvent).data) as {
          seat_ids: string[];
          status: "AVAILABLE" | "HELD" | "BOOKED";
        };
        const updatedSet = new Set(update.seat_ids);

        setFlashedIds((prev) => Array.from(new Set([...prev, ...update.seat_ids])));
        setTimeout(() => {
          setFlashedIds((prev) => prev.filter((id) => !updatedSet.has(id)));
        }, 950);

        queryClient.setQueryData<EventSeatMap>(["seat-map", eventId], (prev) => {
          if (!prev) return prev;
          const nextSeats = prev.seats.map((s) =>
            updatedSet.has(s.event_seat_id) ? { ...s, status: update.status } : s
          );
          let available = 0;
          let held = 0;
          let booked = 0;
          for (const s of nextSeats) {
            if (s.status === "AVAILABLE") available++;
            else if (s.status === "HELD") held++;
            else booked++;
          }
          return {
            ...prev,
            available_count: available,
            held_count: held,
            booked_count: booked,
            seats: nextSeats,
          };
        });

        if (update.status !== "AVAILABLE") {
          setSelectedIds((prev) => {
            const remaining = prev.filter((id) => !updatedSet.has(id));
            if (remaining.length < prev.length) {
              const msg =
                "A selected seat was just held by another buyer and removed from your cart.";
              setActionError(msg);
              pushToast({
                variant: "warning",
                title: "Seat claimed over SSE",
                description: msg,
              });
            }
            return remaining;
          });
        }
      } catch {
        // ignore malformed SSE payloads
      }
    });

    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [eventId, queryClient, pushToast]);

  // Server-synced countdown timer for active Redis Lua hold
  useEffect(() => {
    if (!activeBooking) {
      setSecondsLeft(0);
      return;
    }

    const computeRemaining = () => {
      const expiresMs = new Date(activeBooking.expires_at).getTime();
      return Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
    };

    setSecondsLeft(computeRemaining());
    const interval = setInterval(() => {
      const left = computeRemaining();
      setSecondsLeft(left);
      if (left <= 0) {
        clearInterval(interval);
        setActiveBooking(null);
        setActionError("Your 10-minute seat hold expired and was returned to inventory.");
        pushToast({
          variant: "warning",
          title: "Seat hold expired",
          description: "Your reserved seats have returned to available inventory.",
        });
        queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeBooking, eventId, queryClient, pushToast]);

  const allSeats = seatMapQuery.data?.seats ?? [];

  const seatsById = useMemo(() => {
    const map = new Map<string, LiveSeatItem>();
    for (const s of allSeats) {
      map.set(s.event_seat_id, s);
    }
    return map;
  }, [allSeats]);

  // Pick a default center sweet-spot seat for the 3D preview before user clicks
  const defaultPreviewSeat = useMemo(() => {
    if (allSeats.length === 0) return null;
    const venueType = eventQuery.data?.venue.venue_type ?? "CINEMA";
    let best = allSeats[0];
    let bestScore = -1;
    for (const s of allSeats) {
      const sc = computeSeatSightline(s, allSeats, venueType).score;
      if (sc > bestScore) {
        bestScore = sc;
        best = s;
      }
    }
    return best;
  }, [allSeats, eventQuery.data?.venue.venue_type]);

  const displayedSeatIds = activeBooking ? activeBooking.held_seat_ids : selectedIds;
  const displayedSeats = displayedSeatIds
    .map((id) => seatsById.get(id))
    .filter((s): s is LiveSeatItem => Boolean(s));

  const activePovSeat = useMemo(() => {
    if (focusedSeatId && seatsById.has(focusedSeatId)) {
      return seatsById.get(focusedSeatId)!;
    }
    if (displayedSeats.length > 0) {
      return displayedSeats[displayedSeats.length - 1];
    }
    return defaultPreviewSeat;
  }, [focusedSeatId, seatsById, displayedSeats, defaultPreviewSeat]);

  // Tier summary (live open seats + price per real auditorium section)
  const tierSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        tier: string;
        section: string;
        priceMinor: number;
        available: number;
        total: number;
      }
    >();
    for (const s of allSeats) {
      const existing = map.get(s.tier);
      if (!existing) {
        map.set(s.tier, {
          tier: s.tier,
          section: s.section,
          priceMinor: s.price_minor,
          available: s.status === "AVAILABLE" ? 1 : 0,
          total: 1,
        });
      } else {
        existing.total++;
        if (s.status === "AVAILABLE") existing.available++;
      }
    }
    const order = { VIP: 0, STANDARD: 1, BALCONY: 2 } as Record<string, number>;
    return Array.from(map.values()).sort(
      (a, b) => (order[a.tier] ?? 9) - (order[b.tier] ?? 9)
    );
  }, [allSeats]);

  // Group selected seats by section for clean itemized fare receipt
  const itemizedBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { section: string; count: number; unitMinor: number; totalMinor: number }
    >();
    for (const s of displayedSeats) {
      const existing = map.get(s.section);
      if (!existing) {
        map.set(s.section, {
          section: s.section,
          count: 1,
          unitMinor: s.price_minor,
          totalMinor: s.price_minor,
        });
      } else {
        existing.count++;
        existing.totalMinor += s.price_minor;
      }
    }
    return Array.from(map.values());
  }, [displayedSeats]);

  const subtotalMinor = activeBooking
    ? activeBooking.total_amount_minor
    : displayedSeats.reduce((sum, s) => sum + s.price_minor, 0);

  const currency = seatMapQuery.data?.currency ?? eventQuery.data?.currency ?? "INR";
  const ev = eventQuery.data;
  const runtime = formatRuntime(ev?.runtime_mins);
  const isCinema = ev?.venue.venue_type === "CINEMA";
  const holdProgressPct = Math.max(
    0,
    Math.min(100, (secondsLeft / HOLD_DURATION_SECS) * 100)
  );

  function handleToggleSeat(seat: LiveSeatItem) {
    setFocusedSeatId(seat.event_seat_id);
    if (activeBooking) return;
    setActionError(null);
    setSelectedIds((prev) => {
      if (prev.includes(seat.event_seat_id)) {
        return prev.filter((id) => id !== seat.event_seat_id);
      }
      if (prev.length >= MAX_SEATS) {
        setActionError(`You can hold up to ${MAX_SEATS} seats per order.`);
        return prev;
      }
      return [...prev, seat.event_seat_id];
    });
  }

  // Smart "Best 2" picker: chooses 2 centered adjacent open seats in the clicked tier
  function handleQuickPickTier(tier: string) {
    if (activeBooking) return;
    const venueType = ev?.venue.venue_type ?? "CINEMA";
    const candidates = allSeats.filter(
      (s) => s.tier === tier && s.status === "AVAILABLE"
    );
    if (candidates.length === 0) return;

    const byRow = new Map<string, LiveSeatItem[]>();
    for (const s of candidates) {
      const list = byRow.get(s.row_label) ?? [];
      list.push(s);
      byRow.set(s.row_label, list);
    }

    let bestPair: LiveSeatItem[] = [];
    let bestScore = -1;

    for (const rowSeats of byRow.values()) {
      rowSeats.sort((a, b) => a.seat_number - b.seat_number);
      for (let i = 0; i < rowSeats.length - 1; i++) {
        if (rowSeats[i + 1].seat_number === rowSeats[i].seat_number + 1) {
          const avgScore =
            (computeSeatSightline(rowSeats[i], allSeats, venueType).score +
              computeSeatSightline(rowSeats[i + 1], allSeats, venueType).score) /
            2;
          if (avgScore > bestScore) {
            bestScore = avgScore;
            bestPair = [rowSeats[i], rowSeats[i + 1]];
          }
        }
      }
    }

    const picked = bestPair.length === 2 ? bestPair : [candidates[0]];
    setActionError(null);
    setSelectedIds(picked.map((s) => s.event_seat_id));
    setFocusedSeatId(picked[0].event_seat_id);
    pushToast({
      variant: "info",
      title: `Auto-picked best ${picked.length} in ${picked[0].section}`,
      description: `Row ${picked[0].row_label}, Seat ${picked.map((s) => s.seat_number).join(" & ")} — previewing 3D view.`,
    });
  }

  async function handleSimulateRush() {
    if (!eventId || simulating) return;
    setSimulating(true);
    try {
      const res = await apiFetch<{
        started: boolean;
        simulated_buyers?: number;
        message?: string;
      }>(`/events/${eventId}/simulate-rush?buyers=16`, {
        method: "POST",
      });
      if (res.started) {
        pushToast({
          variant: "info",
          title: `Live rush started (${res.simulated_buyers ?? 16} buyers)`,
          description:
            "Watch seats lock amber over Redis Pub/Sub SSE and ripple back to open.",
        });
      } else {
        pushToast({
          variant: "warning",
          title: "Simulation skipped",
          description: res.message ?? "No available seats left to simulate.",
        });
      }
    } catch (err) {
      pushToast({
        variant: "error",
        title: "Could not start rush simulation",
        description: err instanceof ApiError ? err.detail : "Backend error",
      });
    } finally {
      setTimeout(() => setSimulating(false), 1800);
    }
  }

  async function handleAcquireHold() {
    if (!accessToken) {
      openAuthModal();
      return;
    }
    if (selectedIds.length === 0) return;

    setActionError(null);
    setBusyAction("hold");
    try {
      const booking = await apiFetch<BookingResponse>(
        `/events/${eventId}/holds`,
        {
          method: "POST",
          body: JSON.stringify({
            event_seat_ids: selectedIds,
            idempotency_key: `web-${crypto.randomUUID()}`,
          }),
        },
        accessToken
      );
      setActiveBooking(booking);
      setSelectedIds([]);
      pushToast({
        variant: "success",
        title: `Held ${booking.held_seat_ids.length} seat${booking.held_seat_ids.length === 1 ? "" : "s"} in Redis`,
        description: "10-minute atomic Lua lock acquired. Complete payment to finalize.",
      });
      queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setActionError(`409 Conflict — ${err.detail}`);
        pushToast({
          variant: "warning",
          title: "409 Conflict — Seat race lost",
          description: err.detail,
        });
        queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
      } else {
        const msg = err instanceof ApiError ? err.detail : "Could not hold seats";
        setActionError(msg);
        pushToast({ variant: "error", title: "Hold failed", description: msg });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReleaseHold() {
    if (!activeBooking || !accessToken) return;
    setActionError(null);
    setBusyAction("release");
    try {
      await apiFetch(`/holds/${activeBooking.id}`, { method: "DELETE" }, accessToken);
      setActiveBooking(null);
      pushToast({
        variant: "info",
        title: "Hold released",
        description: "Seats returned to available inventory over SSE.",
      });
      queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "Could not release hold";
      setActionError(msg);
      pushToast({ variant: "error", title: "Release failed", description: msg });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCompletePayment() {
    if (!activeBooking || !accessToken) return;
    setActionError(null);
    setBusyAction("pay");
    try {
      const checkout = await apiFetch<CheckoutResponse>(
        `/bookings/${activeBooking.id}/checkout`,
        { method: "POST" },
        accessToken
      );

      if (!checkout.dev_webhook_payload || !checkout.dev_webhook_signature) {
        throw new Error("Mock webhook payload missing from checkout response");
      }

      await apiFetch<BookingResponse>("/webhooks/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Logeon-Signature": checkout.dev_webhook_signature,
        },
        body: JSON.stringify(checkout.dev_webhook_payload),
      });

      if (ev) {
        addBookingToHistory({
          bookingId: activeBooking.id,
          eventId: ev.id,
          eventTitle: ev.title,
          venueName: ev.venue.name,
          city: ev.venue.city,
          startsAt: ev.starts_at,
          seatCount: activeBooking.held_seat_ids.length,
          totalMinor: activeBooking.total_amount_minor,
          currency: activeBooking.currency,
          createdAt: new Date().toISOString(),
        });
      }

      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      pushToast({
        variant: "success",
        title: "Payment confirmed",
        description: "Issuing HMAC-signed QR passes & A5 PDFs via Celery.",
      });
      router.push(`/bookings/${activeBooking.id}`);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Payment confirmation failed";
      setActionError(msg);
      pushToast({ variant: "error", title: "Checkout failed", description: msg });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_CINEMA }}
      className="mx-auto max-w-[1440px] px-6 py-7 lg:px-10"
    >
      {/* Top Auditorium Header */}
      <div className="flex flex-col justify-between gap-4 pb-6 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
            <Link
              href={`/title/${eventId}`}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              Showtimes & cast
            </Link>
            <span className="text-white/20">/</span>
            <Link href="/" className="transition-colors hover:text-[#F8FAFC]">
              Box office
            </Link>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-plate text-3xl leading-tight text-[#F8FAFC] sm:text-4xl">
              {ev?.title ?? "Loading auditorium..."}
            </h1>
            {ev?.format_label && (
              <span className="font-telemetry rounded-full border border-[#E5A93C]/40 bg-[#E5A93C]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#E5A93C]">
                {ev.format_label}
              </span>
            )}
          </div>

          {ev && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94A3B8]">
              {isCinema && (
                <span className="inline-flex items-center gap-1">
                  <Film className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                  Cinema
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                {ev.venue.name}, {ev.venue.city}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="inline-flex items-center gap-1 font-telemetry text-[#CBD5E1]">
                <Calendar className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                {formatEventDate(ev.starts_at)}
              </span>
              {ev.rating && (
                <>
                  <span className="text-[#475569]">·</span>
                  <span className="inline-flex items-center gap-1 font-telemetry text-[#FDE68A]">
                    <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                    {ev.rating.toFixed(1)}
                  </span>
                </>
              )}
              {runtime && (
                <>
                  <span className="text-[#475569]">·</span>
                  <span className="font-telemetry">{runtime}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Telemetry + 3D POV Launcher + Rush Simulator */}
        <div className="flex flex-wrap items-center gap-2.5">
          {seatMapQuery.data && (
            <div
              className="flex items-center gap-4 rounded-full border px-4 py-2 font-telemetry text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <span className="text-[#10B981]">
                {seatMapQuery.data.available_count} available
              </span>
              <span className="text-[#F59E0B]">
                {seatMapQuery.data.held_count} held
              </span>
              <span className="text-[#64748B]">
                {seatMapQuery.data.booked_count} booked
              </span>
            </div>
          )}

          {activePovSeat && (
            <button
              type="button"
              onClick={() => setPovModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#131823] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
            >
              <Eye className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
              3D Seat View
            </button>
          )}

          <button
            type="button"
            disabled={simulating || !seatMapQuery.data}
            onClick={handleSimulateRush}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5A93C]/40 bg-[#E5A93C]/10 px-3.5 py-2 text-xs font-medium text-[#E5A93C] transition-colors hover:bg-[#E5A93C]/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5" strokeWidth={1.5} />
            {simulating ? "Simulating..." : "Simulate live rush"}
          </button>
        </div>
      </div>

      {/* Main Split: Interactive 3D Auditorium Chart (Left 8) + Box-Office Folio (Right 4) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {seatMapQuery.isLoading ? (
            <div
              className="skeleton-pulse h-[540px] w-full rounded-[12px] border"
              style={{ borderColor: "var(--border-hairline)" }}
            />
          ) : (
            <SeatMapSvg
              seats={allSeats}
              selectedIds={selectedIds}
              myHeldIds={activeBooking?.held_seat_ids ?? []}
              focusedSeatId={activePovSeat?.event_seat_id ?? null}
              flashedIds={flashedIds}
              currency={currency}
              sseConnected={sseConnected}
              venueType={ev?.venue.venue_type ?? "ARENA"}
              venueName={ev?.venue.name ?? "Logeon Grand Arena"}
              disabled={Boolean(activeBooking)}
              onToggleSeat={handleToggleSeat}
              onInspectSeat={(seat) => {
                setFocusedSeatId(seat.event_seat_id);
                setPovModalOpen(true);
              }}
            />
          )}
        </div>

        {/* Right: Informative Box-Office Booking Folio */}
        <aside className="lg:col-span-4">
          <div
            className="sticky top-20 overflow-hidden rounded-[12px] border"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            {/* 1. Compact Screening Identity Strip */}
            {ev && (
              <div className="flex items-center gap-3.5 border-b border-white/[0.07] bg-[#0E131D] p-4">
                <div className="poster-stage-wash h-14 w-10 shrink-0 overflow-hidden rounded-[5px] border border-white/10">
                  {ev.poster_url ? (
                    <img
                      src={ev.poster_url}
                      alt={ev.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Ticket className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-sm font-semibold text-[#F8FAFC]">
                    {ev.title}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                    {ev.venue.name}
                  </div>
                  <div className="mt-0.5 font-telemetry text-[10px] text-[#E5A93C]">
                    {formatEventDate(ev.starts_at)}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-5 p-5">
              {/* 2. Embedded Live 3D View-From-Seat Preview */}
              {activePovSeat && ev && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-telemetry text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      <Eye className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.75} />
                      Live 3D seat perspective
                    </span>
                    <span className="font-telemetry text-[10px] text-[#64748B]">
                      {displayedSeats.length > 0 ? "Your seat" : "Sweetspot sample"}
                    </span>
                  </div>

                  <SeatPovViewport
                    seat={activePovSeat}
                    allSeats={allSeats}
                    movieTitle={ev.title}
                    backdropUrl={ev.backdrop_url}
                    posterUrl={ev.poster_url}
                    formatLabel={ev.format_label}
                    venueName={ev.venue.name}
                    venueType={ev.venue.venue_type ?? "CINEMA"}
                    compact={true}
                    onExpand={() => setPovModalOpen(true)}
                  />
                </div>
              )}

              {/* 3. Active Hold Timer with Shrinking Bar */}
              {activeBooking && (
                <div
                  className={`overflow-hidden rounded-[8px] border ${
                    secondsLeft < 120
                      ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]"
                      : "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]"
                  }`}
                >
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Redis Lua hold expires in
                    </span>
                    <span className="font-telemetry text-base font-semibold">
                      {formatCountdown(secondsLeft)}
                    </span>
                  </div>
                  <div className="h-1 w-full bg-black/30">
                    <div
                      className={`h-full transition-all duration-1000 ${
                        secondsLeft < 120 ? "bg-[#EF4444]" : "bg-[#F59E0B]"
                      }`}
                      style={{ width: `${holdProgressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* 4. Selected Seats OR Interactive Seating Tier Guide */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                    {activeBooking
                      ? "Reserved seats"
                      : displayedSeats.length > 0
                        ? "Selected seats"
                        : "Seating tiers & quick pick"}
                  </h2>
                  <span className="font-telemetry text-[11px] text-[#94A3B8]">
                    {displayedSeats.length} / {MAX_SEATS} selected
                  </span>
                </div>

                {displayedSeats.length === 0 ? (
                  <div className="space-y-2">
                    {tierSummary.map((tier) => (
                      <div
                        key={tier.tier}
                        className="flex items-center justify-between gap-2 rounded-[8px] border border-white/[0.07] bg-[#0B0E14]/80 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                tier.tier === "VIP"
                                  ? "bg-[#E5A93C]"
                                  : tier.tier === "STANDARD"
                                    ? "bg-[#06B6D4]"
                                    : "bg-[#94A3B8]"
                              }`}
                            />
                            <span className="truncate text-xs font-medium text-[#F1F5F9]">
                              {tier.section}
                            </span>
                          </div>
                          <div className="mt-0.5 pl-3.5 font-telemetry text-[10px] text-[#64748B]">
                            {formatMoney(tier.priceMinor, currency)} ·{" "}
                            <span className="text-[#10B981]">
                              {tier.available} open
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={tier.available === 0}
                          onClick={() => handleQuickPickTier(tier.tier)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-white/10 bg-[#131823] px-2.5 py-1 font-telemetry text-[10px] text-[#CBD5E1] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C] disabled:opacity-35"
                        >
                          <Sparkles className="h-2.5 w-2.5 text-[#E5A93C]" />
                          Best {Math.min(2, tier.available)}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="max-h-[210px] space-y-2 overflow-y-auto pr-0.5">
                    <AnimatePresence initial={false}>
                      {displayedSeats.map((seat) => {
                        const sl = computeSeatSightline(
                          seat,
                          allSeats,
                          ev?.venue.venue_type ?? "CINEMA"
                        );
                        const isFocused =
                          activePovSeat?.event_seat_id === seat.event_seat_id;

                        return (
                          <motion.div
                            key={seat.event_seat_id}
                            layout
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 12 }}
                            transition={{ duration: 0.18, ease: EASE_CINEMA }}
                            className={`flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-xs transition-colors ${
                              isFocused
                                ? "border-[#E5A93C]/45 bg-[#141C2B]"
                                : "border-white/[0.08] bg-[#0B0E14]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-medium text-[#F8FAFC]">
                                <span className="font-telemetry rounded-[3px] bg-[#06B6D4]/15 px-1.5 py-0.5 text-[10px] text-[#67E8F9]">
                                  {seat.row_label}
                                  {seat.seat_number}
                                </span>
                                <span className="truncate">{seat.section}</span>
                              </div>
                              <div className="mt-0.5 font-telemetry text-[10px] text-[#64748B]">
                                Sightline{" "}
                                <span className="text-[#10B981]">{sl.score}/100</span>{" "}
                                · {sl.angleDeg === 0 ? "Center" : `${sl.angleDeg}°`}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="font-telemetry font-medium text-[#F8FAFC]">
                                {formatMoney(seat.price_minor, currency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedSeatId(seat.event_seat_id);
                                  setPovModalOpen(true);
                                }}
                                title="Open 3D view from this seat"
                                className="rounded-[4px] border border-white/10 p-1 text-[#94A3B8] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
                              >
                                <Eye className="h-3 w-3" strokeWidth={1.75} />
                              </button>
                              {!activeBooking && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleSeat(seat)}
                                  title="Remove seat"
                                  className="rounded-[4px] border border-white/10 p-1 text-[#64748B] transition-colors hover:border-[#EF4444]/40 hover:text-[#FCA5A5]"
                                >
                                  <X className="h-3 w-3" strokeWidth={1.75} />
                                </button>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>

              {/* 5. Itemized Fare Breakdown */}
              <div className="space-y-2 border-t border-white/[0.08] pt-4 text-xs">
                {itemizedBreakdown.map((line) => (
                  <div
                    key={line.section}
                    className="flex items-center justify-between text-[#94A3B8]"
                  >
                    <span>
                      {line.count} × {line.section}
                    </span>
                    <span className="font-telemetry text-[#CBD5E1]">
                      {formatMoney(line.totalMinor, currency)}
                    </span>
                  </div>
                ))}

                {displayedSeats.length > 0 && (
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span>Convenience fee</span>
                    <span className="font-telemetry text-[#10B981]">
                      Waived (₹0)
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-white/[0.07] pt-3">
                  <div>
                    <div className="text-xs font-medium text-[#CBD5E1]">
                      Total payable
                    </div>
                    <div className="font-telemetry text-[10px] text-[#64748B]">
                      Incl. taxes · Exact INR paise
                    </div>
                  </div>
                  <span className="font-telemetry text-2xl font-semibold text-[#F8FAFC]">
                    {formatMoney(subtotalMinor, currency)}
                  </span>
                </div>
              </div>

              {actionError && (
                <div className="flex items-start gap-2 rounded-[6px] border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>{actionError}</span>
                </div>
              )}

              {/* 6. Primary Checkout Actions */}
              <div className="space-y-2.5">
                {!activeBooking ? (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0 || busyAction !== null}
                    onClick={handleAcquireHold}
                    className="flex w-full items-center justify-center gap-2 rounded-[7px] bg-[#E5A93C] px-4 py-3 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.5)] transition-colors hover:bg-[#F0BA58] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                  >
                    <Lock className="h-4 w-4" strokeWidth={1.75} />
                    {busyAction === "hold"
                      ? "Reserving seats..."
                      : accessToken
                        ? `Hold ${selectedIds.length || ""} seat${selectedIds.length === 1 ? "" : "s"} (10 min)`
                        : "Sign in to hold seats"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleCompletePayment}
                      className="flex w-full items-center justify-center gap-2 rounded-[7px] bg-[#10B981] px-4 py-3 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(16,185,129,0.5)] transition-colors hover:bg-[#34D399] disabled:opacity-50"
                    >
                      <CreditCard className="h-4 w-4" strokeWidth={1.75} />
                      {busyAction === "pay"
                        ? "Confirming payment..."
                        : `Pay ${formatMoney(subtotalMinor, currency)}`}
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleReleaseHold}
                      className="flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-white/10 bg-[#1C2333] px-4 py-2 text-xs font-medium text-[#94A3B8] transition-colors hover:border-white/20 hover:text-[#F8FAFC] disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      {busyAction === "release" ? "Releasing..." : "Release hold"}
                    </button>
                  </>
                )}
              </div>

              {/* 7. Trust & Instant Pass Footer */}
              <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 font-telemetry text-[10px] text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-[#10B981]" strokeWidth={1.5} />
                  Atomic Redis Lua lock
                </span>
                <span>Instant HMAC QR + A5 PDF</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Fullscreen Interactive 3D Seat POV Modal */}
      {ev && (
        <SeatPovModal
          seat={povModalOpen ? activePovSeat : null}
          allSeats={allSeats}
          selectedIds={selectedIds}
          myHeldIds={activeBooking?.held_seat_ids ?? []}
          currency={currency}
          movieTitle={ev.title}
          backdropUrl={ev.backdrop_url}
          posterUrl={ev.poster_url}
          formatLabel={ev.format_label}
          venueName={ev.venue.name}
          venueType={ev.venue.venue_type ?? "CINEMA"}
          disabled={Boolean(activeBooking)}
          onClose={() => setPovModalOpen(false)}
          onFocusSeat={(s) => setFocusedSeatId(s.event_seat_id)}
          onToggleSeat={handleToggleSeat}
        />
      )}
    </motion.div>
  );
}