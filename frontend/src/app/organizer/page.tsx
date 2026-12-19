"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { FormEvent, useState } from "react";

import {
  apiFetch,
  ApiError,
  EventItem,
  formatMoney,
  OrganizerEventMetrics,
} from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

interface VerifyResult {
  kind: "valid" | "forged" | "replay" | "error";
  title: string;
  detail: string;
}

export default function OrganizerPage() {
  const queryClient = useQueryClient();
  const { accessToken, role, loginDemo } = useAuthStore();

  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [admitFeedback, setAdmitFeedback] = useState<string | null>(null);
  const [admitting, setAdmitting] = useState(false);

  const [qrInput, setQrInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  const isOrganizer = role === "ORGANIZER" || role === "ADMIN";

  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: () => apiFetch<EventItem[]>("/events"),
  });

  const activeEventId = selectedEventId || eventsQuery.data?.[0]?.id || "";

  const metricsQuery = useQuery({
    queryKey: ["organizer-metrics", activeEventId, accessToken],
    queryFn: () =>
      apiFetch<OrganizerEventMetrics>(
        `/organizer/events/${activeEventId}/metrics`,
        {},
        accessToken
      ),
    enabled: Boolean(activeEventId && accessToken && isOrganizer),
    refetchInterval: 5000,
  });

  async function handleAdmitBatch() {
    if (!activeEventId || !accessToken) return;
    setAdmitting(true);
    setAdmitFeedback(null);
    try {
      const res = await apiFetch<{
        admitted_count: number;
        remaining_in_queue: number;
      }>(
        `/organizer/events/${activeEventId}/queue/admit?batch_size=25`,
        { method: "POST" },
        accessToken
      );
      setAdmitFeedback(
        `Admitted ${res.admitted_count} user${res.admitted_count === 1 ? "" : "s"} · ${res.remaining_in_queue} remaining in queue`
      );
      queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] });
    } catch (err) {
      setAdmitFeedback(err instanceof ApiError ? err.detail : "Batch admit failed");
    } finally {
      setAdmitting(false);
    }
  }

  function handleTamperSignature() {
    if (!qrInput.trim()) return;
    try {
      const parsed = JSON.parse(qrInput) as Record<string, unknown>;
      if (typeof parsed.signature === "string" && parsed.signature.length > 4) {
        const flipped = parsed.signature.startsWith("0") ? "f" : "0";
        parsed.signature = flipped + parsed.signature.slice(1);
        setQrInput(JSON.stringify(parsed));
        setVerifyResult(null);
      }
    } catch {
      setVerifyResult({
        kind: "error",
        title: "Invalid JSON",
        detail: "Paste a valid JSON QR payload copied from a Digital Ticket Pass first.",
      });
    }
  }

  async function handleVerifyTicket(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setVerifyResult(null);

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(qrInput.trim()) as Record<string, unknown>;
    } catch {
      setVerifyResult({
        kind: "error",
        title: "Malformed QR payload",
        detail: "Expected JSON with ticket_id, event_id, event_seat_id, ticket_code, and signature.",
      });
      return;
    }

    setVerifying(true);
    try {
      const res = await apiFetch<{
        valid: boolean;
        ticket_code: string;
        checked_in_at: string;
        message: string;
      }>(
        "/tickets/verify",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        accessToken
      );

      setVerifyResult({
        kind: "valid",
        title: `200 OK — Entry granted (${res.ticket_code})`,
        detail: `${res.message} · Checked in at ${new Date(res.checked_in_at).toLocaleTimeString()}`,
      });
      queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setVerifyResult({
          kind: "forged",
          title: "401 Unauthorized — Forged signature blocked",
          detail: err.detail,
        });
      } else if (err instanceof ApiError && err.status === 409) {
        setVerifyResult({
          kind: "replay",
          title: "409 Conflict — Replay scan blocked",
          detail: err.detail,
        });
      } else {
        setVerifyResult({
          kind: "error",
          title: "Verification failed",
          detail: err instanceof ApiError ? err.detail : "Unexpected error",
        });
      }
    } finally {
      setVerifying(false);
    }
  }

  // RBAC Guard View for non-organizer sessions
  if (!accessToken || !isOrganizer) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16">
        <div
          className="rounded-[8px] border p-8"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-medium text-[#E5A93C]">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
            Organizer RBAC required
          </div>
          <h1 className="font-display mt-2 text-2xl font-semibold text-[#F1F5F9]">
            Organizer command center
          </h1>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Live revenue metrics, queue admission controls, and the cryptographic gate QR
            scanner are restricted to Organizer and Admin roles (customers receive 403
            Forbidden from FastAPI).
          </p>
          <button
            type="button"
            onClick={() => loginDemo("organizer")}
            className="mt-6 rounded-[4px] bg-[#E5A93C] px-4 py-2.5 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-[#EEB854]"
          >
            Switch to organizer demo account
          </button>
        </div>
      </div>
    );
  }

  const metrics = metricsQuery.data;
  const occupancyPct = metrics
    ? Math.round((metrics.booked_seats / Math.max(metrics.total_seats, 1)) * 100)
    : 0;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      {/* Header Band */}
      <div
        className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div>
          <span className="font-telemetry text-xs text-[#E5A93C]">
            Organizer telemetry · 5s live refresh
          </span>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[#F1F5F9]">
            {metrics?.title ?? "Event command center"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {eventsQuery.data && eventsQuery.data.length > 1 && (
            <select
              value={activeEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="rounded-[4px] border border-white/10 bg-[#131823] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#E5A93C] focus:outline-none"
            >
              {eventsQuery.data.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={admitting || !activeEventId}
            onClick={handleAdmitBatch}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E5A93C]/40 bg-[#E5A93C]/10 px-3.5 py-2 text-xs font-medium text-[#E5A93C] transition-crisp hover:bg-[#E5A93C]/20 disabled:opacity-50"
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
            {admitting ? "Admitting..." : "Trigger batch admit (25)"}
          </button>

          <button
            type="button"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] })}
            className="rounded-[4px] border border-white/10 bg-[#131823] p-2 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
            title="Refresh metrics"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {admitFeedback && (
        <div className="mt-4 rounded-[4px] border border-[#10B981]/30 bg-[#10B981]/10 px-4 py-2.5 font-telemetry text-xs text-[#10B981]">
          {admitFeedback}
        </div>
      )}

      {/* 4-Card KPI Telemetry Strip */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metricsQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-pulse h-24 rounded-[8px] border"
              style={{ borderColor: "var(--border-hairline)" }}
            />
          ))
        ) : metrics ? (
          <>
            <div
              className="rounded-[8px] border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="text-xs text-[#64748B]">Gross revenue</div>
              <div className="font-telemetry mt-2 text-2xl font-semibold text-[#F1F5F9]">
                {formatMoney(metrics.gross_revenue_minor, metrics.currency)}
              </div>
              <div className="font-telemetry mt-1 text-[11px] text-[#64748B]">
                Exact integer paise ({metrics.currency})
              </div>
            </div>

            <div
              className="rounded-[8px] border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="text-xs text-[#64748B]">Seats booked</div>
              <div className="font-telemetry mt-2 text-2xl font-semibold text-[#F1F5F9]">
                {metrics.booked_seats}{" "}
                <span className="text-sm font-normal text-[#64748B]">
                  / {metrics.total_seats}
                </span>
              </div>
              <div className="font-telemetry mt-1 text-[11px] text-[#10B981]">
                {occupancyPct}% venue occupancy
              </div>
            </div>

            <div
              className="rounded-[8px] border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="text-xs text-[#64748B]">Live Redis holds & queue</div>
              <div className="font-telemetry mt-2 text-2xl font-semibold text-[#F59E0B]">
                {metrics.held_seats}{" "}
                <span className="text-sm font-normal text-[#94A3B8]">held</span>
              </div>
              <div className="font-telemetry mt-1 text-[11px] text-[#64748B]">
                {metrics.active_queue_depth} waiting in ZSET queue
              </div>
            </div>

            <div
              className="rounded-[8px] border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="text-xs text-[#64748B]">Gate check-ins</div>
              <div className="font-telemetry mt-2 text-2xl font-semibold text-[#06B6D4]">
                {metrics.checked_in_tickets}
              </div>
              <div className="font-telemetry mt-1 text-[11px] text-[#64748B]">
                Verified via HMAC + FOR UPDATE
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Main Split: Tier Occupancy + Cryptographic Gate Scanner */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Tier Breakdown */}
        <section
          className="rounded-[8px] border p-6 lg:col-span-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Inventory by seating tier
          </h2>
          <p className="mt-1 text-xs text-[#94A3B8]">
            PostgreSQL booked seats merged with live Redis hold keys.
          </p>

          <div className="mt-6 space-y-5">
            {(metrics?.tiers ?? []).map((tier) => {
              const bookedPct = (tier.booked / Math.max(tier.total, 1)) * 100;
              const heldPct = (tier.held / Math.max(tier.total, 1)) * 100;

              return (
                <div key={tier.tier} className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#F1F5F9]">{tier.tier}</span>
                    <span className="font-telemetry text-[#94A3B8]">
                      {formatMoney(tier.revenue_minor, metrics?.currency ?? "INR")}
                    </span>
                  </div>

                  <div className="flex h-2 w-full overflow-hidden rounded-[2px] bg-[#0B0E14]">
                    <div
                      className="h-full bg-[#10B981]"
                      style={{ width: `${bookedPct}%` }}
                    />
                    <div
                      className="h-full bg-[#F59E0B]"
                      style={{ width: `${heldPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between font-telemetry text-[11px] text-[#64748B]">
                    <span>{tier.booked} booked</span>
                    <span>{tier.held} held</span>
                    <span>{tier.available} available</span>
                    <span>{tier.total} total</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Cryptographic Gate QR Scanner */}
        <section
          className="rounded-[8px] border p-6 lg:col-span-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display flex items-center gap-2 text-base font-semibold text-[#F1F5F9]">
                <QrCode className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                Gate QR verifier
              </h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Paste a ticket QR JSON payload to test stateless HMAC verification and
                single-use replay locking.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerifyTicket} className="mt-5 space-y-3">
            <textarea
              rows={4}
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder='{"ticket_id":"...","event_id":"...","event_seat_id":"...","ticket_code":"LGN-...","signature":"..."}'
              className="font-telemetry w-full rounded-[4px] border border-white/10 bg-[#0B0E14] p-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E5A93C] focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={verifying || !qrInput.trim()}
                className="rounded-[4px] bg-[#10B981] px-4 py-2 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-[#34D399] disabled:opacity-40"
              >
                {verifying ? "Verifying HMAC..." : "Verify & check in"}
              </button>

              <button
                type="button"
                disabled={!qrInput.trim()}
                onClick={handleTamperSignature}
                className="rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-medium text-[#FCA5A5] transition-crisp hover:bg-[#EF4444]/20 disabled:opacity-40"
              >
                Tamper 1 char (test 401)
              </button>
            </div>
          </form>

          {verifyResult && (
            <div
              className={`mt-5 flex items-start gap-3 rounded-[4px] border p-4 text-xs ${
                verifyResult.kind === "valid"
                  ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#A7F3D0]"
                  : verifyResult.kind === "forged"
                    ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]"
                    : verifyResult.kind === "replay"
                      ? "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FDE68A]"
                      : "border-white/15 bg-[#1C2333] text-[#F1F5F9]"
              }`}
            >
              {verifyResult.kind === "valid" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" strokeWidth={1.5} />
              ) : verifyResult.kind === "forged" ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" strokeWidth={1.5} />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" strokeWidth={1.5} />
              )}
              <div>
                <div className="font-telemetry font-semibold">{verifyResult.title}</div>
                <div className="mt-1 opacity-90">{verifyResult.detail}</div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}