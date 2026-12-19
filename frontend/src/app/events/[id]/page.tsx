"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  CreditCard,
  Lock,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { SeatMapSvg } from "@/components/SeatMapSvg";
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
  LiveSeatItem,
} from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useBookingHistoryStore } from "@/store/bookingHistoryStore";

const MAX_SEATS = 6;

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

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [flashedIds, setFlashedIds] = useState<string[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [sseConnected, setSseConnected] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"hold" | "pay" | "release" | null>(null);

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

        // Trigger a 1-second ring pulse on every seat modified over SSE
        setFlashedIds(update.seat_ids);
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

        // Deselect any unheld seat just claimed by another buyer
        if (update.status !== "AVAILABLE") {
          setSelectedIds((prev) => {
            const remaining = prev.filter((id) => !updatedSet.has(id));
            if (remaining.length < prev.length) {
              setActionError(
                "One of your selected seats was just held by another buyer and removed from your cart."
              );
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
  }, [eventId, queryClient]);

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
        queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeBooking, eventId, queryClient]);

  const seatsById = useMemo(() => {
    const map = new Map<string, LiveSeatItem>();
    for (const s of seatMapQuery.data?.seats ?? []) {
      map.set(s.event_seat_id, s);
    }
    return map;
  }, [seatMapQuery.data?.seats]);

  const displayedSeatIds = activeBooking ? activeBooking.held_seat_ids : selectedIds;
  const displayedSeats = displayedSeatIds
    .map((id) => seatsById.get(id))
    .filter((s): s is LiveSeatItem => Boolean(s));

  const subtotalMinor = activeBooking
    ? activeBooking.total_amount_minor
    : displayedSeats.reduce((sum, s) => sum + s.price_minor, 0);

  const currency = seatMapQuery.data?.currency ?? eventQuery.data?.currency ?? "INR";

  function handleToggleSeat(seat: LiveSeatItem) {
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
      queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setActionError(`409 Conflict — ${err.detail}`);
        queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
      } else {
        setActionError(err instanceof ApiError ? err.detail : "Could not hold seats");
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
      queryClient.invalidateQueries({ queryKey: ["seat-map", eventId] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Could not release hold");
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

      if (eventQuery.data) {
        addBookingToHistory({
          bookingId: activeBooking.id,
          eventId: eventQuery.data.id,
          eventTitle: eventQuery.data.title,
          venueName: eventQuery.data.venue.name,
          city: eventQuery.data.venue.city,
          startsAt: eventQuery.data.starts_at,
          seatCount: activeBooking.held_seat_ids.length,
          totalMinor: activeBooking.total_amount_minor,
          currency: activeBooking.currency,
          createdAt: new Date().toISOString(),
        });
      }

      router.push(`/bookings/${activeBooking.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Payment confirmation failed");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 pb-6 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] transition-crisp hover:text-[#F1F5F9]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Box office
          </Link>
          <h1 className="font-display mt-2 text-2xl font-semibold text-[#F1F5F9]">
            {eventQuery.data?.title ?? "Loading venue..."}
          </h1>
          {eventQuery.data && (
            <p className="mt-1 text-xs text-[#94A3B8]">
              {eventQuery.data.venue.name}, {eventQuery.data.venue.city} ·{" "}
              <span className="font-telemetry">
                {formatEventDate(eventQuery.data.starts_at)}
              </span>
            </p>
          )}
        </div>

        {/* Live Inventory Counters */}
        {seatMapQuery.data && (
          <div
            className="flex items-center gap-4 rounded-[4px] border px-4 py-2 font-telemetry text-xs"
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
      </div>

      {/* 70 / 30 Asymmetric Arena + Checkout Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {seatMapQuery.isLoading ? (
            <div
              className="skeleton-pulse h-[500px] w-full rounded-[8px] border"
              style={{ borderColor: "var(--border-hairline)" }}
            />
          ) : (
            <SeatMapSvg
              seats={seatMapQuery.data?.seats ?? []}
              selectedIds={selectedIds}
              myHeldIds={activeBooking?.held_seat_ids ?? []}
              flashedIds={flashedIds}
              currency={currency}
              sseConnected={sseConnected}
              disabled={Boolean(activeBooking)}
              onToggleSeat={handleToggleSeat}
            />
          )}
        </div>

        {/* Sticky Checkout Tray */}
        <aside className="lg:col-span-4">
          <div
            className="sticky top-20 rounded-[8px] border p-5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                {activeBooking ? "Reserved seats" : "Selected seats"}
              </h2>
              <span className="font-telemetry text-xs text-[#94A3B8]">
                {displayedSeats.length} / {MAX_SEATS}
              </span>
            </div>

            {/* Server-Synced Hold Countdown */}
            {activeBooking && (
              <div
                className={`mt-4 flex items-center justify-between rounded-[4px] border px-3 py-2.5 ${
                  secondsLeft < 120
                    ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]"
                    : "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Hold expires in
                </span>
                <span className="font-telemetry text-base font-semibold">
                  {formatCountdown(secondsLeft)}
                </span>
              </div>
            )}

            {/* Selected / Held Seat List */}
            <div className="mt-4 space-y-2">
              {displayedSeats.length === 0 ? (
                <div
                  className="rounded-[4px] border border-dashed px-4 py-6 text-center text-xs text-[#64748B]"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  Select available seats on the arena chart to begin checkout.
                </div>
              ) : (
                displayedSeats.map((seat) => (
                  <div
                    key={seat.event_seat_id}
                    className="flex items-center justify-between rounded-[4px] border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <div>
                      <div className="font-medium text-[#F1F5F9]">
                        {seat.section} · Row {seat.row_label}, Seat {seat.seat_number}
                      </div>
                      <div className="font-telemetry text-[11px] text-[#64748B]">
                        {seat.tier}
                      </div>
                    </div>
                    <div className="font-telemetry font-medium text-[#F1F5F9]">
                      {formatMoney(seat.price_minor, currency)}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Subtotal */}
            <div
              className="mt-5 flex items-center justify-between border-t pt-4"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <span className="text-xs text-[#94A3B8]">Order total</span>
              <span className="font-telemetry text-lg font-semibold text-[#F1F5F9]">
                {formatMoney(subtotalMinor, currency)}
              </span>
            </div>

            {actionError && (
              <div className="mt-4 flex items-start gap-2 rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span>{actionError}</span>
              </div>
            )}

            {/* Primary Actions */}
            <div className="mt-5 space-y-2.5">
              {!activeBooking ? (
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyAction !== null}
                  onClick={handleAcquireHold}
                  className="flex w-full items-center justify-center gap-2 rounded-[4px] bg-[#E5A93C] px-4 py-2.5 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Lock className="h-4 w-4" strokeWidth={1.5} />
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
                    className="flex w-full items-center justify-center gap-2 rounded-[4px] bg-[#10B981] px-4 py-2.5 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-[#34D399] disabled:opacity-50"
                  >
                    <CreditCard className="h-4 w-4" strokeWidth={1.5} />
                    {busyAction === "pay"
                      ? "Confirming payment..."
                      : `Pay ${formatMoney(subtotalMinor, currency)}`}
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleReleaseHold}
                    className="flex w-full items-center justify-center gap-1.5 rounded-[4px] border border-white/10 bg-[#1C2333] px-4 py-2 text-xs font-medium text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {busyAction === "release" ? "Releasing..." : "Release hold"}
                  </button>
                </>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}