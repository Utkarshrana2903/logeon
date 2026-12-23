export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";
export const BACKEND_ORIGIN =
  process.env.NEXT_PUBLIC_BACKEND_ORIGIN ?? "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

type TokenRefreshHandler = () => Promise<string | null>;

let tokenRefreshHandler: TokenRefreshHandler | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

export function registerTokenRefreshHandler(handler: TokenRefreshHandler): void {
  tokenRefreshHandler = handler;
}

export function formatMoney(minorUnits: number, currency = "INR"): string {
  const major = minorUnits / 100;
  if (currency === "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: major % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(major);
  }
  return `${currency} ${major.toFixed(2)}`;
}

export function formatEventDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatShowtime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatShortDay(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export function formatRuntime(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export interface VenueSummary {
  id: string;
  name: string;
  city: string;
  total_capacity: number;
  venue_type?: "ARENA" | "CINEMA" | string;
  svg_layout_config: Record<string, unknown>;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  currency: string;
  starts_at: string;
  sale_starts_at: string;
  status: "DRAFT" | "PUBLISHED" | "FLASH_SALE" | "LIVE" | "SOLD_OUT" | "CANCELLED";
  queue_enabled: boolean;
  category?: "MOVIE" | "CONCERT" | "SHOW" | string;
  poster_url?: string | null;
  backdrop_url?: string | null;
  rating?: number | null;
  runtime_mins?: number | null;
  genres?: string[];
  trailer_key?: string | null;
  format_label?: string | null;
  venue: VenueSummary;
}

export interface CatalogGroup {
  key: string;
  primary: EventItem;
  showtimes: EventItem[];
  formats: string[];
  hasFlashSale: boolean;
}

export interface LiveSeatItem {
  event_seat_id: string;
  seat_id: string;
  section: string;
  row_label: string;
  seat_number: number;
  tier: "VIP" | "STANDARD" | "BALCONY";
  x_coord: number;
  y_coord: number;
  price_minor: number;
  status: "AVAILABLE" | "HELD" | "BOOKED";
}

export interface EventSeatMap {
  event_id: string;
  currency: string;
  total_seats: number;
  available_count: number;
  held_count: number;
  booked_count: number;
  seats: LiveSeatItem[];
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface QueueStatus {
  event_id: string;
  status: "NOT_IN_QUEUE" | "WAITING" | "ADMITTED";
  position: number | null;
  queue_size: number;
  estimated_wait_seconds: number;
  admission_token: string | null;
}

export interface BookingResponse {
  id: string;
  user_id: string;
  event_id: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED";
  total_amount_minor: number;
  currency: string;
  held_seat_ids: string[];
  payment_provider_ref: string | null;
  idempotency_key: string;
  expires_at: string;
  created_at: string;
}

export interface MyBookingSummary {
  booking_id: string;
  event_id: string;
  event_title: string;
  category: string;
  poster_url: string | null;
  format_label: string | null;
  venue_name: string;
  city: string;
  starts_at: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED";
  seat_count: number;
  total_amount_minor: number;
  currency: string;
  created_at: string;
}

export interface CheckoutResponse {
  booking_id: string;
  payment_provider_ref: string;
  checkout_url: string;
  amount_minor: number;
  currency: string;
  expires_at: string;
  dev_webhook_payload: Record<string, unknown> | null;
  dev_webhook_signature: string | null;
}

export interface TicketItem {
  id: string;
  booking_item_id: string;
  event_id: string;
  event_seat_id: string;
  ticket_code: string;
  hmac_signature: string;
  pdf_url: string | null;
  checked_in_at: string | null;
  section: string;
  row_label: string;
  seat_number: number;
  price_minor: number;
}

export interface TierMetric {
  tier: string;
  total: number;
  booked: number;
  held: number;
  available: number;
  revenue_minor: number;
}

export interface OrganizerEventMetrics {
  event_id: string;
  title: string;
  currency: string;
  total_seats: number;
  booked_seats: number;
  held_seats: number;
  available_seats: number;
  checked_in_tickets: number;
  gross_revenue_minor: number;
  active_queue_depth: number;
  tiers: TierMetric[];
}

async function parseErrorDetail(res: Response): Promise<string> {
  let detail = `Request failed (${res.status})`;
  try {
    const body = (await res.json()) as { detail?: string };
    if (typeof body.detail === "string") {
      detail = body.detail;
    }
  } catch {
    // ignore non-JSON error bodies
  }
  return detail;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const buildHeaders = (bearer?: string | null) => {
    const h = new Headers(options.headers);
    if (!h.has("Content-Type") && options.body) {
      h.set("Content-Type", "application/json");
    }
    if (bearer) {
      h.set("Authorization", `Bearer ${bearer}`);
    }
    return h;
  };

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: buildHeaders(token),
  });

  // Silently refresh expired access tokens once on 401 and replay the request
  if (
    res.status === 401 &&
    token &&
    !path.startsWith("/auth/") &&
    tokenRefreshHandler
  ) {
    if (!inFlightRefresh) {
      inFlightRefresh = tokenRefreshHandler().finally(() => {
        inFlightRefresh = null;
      });
    }

    const refreshedToken = await inFlightRefresh;
    if (refreshedToken) {
      const retryRes = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers: buildHeaders(refreshedToken),
      });

      if (retryRes.ok) {
        return (await retryRes.json()) as T;
      }

      throw new ApiError(retryRes.status, await parseErrorDetail(retryRes));
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, await parseErrorDetail(res));
  }

  return (await res.json()) as T;
}

export async function checkBackendHealth(): Promise<{ status: string; service: string }> {
  const res = await fetch(`${BACKEND_ORIGIN}/health`, { cache: "no-store" });
  if (!res.ok) throw new Error("Backend offline");
  return (await res.json()) as { status: string; service: string };
}