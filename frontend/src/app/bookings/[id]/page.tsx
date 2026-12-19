"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";

import { API_BASE_URL, apiFetch, formatMoney, TicketItem } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

function buildQrPayload(ticket: TicketItem): string {
  return JSON.stringify({
    ticket_id: ticket.id,
    event_id: ticket.event_id,
    event_seat_id: ticket.event_seat_id,
    ticket_code: ticket.ticket_code,
    signature: ticket.hmac_signature,
  });
}

export default function BookingTicketsPage() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const { accessToken, openAuthModal } = useAuthStore();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ["booking-tickets", bookingId, accessToken],
    queryFn: () =>
      apiFetch<TicketItem[]>(`/bookings/${bookingId}/tickets`, {}, accessToken),
    enabled: Boolean(bookingId && accessToken),
    // Poll every 1.5s while RabbitMQ + Celery finishes generating the signed ticket & PDF
    refetchInterval: (query) => {
      const data = query.state.data;
      return !data || data.length === 0 ? 1500 : false;
    },
  });

  async function handleDownloadPdf(ticket: TicketItem) {
    if (!accessToken) return;
    setDownloadError(null);
    setDownloadingId(ticket.id);
    try {
      const res = await fetch(`${API_BASE_URL}/tickets/${ticket.id}/pdf`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        throw new Error("PDF is still generating — retry in a moment.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${ticket.ticket_code}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Could not download PDF pass"
      );
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleCopyQr(ticket: TicketItem) {
    const payload = buildQrPayload(ticket);
    await navigator.clipboard.writeText(payload);
    setCopiedId(ticket.id);
    setTimeout(() => setCopiedId((curr) => (curr === ticket.id ? null : curr)), 2000);
  }

  const tickets = ticketsQuery.data ?? [];
  const totalMinor = tickets.reduce((sum, t) => sum + t.price_minor, 0);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] transition-crisp hover:text-[#F1F5F9]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to events
        </Link>

        <Link
          href="/organizer"
          className="inline-flex items-center gap-1.5 text-xs text-[#E5A93C] transition-crisp hover:text-[#EEB854]"
        >
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
          Test in gate scanner
        </Link>
      </div>

      {/* Confirmation Header */}
      <div
        className="mt-6 flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#10B981]">
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
            Booking confirmed in PostgreSQL
          </div>
          <h1 className="font-display mt-1.5 text-2xl font-semibold text-[#F1F5F9]">
            Digital ticket passes
          </h1>
          <p className="font-telemetry mt-1 text-xs text-[#64748B]">
            Booking ID: {bookingId}
          </p>
        </div>

        {tickets.length > 0 && (
          <div className="text-left sm:text-right">
            <div className="text-xs text-[#64748B]">Total paid</div>
            <div className="font-telemetry text-lg font-semibold text-[#F1F5F9]">
              {formatMoney(totalMinor, "INR")}
            </div>
          </div>
        )}
      </div>

      {!accessToken ? (
        <div
          className="mt-8 rounded-[8px] border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-sm text-[#94A3B8]">
            <Lock className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
            Sign in with the account that placed this booking to access your signed passes.
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-[4px] bg-[#F1F5F9] px-4 py-2 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-white"
          >
            Sign in
          </button>
        </div>
      ) : ticketsQuery.isError ? (
        <div className="mt-8 rounded-[8px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-5 text-sm text-[#FCA5A5]">
          Could not retrieve tickets for this booking. Make sure you are signed in as the
          booking owner.
        </div>
      ) : tickets.length === 0 ? (
        <div
          className="mt-8 rounded-[8px] border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-telemetry text-xs text-[#E5A93C]">
              Generating HMAC-SHA256 QR & ReportLab PDF via Celery worker...
            </span>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div className="space-y-3 sm:col-span-2">
              <div className="skeleton-pulse h-5 w-44 rounded-[4px]" />
              <div className="skeleton-pulse h-4 w-64 rounded-[4px]" />
              <div className="skeleton-pulse h-4 w-52 rounded-[4px]" />
            </div>
            <div className="skeleton-pulse h-36 w-36 rounded-[4px]" />
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {downloadError && (
            <div className="rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
              {downloadError}
            </div>
          )}

          {tickets.map((ticket) => {
            const qrString = buildQrPayload(ticket);
            const isCopied = copiedId === ticket.id;
            const isDownloading = downloadingId === ticket.id;

            return (
              <article
                key={ticket.id}
                className="grid grid-cols-1 overflow-hidden rounded-[8px] border md:grid-cols-12"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                {/* Left Ticket Details */}
                <div className="flex flex-col justify-between p-6 md:col-span-8">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-telemetry text-xs font-medium text-[#E5A93C]">
                        <Ticket className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {ticket.ticket_code}
                      </span>

                      <span
                        className={`rounded-[4px] border px-2 py-0.5 font-telemetry text-[11px] ${
                          ticket.checked_in_at
                            ? "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]"
                            : "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                        }`}
                      >
                        {ticket.checked_in_at ? "Scanned at gate" : "HMAC-SHA256 verified"}
                      </span>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-4">
                      <div>
                        <div className="text-xs text-[#64748B]">Section</div>
                        <div className="mt-0.5 text-sm font-medium text-[#F1F5F9]">
                          {ticket.section}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">Row / Seat</div>
                        <div className="font-telemetry mt-0.5 text-sm font-medium text-[#F1F5F9]">
                          Row {ticket.row_label} · #{ticket.seat_number}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">Face value</div>
                        <div className="font-telemetry mt-0.5 text-sm font-medium text-[#F1F5F9]">
                          {formatMoney(ticket.price_minor, "INR")}
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-5 rounded-[4px] border px-3 py-2 font-telemetry text-[11px] text-[#64748B]"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <span className="text-[#94A3B8]">HMAC: </span>
                      <span className="break-all">{ticket.hmac_signature}</span>
                    </div>
                  </div>

                  {/* Pass Actions */}
                  <div className="mt-6 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => handleDownloadPdf(ticket)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#F1F5F9] px-3.5 py-2 text-xs font-medium text-[#0B0E14] transition-crisp hover:bg-white disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      {isDownloading ? "Downloading..." : "Download PDF pass"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyQr(ticket)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/15 bg-[#1C2333] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-crisp hover:border-white/25 hover:bg-white/10"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.5} />
                          Copied QR JSON
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Copy QR payload for scanner
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Right QR Stub */}
                <div
                  className="flex flex-col items-center justify-center border-t p-6 md:col-span-4 md:border-l md:border-t-0"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <div className="rounded-[4px] bg-white p-3">
                    <QRCodeSVG value={qrString} size={148} level="M" />
                  </div>
                  <span className="font-telemetry mt-3 text-[11px] text-[#64748B]">
                    Single-use gate scan
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}