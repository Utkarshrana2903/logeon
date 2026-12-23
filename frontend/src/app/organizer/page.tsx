"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Film,
  Flame,
  IndianRupee,
  Layers,
  Lock,
  QrCode,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Users,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { QrWebcamScanner } from "@/components/QrWebcamScanner";
import {
  apiFetch,
  ApiError,
  formatMoney,
  formatShortDay,
  formatShowtime,
  OrganizerEventMetrics,
} from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useToastStore } from "@/store/toastStore";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface HallOverviewItem {
  venue_id: string;
  venue_name: string;
  city: string;
  venue_type: string;
  capacity: number;
  currency: string;
  event_count: number;
  total_seats: number;
  booked_seats: number;
  held_seats: number;
  checked_in_tickets: number;
  revenue_minor: number;
  occupancy_pct: number;
}

interface ScreeningOverviewItem {
  id: string;
  title: string;
  category: string;
  currency: string;
  starts_at: string;
  format_label: string | null;
  queue_enabled: boolean;
  poster_url: string | null;
  backdrop_url: string | null;
  venue_id: string;
  venue_name: string;
  city: string;
  venue_type: string;
  total_seats: number;
  booked_seats: number;
  held_seats: number;
  available_seats: number;
  checked_in_tickets: number;
  revenue_minor: number;
}

interface MultiplexOverviewResponse {
  currency: string;
  total_revenue_minor: number;
  total_booked: number;
  total_held: number;
  total_seats: number;
  total_checked_in: number;
  total_events: number;
  halls: HallOverviewItem[];
  screenings: ScreeningOverviewItem[];
}

interface VerifyResult {
  kind: "valid" | "forged" | "replay" | "error";
  title: string;
  detail: string;
  code?: string;
  timestamp: string;
}

function shortHall(name: string): string {
  return name.split("—")[0]?.trim() || name;
}

function hallSubtitle(name: string): string {
  const parts = name.split("—");
  return parts[1]?.trim() || "Main Auditorium";
}

function cleanHallTitle(name: string): string {
  return name.replace(/\s*—\s*/g, " · ");
}

function tinyHallTag(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("imax")) return "IMAX";
  if (n.includes("atmos") || n.includes("inox")) return "Atmos";
  if (n.includes("4dx")) return "4DX";
  if (n.includes("insignia")) return "Insignia";
  if (n.includes("arena")) return "Arena";
  return name.split(" ")[0] || name;
}

function localDayKey(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDayParts(iso: string): {
  weekday: string;
  shortDate: string;
  isToday: boolean;
} {
  const d = new Date(iso);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  return {
    weekday: new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(d),
    shortDate: new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
    }).format(d),
    isToday,
  };
}

function ScreeningPill({
  screening,
  isCurrent,
  showHallTag,
  showDateTag,
  onSelect,
}: {
  screening: ScreeningOverviewItem;
  isCurrent: boolean;
  showHallTag: boolean;
  showDateTag: boolean;
  onSelect: () => void;
}) {
  const hasSales = screening.booked_seats > 0;
  const hasHolds = screening.held_seats > 0;
  const hasActivity = hasSales || hasHolds;

  return (
    <button
      type="button"
      onClick={onSelect}
      title={`${screening.title} · ${screening.venue_name} · ${screening.booked_seats}/${screening.total_seats} booked · ${formatMoney(screening.revenue_minor, screening.currency)}`}
      className={`group/pill relative inline-flex items-center gap-2.5 rounded-[8px] border px-3 py-2 text-left transition-all duration-150 ${
        isCurrent
          ? "border-[#E5A93C] bg-[#182235] shadow-[0_0_20px_-8px_rgba(229,169,60,0.6)]"
          : hasSales
            ? "border-[#10B981]/35 bg-[#0F1B1D] hover:border-[#10B981]/65"
            : hasHolds
              ? "border-[#F59E0B]/35 bg-[#1B1710] hover:border-[#F59E0B]/65"
              : "border-white/[0.07] bg-[#0B0E14]/65 hover:border-white/25 hover:bg-[#131927]"
      }`}
    >
      {hasActivity && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            hasSales
              ? "bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.9)]"
              : "animate-pulse bg-[#F59E0B]"
          }`}
        />
      )}

      <div className="flex items-baseline gap-1.5">
        {showDateTag && (
          <span className="font-telemetry text-[10px] text-[#64748B]">
            {formatDayParts(screening.starts_at).shortDate}
          </span>
        )}
        <span
          className={`font-telemetry text-xs font-semibold ${
            isCurrent
              ? "text-[#FDE68A]"
              : hasActivity
                ? "text-[#F8FAFC]"
                : "text-[#CBD5E1] group-hover/pill:text-[#F8FAFC]"
          }`}
        >
          {formatShowtime(screening.starts_at)}
        </span>
        {showHallTag && (
          <span className="font-telemetry text-[9px] uppercase tracking-wider text-[#64748B]">
            {tinyHallTag(screening.venue_name)}
          </span>
        )}
      </div>

      {hasSales ? (
        <span className="flex items-center gap-1.5 border-l border-white/10 pl-2 font-telemetry text-[10px]">
          <span className="text-[#10B981]">
            {screening.booked_seats}/{screening.total_seats}
          </span>
          <span className="font-semibold text-[#F8FAFC]">
            {formatMoney(screening.revenue_minor, screening.currency)}
          </span>
        </span>
      ) : hasHolds ? (
        <span className="border-l border-white/10 pl-2 font-telemetry text-[10px] text-[#F59E0B]">
          {screening.held_seats} held
        </span>
      ) : isCurrent ? (
        <span className="border-l border-white/10 pl-2 font-telemetry text-[10px] text-[#94A3B8]">
          0/{screening.total_seats}
        </span>
      ) : null}
    </button>
  );
}

export default function OrganizerPage() {
  const queryClient = useQueryClient();
  const { accessToken, role, openAuthModal } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);

  const [selectedHallId, setSelectedHallId] = useState<string>("ALL");
  const [selectedTitle, setSelectedTitle] = useState<string>("ALL");
  const [selectedDay, setSelectedDay] = useState<string>("ALL");
  const [onlyActiveSales, setOnlyActiveSales] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string>("");

  const [admitting, setAdmitting] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  const [qrInput, setQrInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [scanHistory, setScanHistory] = useState<VerifyResult[]>([]);

  const isOrganizer = role === "ORGANIZER" || role === "ADMIN";

  const overviewQuery = useQuery({
    queryKey: ["organizer-overview", accessToken],
    queryFn: () =>
      apiFetch<MultiplexOverviewResponse>("/organizer/overview", {}, accessToken),
    enabled: Boolean(accessToken && isOrganizer),
    refetchInterval: 5000,
  });

  const overview = overviewQuery.data;
  const allHalls = overview?.halls ?? [];
  const allScreenings = overview?.screenings ?? [];

  // Filter 1: Scope by Cinema Hall + optional "With sales / holds" toggle
  const hallScopedScreenings = useMemo(() => {
    return allScreenings.filter((s) => {
      if (selectedHallId !== "ALL" && s.venue_id !== selectedHallId) return false;
      if (onlyActiveSales && s.booked_seats === 0 && s.held_seats === 0) {
        return false;
      }
      return true;
    });
  }, [allScreenings, selectedHallId, onlyActiveSales]);

  // Unique Movie/Event titles within the current hall scope
  const titleBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        title: string;
        posterUrl: string | null;
        count: number;
        booked: number;
        held: number;
        revenueMinor: number;
      }
    >();
    for (const s of hallScopedScreenings) {
      const existing = map.get(s.title);
      if (!existing) {
        map.set(s.title, {
          title: s.title,
          posterUrl: s.poster_url,
          count: 1,
          booked: s.booked_seats,
          held: s.held_seats,
          revenueMinor: s.revenue_minor,
        });
      } else {
        existing.count++;
        existing.booked += s.booked_seats;
        existing.held += s.held_seats;
        existing.revenueMinor += s.revenue_minor;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.revenueMinor - a.revenueMinor || a.title.localeCompare(b.title)
    );
  }, [hallScopedScreenings]);

  // Filter 2: Scope by Movie / Event Title
  const titleScopedScreenings = useMemo(() => {
    if (selectedTitle === "ALL") return hallScopedScreenings;
    return hallScopedScreenings.filter((s) => s.title === selectedTitle);
  }, [hallScopedScreenings, selectedTitle]);

  // Unique Days (used when browsing All Titles together)
  const dayBuckets = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; count: number; booked: number; held: number }
    >();
    for (const s of titleScopedScreenings) {
      const key = localDayKey(s.starts_at);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          label: formatShortDay(s.starts_at),
          count: 1,
          booked: s.booked_seats,
          held: s.held_seats,
        });
      } else {
        existing.count++;
        existing.booked += s.booked_seats;
        existing.held += s.held_seats;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [titleScopedScreenings]);

  // Filter 3: Final visible list (chronological inside matrices)
  const visibleScreenings = useMemo(() => {
    const list =
      selectedTitle !== "ALL" || selectedDay === "ALL"
        ? titleScopedScreenings
        : titleScopedScreenings.filter(
            (s) => localDayKey(s.starts_at) === selectedDay
          );

    return [...list].sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    );
  }, [titleScopedScreenings, selectedDay, selectedTitle]);

  // Matrix A: Single Movie -> Grouped by Day rows (no repeated title/hall)
  const singleTitleDayRows = useMemo(() => {
    if (selectedTitle === "ALL") return [];
    const map = new Map<
      string,
      {
        key: string;
        weekday: string;
        shortDate: string;
        isToday: boolean;
        revenueMinor: number;
        booked: number;
        held: number;
        slots: ScreeningOverviewItem[];
      }
    >();

    for (const sc of visibleScreenings) {
      const key = localDayKey(sc.starts_at);
      const parts = formatDayParts(sc.starts_at);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          ...parts,
          revenueMinor: sc.revenue_minor,
          booked: sc.booked_seats,
          held: sc.held_seats,
          slots: [sc],
        });
      } else {
        existing.revenueMinor += sc.revenue_minor;
        existing.booked += sc.booked_seats;
        existing.held += sc.held_seats;
        existing.slots.push(sc);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [selectedTitle, visibleScreenings]);

  // Matrix B: All Titles -> Grouped by Movie rows
  const allTitleRows = useMemo(() => {
    if (selectedTitle !== "ALL") return [];
    const map = new Map<
      string,
      {
        title: string;
        posterUrl: string | null;
        currency: string;
        revenueMinor: number;
        booked: number;
        held: number;
        slots: ScreeningOverviewItem[];
      }
    >();

    for (const sc of visibleScreenings) {
      const existing = map.get(sc.title);
      if (!existing) {
        map.set(sc.title, {
          title: sc.title,
          posterUrl: sc.poster_url,
          currency: sc.currency,
          revenueMinor: sc.revenue_minor,
          booked: sc.booked_seats,
          held: sc.held_seats,
          slots: [sc],
        });
      } else {
        existing.revenueMinor += sc.revenue_minor;
        existing.booked += sc.booked_seats;
        existing.held += sc.held_seats;
        existing.slots.push(sc);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        b.revenueMinor - a.revenueMinor ||
        b.held - a.held ||
        a.title.localeCompare(b.title)
    );
  }, [selectedTitle, visibleScreenings]);

  const activeCountInView = useMemo(
    () =>
      visibleScreenings.filter((s) => s.booked_seats > 0 || s.held_seats > 0)
        .length,
    [visibleScreenings]
  );

  // Default to the screening with the highest sales/activity on first load
  useEffect(() => {
    if (allScreenings.length === 0) return;
    if (selectedEventId && allScreenings.some((s) => s.id === selectedEventId)) {
      return;
    }
    const busiest = [...allScreenings].sort(
      (a, b) =>
        b.revenue_minor - a.revenue_minor ||
        b.held_seats - a.held_seats ||
        new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    )[0];
    if (busiest) {
      setSelectedEventId(busiest.id);
    }
  }, [allScreenings, selectedEventId]);

  useEffect(() => {
    if (
      selectedTitle !== "ALL" &&
      !titleBuckets.some((t) => t.title === selectedTitle)
    ) {
      setSelectedTitle("ALL");
    }
  }, [titleBuckets, selectedTitle]);

  useEffect(() => {
    if (selectedDay !== "ALL" && !dayBuckets.some((d) => d.key === selectedDay)) {
      setSelectedDay("ALL");
    }
  }, [dayBuckets, selectedDay]);

  const activeScreening = useMemo(
    () =>
      allScreenings.find((s) => s.id === selectedEventId) ??
      visibleScreenings[0] ??
      allScreenings[0] ??
      null,
    [allScreenings, visibleScreenings, selectedEventId]
  );

  const activeEventId = activeScreening?.id ?? "";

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

  function handleSelectHall(venueId: string) {
    setSelectedHallId(venueId);
    setSelectedTitle("ALL");
    setSelectedDay("ALL");
    const inHall =
      venueId === "ALL"
        ? allScreenings
        : allScreenings.filter((s) => s.venue_id === venueId);
    const best = [...inHall].sort(
      (a, b) => b.revenue_minor - a.revenue_minor || b.held_seats - a.held_seats
    )[0];
    if (best) {
      setSelectedEventId(best.id);
    }
  }

  function handleSelectTitle(title: string) {
    setSelectedTitle(title);
    setSelectedDay("ALL");
  }

  async function handleAdmitBatch() {
    if (!activeEventId || !accessToken) return;
    setAdmitting(true);
    try {
      const res = await apiFetch<{
        admitted_count: number;
        remaining_in_queue: number;
      }>(
        `/organizer/events/${activeEventId}/queue/admit?batch_size=25`,
        { method: "POST" },
        accessToken
      );
      pushToast({
        variant: "success",
        title: `Admitted ${res.admitted_count} user${res.admitted_count === 1 ? "" : "s"}`,
        description: `${res.remaining_in_queue} remaining in Redis ZSET queue.`,
      });
      queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["organizer-overview"] });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "Batch admit failed",
        description: err instanceof ApiError ? err.detail : "Unexpected error",
      });
    } finally {
      setAdmitting(false);
    }
  }

  async function handleSyncCatalog() {
    if (!accessToken || syncingCatalog) return;
    setSyncingCatalog(true);
    try {
      const res = await apiFetch<{
        source: string;
        created_events: number;
        movies_processed: number;
      }>("/organizer/catalog/sync", { method: "POST" }, accessToken);
      pushToast({
        variant: "success",
        title: `Catalog synced (${res.source})`,
        description: `Processed ${res.movies_processed} films · ${res.created_events} new sessions created.`,
      });
      queryClient.invalidateQueries({ queryKey: ["organizer-overview"] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["events-catalog"] });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "Catalog sync failed",
        description: err instanceof ApiError ? err.detail : "Unexpected error",
      });
    } finally {
      setSyncingCatalog(false);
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
        pushToast({
          variant: "info",
          title: "Signature tampered",
          description: "Flipped 1 hex character — click Verify to test 401 rejection.",
        });
      }
    } catch {
      setVerifyResult({
        kind: "error",
        title: "Invalid JSON",
        detail: "Paste a valid JSON QR payload copied from a Digital Ticket Pass first.",
        timestamp: new Date().toLocaleTimeString(),
      });
    }
  }

  const verifyPayload = useCallback(
    async (rawText: string) => {
      if (!accessToken) return;
      setVerifyResult(null);
      const nowLabel = new Date().toLocaleTimeString();

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawText.trim()) as Record<string, unknown>;
      } catch {
        setVerifyResult({
          kind: "error",
          title: "Malformed QR payload",
          detail:
            "Expected JSON with ticket_id, event_id, event_seat_id, ticket_code, and signature.",
          timestamp: nowLabel,
        });
        return;
      }

      const rawCode =
        typeof payload.ticket_code === "string" ? payload.ticket_code : undefined;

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

        const result: VerifyResult = {
          kind: "valid",
          title: `200 OK — Entry granted (${res.ticket_code})`,
          detail: `${res.message} · Checked in at ${new Date(res.checked_in_at).toLocaleTimeString()}`,
          code: res.ticket_code,
          timestamp: nowLabel,
        };
        setVerifyResult(result);
        setScanHistory((prev) => [result, ...prev].slice(0, 6));
        pushToast({
          variant: "success",
          title: result.title,
          description: result.detail,
        });
        queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] });
        queryClient.invalidateQueries({ queryKey: ["organizer-overview"] });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          const result: VerifyResult = {
            kind: "forged",
            title: "401 Unauthorized — Forged signature blocked",
            detail: err.detail,
            code: rawCode,
            timestamp: nowLabel,
          };
          setVerifyResult(result);
          setScanHistory((prev) => [result, ...prev].slice(0, 6));
          pushToast({
            variant: "error",
            title: result.title,
            description: result.detail,
          });
        } else if (err instanceof ApiError && err.status === 409) {
          const result: VerifyResult = {
            kind: "replay",
            title: "409 Conflict — Replay scan blocked",
            detail: err.detail,
            code: rawCode,
            timestamp: nowLabel,
          };
          setVerifyResult(result);
          setScanHistory((prev) => [result, ...prev].slice(0, 6));
          pushToast({
            variant: "warning",
            title: result.title,
            description: result.detail,
          });
        } else {
          setVerifyResult({
            kind: "error",
            title: "Verification failed",
            detail: err instanceof ApiError ? err.detail : "Unexpected error",
            code: rawCode,
            timestamp: nowLabel,
          });
        }
      } finally {
        setVerifying(false);
      }
    },
    [accessToken, pushToast, queryClient]
  );

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void verifyPayload(qrInput);
  }

  const handleCameraDecoded = useCallback(
    (decodedText: string) => {
      setQrInput(decodedText);
      void verifyPayload(decodedText);
    },
    [verifyPayload]
  );

  // Staff RBAC Gate
  if (!accessToken || !isOrganizer) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: EASE_CINEMA }}
          className="relative overflow-hidden rounded-[14px] border border-white/[0.1] bg-[#101520] p-8 text-center shadow-[0_28px_70px_rgba(0,0,0,0.8)]"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5A93C]/65 to-transparent" />
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/12 text-[#E5A93C]">
            <Lock className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div className="mt-4 font-telemetry text-[10px] uppercase tracking-[0.22em] text-[#E5A93C]">
            Organizer RBAC Required
          </div>
          <h1 className="font-plate mt-1.5 text-3xl text-[#F8FAFC] sm:text-4xl">
            Staff Command Center
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-xs leading-relaxed text-[#94A3B8]">
            Live multiplex hall revenue, Redis ZSET queue admission, TMDB catalog sync,
            and the HMAC-SHA256 optical gate scanner are restricted to Organizer and
            Admin accounts.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#E5A93C] px-6 py-2.5 text-xs font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58]"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            Sign in with organizer credentials
          </button>
        </motion.div>
      </div>
    );
  }

  const metrics = metricsQuery.data;
  const occupancyPct = metrics
    ? Math.round((metrics.booked_seats / Math.max(metrics.total_seats, 1)) * 100)
    : 0;
  const checkInPct = metrics
    ? Math.round(
        (metrics.checked_in_tickets / Math.max(metrics.booked_seats, 1)) * 100
      )
    : 0;
  const totalMultiplexOccupancy = overview
    ? Math.round((overview.total_booked / Math.max(overview.total_seats, 1)) * 1000) / 10
    : 0;
  const selectedHallObj = allHalls.find((h) => h.venue_id === selectedHallId);

  return (
    <div className="min-h-screen w-full bg-[#0B0E14] pb-20">
      {/* FULL-BLEED THEATRICAL COMMAND HEADER */}
      <section className="relative w-full overflow-hidden border-b border-white/[0.07]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {activeScreening?.backdrop_url ? (
            <img
              src={activeScreening.backdrop_url}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-110 object-cover opacity-20 blur-3xl"
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(ellipse_at_80%_20%,rgba(229,169,60,0.18),transparent_65%)]" />
          )}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/90 to-[#0B0E14]/70" />

        <div className="relative z-10 mx-auto max-w-[1440px] px-6 py-7 lg:px-10">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/10 px-3 py-0.5 font-telemetry text-[10px] font-medium text-[#E5A93C]">
                  <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                  ORGANIZER COMMAND CENTER
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#0B0E14]/70 px-2.5 py-0.5 font-telemetry text-[10px] text-[#10B981]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                  Live multiplex telemetry · 5s poll
                </span>
              </div>

              <h1 className="font-plate mt-2.5 text-3xl leading-tight text-[#F8FAFC] sm:text-4xl lg:text-5xl">
                Multiplex Box Office & Gate Ops
              </h1>
            </div>

            {/* Right Global Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
              {overview && (
                <div className="hidden items-center gap-4 rounded-full border border-white/10 bg-[#0B0E14]/80 px-4 py-2 font-telemetry text-xs backdrop-blur-md xl:flex">
                  <span className="text-[#E5A93C]">
                    {formatMoney(overview.total_revenue_minor, overview.currency)} total
                  </span>
                  <span className="text-white/20">·</span>
                  <span className="text-[#10B981]">{overview.total_booked} booked</span>
                  <span className="text-white/20">·</span>
                  <span className="text-[#F59E0B]">{overview.total_held} held</span>
                </div>
              )}

              <button
                type="button"
                disabled={syncingCatalog}
                onClick={handleSyncCatalog}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#101520] px-4 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C] disabled:opacity-50"
              >
                <Film className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                {syncingCatalog ? "Syncing TMDB..." : "Sync live catalog"}
              </button>

              <button
                type="button"
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ["organizer-overview"] });
                  queryClient.invalidateQueries({ queryKey: ["organizer-metrics"] });
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#101520] text-[#94A3B8] transition-colors hover:border-white/30 hover:text-[#F8FAFC]"
                title="Refresh all telemetry"
                aria-label="Refresh all telemetry"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_CINEMA }}
        className="mx-auto max-w-[1440px] space-y-8 px-6 pt-8 lg:px-10"
      >
        {/* SECTION 1: CINEMA HALL PERFORMANCE BOARD */}
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-telemetry text-[10px] uppercase tracking-[0.2em] text-[#E5A93C]">
                <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Venue-by-Venue Sales Rollup</span>
              </div>
              <h2 className="font-plate mt-0.5 text-2xl text-[#F8FAFC] sm:text-3xl">
                Cinema Halls & Arena Performance
              </h2>
            </div>

            <span className="font-telemetry text-[11px] text-[#64748B]">
              Click any auditorium to filter screenings below
            </span>
          </div>

          {overviewQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-pulse h-36 rounded-[12px] border border-white/[0.07]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {overview && (
                <button
                  type="button"
                  onClick={() => handleSelectHall("ALL")}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-[12px] border p-4 text-left transition-all duration-200 ${
                    selectedHallId === "ALL"
                      ? "border-[#E5A93C] bg-gradient-to-br from-[#171E2E] to-[#101520] shadow-[0_14px_34px_-14px_rgba(229,169,60,0.5)]"
                      : "border-white/[0.08] bg-[#101520] hover:border-white/25 hover:bg-[#141B29]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#E5A93C]">
                        ALL VENUES
                      </span>
                      <Layers className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                    </div>
                    <div className="mt-1 font-display text-sm font-semibold text-[#F8FAFC]">
                      Multiplex Total
                    </div>
                    <div className="font-telemetry mt-2 text-2xl font-bold text-[#F8FAFC]">
                      {formatMoney(overview.total_revenue_minor, overview.currency)}
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0E14]">
                      <div
                        className="h-full rounded-full bg-[#E5A93C]"
                        style={{
                          width: `${Math.min(100, Math.max(totalMultiplexOccupancy, overview.total_booked > 0 ? 4 : 0))}%`,
                        }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between font-telemetry text-[10px] text-[#94A3B8]">
                      <span>{overview.total_booked} booked</span>
                      <span>{overview.total_events} shows</span>
                    </div>
                  </div>
                </button>
              )}

              {allHalls.map((hall) => {
                const isSelected = selectedHallId === hall.venue_id;
                const hasSales = hall.revenue_minor > 0;
                const fillPct = Math.min(
                  100,
                  Math.max(hall.occupancy_pct, hall.booked_seats > 0 ? 5 : 0)
                );

                return (
                  <button
                    key={hall.venue_id}
                    type="button"
                    onClick={() => handleSelectHall(hall.venue_id)}
                    className={`group relative flex flex-col justify-between overflow-hidden rounded-[12px] border p-4 text-left transition-all duration-200 ${
                      isSelected
                        ? "border-[#E5A93C] bg-gradient-to-br from-[#171E2E] to-[#101520] shadow-[0_14px_34px_-14px_rgba(229,169,60,0.5)]"
                        : "border-white/[0.08] bg-[#101520] hover:border-white/25 hover:bg-[#141B29]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-telemetry text-[10px] uppercase tracking-wider text-[#94A3B8]">
                          {hall.venue_type === "ARENA" ? "ARENA" : `${hall.capacity} SEATS`}
                        </span>
                        {hall.held_seats > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/15 px-1.5 py-0.5 font-telemetry text-[9px] text-[#F59E0B]">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F59E0B]" />
                            {hall.held_seats} held
                          </span>
                        ) : (
                          <span className="font-telemetry text-[10px] text-[#64748B]">
                            {hall.event_count} shows
                          </span>
                        )}
                      </div>

                      <div className="mt-1 truncate font-display text-sm font-semibold text-[#F8FAFC] group-hover:text-[#E5A93C]">
                        {shortHall(hall.venue_name)}
                      </div>
                      <div className="truncate text-[11px] text-[#64748B]">
                        {hallSubtitle(hall.venue_name)}
                      </div>

                      <div
                        className={`font-telemetry mt-2 text-xl font-bold ${
                          hasSales ? "text-[#F8FAFC]" : "text-[#64748B]"
                        }`}
                      >
                        {formatMoney(hall.revenue_minor, hall.currency)}
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0E14]">
                        <div
                          className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between font-telemetry text-[10px]">
                        <span
                          className={
                            hall.booked_seats > 0 ? "text-[#10B981]" : "text-[#64748B]"
                          }
                        >
                          {hall.booked_seats} booked
                        </span>
                        <span className="text-[#94A3B8]">
                          {hall.checked_in_tickets} scanned
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION 2: CLEAN SCHEDULE MATRIX LEDGER (ZERO REPEATED CARD CLUTTER) */}
        <section className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-5 sm:p-6">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div>
              <div className="font-telemetry text-[10px] uppercase tracking-[0.2em] text-[#E5A93C]">
                Screening Inspector
              </div>
              <h2 className="font-display mt-0.5 text-base font-semibold text-[#F8FAFC]">
                {selectedHallObj
                  ? cleanHallTitle(selectedHallObj.venue_name)
                  : "All Auditoriums & Arena"}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOnlyActiveSales((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-telemetry text-[11px] transition-colors ${
                  onlyActiveSales
                    ? "border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]"
                    : "border-white/10 bg-[#0B0E14] text-[#94A3B8] hover:border-white/25 hover:text-[#F8FAFC]"
                }`}
              >
                <Flame className="h-3 w-3" strokeWidth={1.75} />
                Active only
              </button>
              <span className="font-telemetry text-[11px] text-[#64748B]">
                {visibleScreenings.length} shows
                {activeCountInView > 0 && (
                  <span className="text-[#10B981]"> · {activeCountInView} active</span>
                )}
              </span>
            </div>
          </div>

          {/* Movie / Event Selector Row */}
          {titleBuckets.length > 0 && (
            <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => handleSelectTitle("ALL")}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 font-telemetry text-xs font-medium transition-colors ${
                  selectedTitle === "ALL"
                    ? "border-[#E5A93C] bg-[#E5A93C] text-[#0B0E14]"
                    : "border-white/10 bg-[#0B0E14] text-[#CBD5E1] hover:border-white/25"
                }`}
              >
                All titles ({titleBuckets.length})
              </button>

              {titleBuckets.map((tb) => {
                const active = selectedTitle === tb.title;
                return (
                  <button
                    key={tb.title}
                    type="button"
                    title={tb.title}
                    onClick={() => handleSelectTitle(tb.title)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 text-xs transition-all ${
                      active
                        ? "border-[#E5A93C] bg-[#E5A93C]/15 text-[#F8FAFC]"
                        : "border-white/10 bg-[#0B0E14] text-[#94A3B8] hover:border-white/25 hover:text-[#F8FAFC]"
                    }`}
                  >
                    <span className="poster-stage-wash inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10">
                      {tb.posterUrl ? (
                        <img
                          src={tb.posterUrl}
                          alt={tb.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Film className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
                      )}
                    </span>
                    <span className="max-w-[160px] truncate font-medium">
                      {tb.title}
                    </span>
                    {tb.revenueMinor > 0 && (
                      <span className="font-telemetry rounded-full bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] text-[#10B981]">
                        {formatMoney(tb.revenueMinor, overview?.currency ?? "INR")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Day Filter Bar (Only shown when browsing All Titles together) */}
          {selectedTitle === "ALL" && dayBuckets.length > 1 && (
            <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
              <Calendar
                className="mr-1 h-3.5 w-3.5 shrink-0 text-[#64748B]"
                strokeWidth={1.5}
              />
              <button
                type="button"
                onClick={() => setSelectedDay("ALL")}
                className={`shrink-0 rounded-full px-3 py-1 font-telemetry text-[11px] transition-colors ${
                  selectedDay === "ALL"
                    ? "bg-[#1F293D] text-[#F8FAFC]"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                All days
              </button>
              {dayBuckets.map((day) => (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => setSelectedDay(day.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 font-telemetry text-[11px] transition-colors ${
                    selectedDay === day.key
                      ? "bg-[#1F293D] text-[#E5A93C]"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  <span>{day.label}</span>
                  {(day.booked > 0 || day.held > 0) && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        day.booked > 0 ? "bg-[#10B981]" : "bg-[#F59E0B]"
                      }`}
                    />
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Matrix Content */}
          {visibleScreenings.length === 0 ? (
            <div className="mt-4 rounded-[10px] border border-white/[0.06] bg-[#0B0E14]/50 py-8 text-center text-xs text-[#94A3B8]">
              No screenings match this filter.{" "}
              <button
                type="button"
                onClick={() => {
                  setOnlyActiveSales(false);
                  setSelectedTitle("ALL");
                  setSelectedDay("ALL");
                }}
                className="text-[#E5A93C] hover:underline"
              >
                Reset screening filters
              </button>
            </div>
          ) : selectedTitle !== "ALL" ? (
            /* MATRIX A: Single Movie -> Hairline-Separated 7-Day Ledger */
            <div className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
              {singleTitleDayRows.map((row) => {
                const rowActive = row.booked > 0 || row.held > 0;
                return (
                  <div
                    key={row.key}
                    className={`flex flex-col gap-3 py-3 sm:flex-row sm:items-center ${
                      rowActive ? "bg-[#10B981]/[0.025]" : ""
                    }`}
                  >
                    {/* Day Label Column */}
                    <div className="flex w-full shrink-0 items-center justify-between sm:w-[175px] sm:flex-col sm:items-start sm:justify-center">
                      <div className="flex items-center gap-2">
                        <span className="font-telemetry text-xs font-semibold text-[#F1F5F9]">
                          {row.isToday ? "Today" : row.weekday},{" "}
                          <span className="font-normal text-[#94A3B8]">
                            {row.shortDate}
                          </span>
                        </span>
                      </div>
                      {row.revenueMinor > 0 ? (
                        <span className="font-telemetry text-[10px] text-[#10B981]">
                          {row.booked} booked ·{" "}
                          {formatMoney(row.revenueMinor, overview?.currency ?? "INR")}
                        </span>
                      ) : row.held > 0 ? (
                        <span className="font-telemetry text-[10px] text-[#F59E0B]">
                          {row.held} currently held
                        </span>
                      ) : null}
                    </div>

                    {/* Showtime Pills */}
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      {row.slots.map((sc) => (
                        <ScreeningPill
                          key={sc.id}
                          screening={sc}
                          isCurrent={sc.id === activeEventId}
                          showHallTag={selectedHallId === "ALL"}
                          showDateTag={false}
                          onSelect={() => setSelectedEventId(sc.id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* MATRIX B: All Titles -> Grouped by Movie with Poster Thumbnails */
            <div className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
              {allTitleRows.map((row) => {
                const maxInline = 8;
                const shownSlots = row.slots.slice(0, maxInline);
                const extraCount = Math.max(0, row.slots.length - maxInline);

                return (
                  <div
                    key={row.title}
                    className="flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectTitle(row.title)}
                      className="group/title flex w-full shrink-0 items-center gap-3 text-left lg:w-[250px]"
                    >
                      <span className="poster-stage-wash inline-flex h-10 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border border-white/10">
                        {row.posterUrl ? (
                          <img
                            src={row.posterUrl}
                            alt={row.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Film className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#F8FAFC] transition-colors group-hover/title:text-[#E5A93C]">
                          {row.title}
                        </div>
                        <div className="mt-0.5 font-telemetry text-[10px]">
                          {row.revenueMinor > 0 ? (
                            <span className="text-[#10B981]">
                              {row.booked} booked ·{" "}
                              {formatMoney(row.revenueMinor, row.currency)}
                            </span>
                          ) : row.held > 0 ? (
                            <span className="text-[#F59E0B]">{row.held} held</span>
                          ) : (
                            <span className="text-[#64748B]">
                              {row.slots.length} scheduled
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      {shownSlots.map((sc) => (
                        <ScreeningPill
                          key={sc.id}
                          screening={sc}
                          isCurrent={sc.id === activeEventId}
                          showHallTag={selectedHallId === "ALL"}
                          showDateTag={selectedDay === "ALL"}
                          onSelect={() => setSelectedEventId(sc.id)}
                        />
                      ))}

                      {extraCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectTitle(row.title)}
                          className="rounded-[8px] border border-white/[0.08] bg-[#0B0E14]/40 px-2.5 py-2 font-telemetry text-[11px] text-[#94A3B8] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
                        >
                          +{extraCount} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION 3: SELECTED SCREENING DEEP-DIVE + OPTICAL GATE TERMINAL */}
        {activeScreening && (
          <div className="space-y-6">
            {/* Active Screening Spotlight Strip */}
            <div className="flex flex-col justify-between gap-4 rounded-[12px] border border-white/[0.08] bg-[#101520] px-5 py-4 lg:flex-row lg:items-center">
              <div className="flex items-center gap-3.5">
                {activeScreening.poster_url && (
                  <img
                    src={activeScreening.poster_url}
                    alt={activeScreening.title}
                    className="h-12 w-8 shrink-0 rounded-[4px] border border-white/10 object-cover"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-semibold text-[#F8FAFC]">
                      {activeScreening.title}
                    </span>
                    {activeScreening.format_label && (
                      <span className="font-telemetry rounded-full border border-[#E5A93C]/35 bg-[#E5A93C]/12 px-2 py-0.5 text-[10px] text-[#E5A93C]">
                        {activeScreening.format_label}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-telemetry text-xs text-[#94A3B8]">
                    {cleanHallTitle(activeScreening.venue_name)} ·{" "}
                    {formatShortDay(activeScreening.starts_at)} at{" "}
                    {formatShowtime(activeScreening.starts_at)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={admitting || !activeEventId}
                  onClick={handleAdmitBatch}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E5A93C] px-4 py-2 text-xs font-semibold text-[#0B0E14] shadow-[0_8px_22px_-8px_rgba(229,169,60,0.6)] transition-colors hover:bg-[#F0BA58] disabled:opacity-50"
                >
                  <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {admitting ? "Admitting..." : "Admit queue batch (25)"}
                </button>

                <Link
                  href={`/events/${activeScreening.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#161D2C] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#E5A93C]/50 hover:text-[#E5A93C]"
                >
                  Open 3D seat map
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* 4 Selected-Screening KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {metricsQuery.isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="skeleton-pulse h-28 rounded-[12px] border border-white/[0.07]"
                  />
                ))
              ) : metrics ? (
                <>
                  <div className="rounded-[12px] border border-white/[0.08] bg-[#101520] p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Screening Revenue
                      </span>
                      <IndianRupee className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                    </div>
                    <div className="font-telemetry mt-2 text-3xl font-bold text-[#F8FAFC]">
                      {formatMoney(metrics.gross_revenue_minor, metrics.currency)}
                    </div>
                    <div className="font-telemetry mt-1.5 text-[11px] text-[#64748B]">
                      Exact integer paise ({metrics.currency})
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-white/[0.08] bg-[#101520] p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Seats Booked
                      </span>
                      <Ticket className="h-4 w-4 text-[#10B981]" strokeWidth={1.5} />
                    </div>
                    <div className="font-telemetry mt-2 text-3xl font-bold text-[#F8FAFC]">
                      {metrics.booked_seats}{" "}
                      <span className="text-base font-normal text-[#64748B]">
                        / {metrics.total_seats}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#0B0E14]">
                        <div
                          className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                          style={{ width: `${occupancyPct}%` }}
                        />
                      </div>
                      <span className="font-telemetry text-[11px] font-medium text-[#10B981]">
                        {occupancyPct}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-white/[0.08] bg-[#101520] p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Redis Holds & Queue
                      </span>
                      <Activity className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.5} />
                    </div>
                    <div className="font-telemetry mt-2 text-3xl font-bold text-[#F59E0B]">
                      {metrics.held_seats}{" "}
                      <span className="text-base font-normal text-[#94A3B8]">held</span>
                    </div>
                    <div className="font-telemetry mt-1.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                      <Radio className="h-3 w-3 text-[#06B6D4]" strokeWidth={1.5} />
                      <span>{metrics.active_queue_depth} waiting in ZSET queue</span>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-white/[0.08] bg-[#101520] p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Gate Check-Ins
                      </span>
                      <QrCode className="h-4 w-4 text-[#06B6D4]" strokeWidth={1.5} />
                    </div>
                    <div className="font-telemetry mt-2 text-3xl font-bold text-[#06B6D4]">
                      {metrics.checked_in_tickets}
                    </div>
                    <div className="font-telemetry mt-1.5 text-[11px] text-[#64748B]">
                      {metrics.booked_seats > 0
                        ? `${checkInPct}% of booked passes scanned`
                        : "Verified via HMAC + FOR UPDATE"}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            {/* Tier Breakdown (Left 6) + Optical Gate Scanner (Right 6) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-6 lg:col-span-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                      Inventory by Seating Tier
                    </h2>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      PostgreSQL committed bookings merged with live Redis Lua hold locks.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 font-telemetry text-[10px] text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                      Booked
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                      Held
                    </span>
                  </div>
                </div>

                <div className="mt-6 space-y-4">
                  {(metrics?.tiers ?? []).map((tier) => {
                    const bookedPct = (tier.booked / Math.max(tier.total, 1)) * 100;
                    const heldPct = (tier.held / Math.max(tier.total, 1)) * 100;

                    return (
                      <div
                        key={tier.tier}
                        className="rounded-[10px] border border-white/[0.06] bg-[#0B0E14]/70 p-4"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-telemetry font-semibold tracking-wide text-[#F8FAFC]">
                            {tier.tier}
                          </span>
                          <span className="font-telemetry font-medium text-[#E5A93C]">
                            {formatMoney(tier.revenue_minor, metrics?.currency ?? "INR")}
                          </span>
                        </div>

                        <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#151C2B]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${bookedPct}%` }}
                            transition={{ duration: 0.45, ease: EASE_CINEMA }}
                            className="h-full bg-[#10B981]"
                          />
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${heldPct}%` }}
                            transition={{ duration: 0.45, ease: EASE_CINEMA }}
                            className="h-full bg-[#F59E0B]"
                          />
                        </div>

                        <div className="mt-2.5 flex items-center justify-between font-telemetry text-[11px] text-[#64748B]">
                          <span className="text-[#10B981]">{tier.booked} booked</span>
                          <span className="text-[#F59E0B]">{tier.held} held</span>
                          <span className="text-[#CBD5E1]">{tier.available} open</span>
                          <span>{tier.total} total</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-[14px] border border-white/[0.08] bg-[#101520] p-6 lg:col-span-6">
                <div>
                  <h2 className="font-display flex items-center gap-2 text-base font-semibold text-[#F8FAFC]">
                    <QrCode className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                    Optical Gate QR Verifier
                  </h2>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Scan a pass with your webcam, upload a QR image, or paste raw JSON to
                    verify HMAC-SHA256 signatures and single-use replay locking.
                  </p>
                </div>

                <div className="mt-5 border-b border-white/[0.08] pb-5">
                  <QrWebcamScanner onDecoded={handleCameraDecoded} disabled={verifying} />
                </div>

                <form onSubmit={handleFormSubmit} className="mt-5 space-y-3">
                  <textarea
                    rows={4}
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder='{"ticket_id":"...","event_id":"...","event_seat_id":"...","ticket_code":"LGN-...","signature":"..."}'
                    className="font-telemetry w-full rounded-[8px] border border-white/10 bg-[#0B0E14] p-3 text-xs text-[#F8FAFC] placeholder-[#64748B] outline-none transition-colors focus:border-[#E5A93C]/65"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={verifying || !qrInput.trim()}
                      className="rounded-[7px] bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#0B0E14] shadow-[0_8px_22px_-8px_rgba(16,185,129,0.55)] transition-colors hover:bg-[#34D399] disabled:opacity-40"
                    >
                      {verifying ? "Verifying HMAC..." : "Verify & check in"}
                    </button>

                    <button
                      type="button"
                      disabled={!qrInput.trim()}
                      onClick={handleTamperSignature}
                      className="rounded-[7px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20 disabled:opacity-40"
                    >
                      Tamper 1 char (test 401)
                    </button>
                  </div>
                </form>

                <AnimatePresence mode="wait">
                  {verifyResult && (
                    <motion.div
                      key={`${verifyResult.title}-${verifyResult.timestamp}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: EASE_CINEMA }}
                      className={`mt-5 flex items-start gap-3 rounded-[9px] border p-4 text-xs ${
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
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]"
                          strokeWidth={1.75}
                        />
                      ) : verifyResult.kind === "forged" ? (
                        <ShieldAlert
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]"
                          strokeWidth={1.75}
                        />
                      )}
                      <div>
                        <div className="font-telemetry font-semibold">
                          {verifyResult.title}
                        </div>
                        <div className="mt-1 opacity-90">{verifyResult.detail}</div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {scanHistory.length > 0 && (
                  <div className="mt-6 border-t border-white/[0.08] pt-4">
                    <div className="mb-2.5 flex items-center justify-between font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                      <span>Recent Gate Scans</span>
                      <span>{scanHistory.length} in session</span>
                    </div>
                    <div className="space-y-1.5">
                      {scanHistory.map((item, i) => (
                        <div
                          key={`${item.timestamp}-${i}`}
                          className="flex items-center justify-between gap-3 rounded-[7px] border border-white/[0.06] bg-[#0B0E14]/75 px-3 py-2 font-telemetry text-[11px]"
                        >
                          <span className="truncate text-[#CBD5E1]">
                            {item.code ?? "QR Payload"}
                          </span>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <span
                              className={
                                item.kind === "valid"
                                  ? "text-[#10B981]"
                                  : item.kind === "forged"
                                    ? "text-[#EF4444]"
                                    : "text-[#F59E0B]"
                              }
                            >
                              {item.kind === "valid"
                                ? "GRANTED"
                                : item.kind === "forged"
                                  ? "401 FORGED"
                                  : "409 REPLAY"}
                            </span>
                            <span className="text-[#64748B]">{item.timestamp}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}