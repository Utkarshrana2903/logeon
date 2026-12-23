"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  Building2,
  Calendar,
  Clapperboard,
  Clock,
  Film,
  Globe,
  MapPin,
  Play,
  Radio,
  Sparkles,
  Star,
  Ticket,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";

import { TrailerModal } from "@/components/TrailerModal";
import {
  apiFetch,
  formatMoney,
  formatRuntime,
  formatShowtime,
} from "@/lib/api";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface CastMember {
  id?: number;
  name: string;
  character: string;
  profile_url: string | null;
}

interface DirectorMember {
  name: string;
  profile_url: string | null;
}

interface TitleShowtimeItem {
  id: string;
  title: string;
  currency: string;
  starts_at: string;
  status: string;
  queue_enabled: boolean;
  format_label: string | null;
  total_seats: number;
  available_count: number;
  booked_count: number;
  min_price_minor: number;
  venue: {
    id: string;
    name: string;
    city: string;
    total_capacity: number;
    venue_type?: string;
  };
}

interface TitlePageResponse {
  primary: {
    id: string;
    title: string;
    description: string;
    category: string;
    currency: string;
    starts_at: string;
    poster_url: string | null;
    backdrop_url: string | null;
    rating: number | null;
    runtime_mins: number | null;
    genres: string[];
    trailer_key: string | null;
    format_label: string | null;
    venue: {
      id: string;
      name: string;
      city: string;
      total_capacity: number;
      venue_type?: string;
    };
  };
  details: {
    tagline?: string | null;
    release_date?: string | null;
    original_language?: string;
    spoken_languages?: string[];
    certification?: string;
    vote_count?: number;
    directors?: DirectorMember[];
    writers?: string[];
    cast?: CastMember[];
    studios?: string[];
  };
  showtimes: TitleShowtimeItem[];
}

type TimeBand = "ALL" | "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT";

const TIME_BANDS: { key: TimeBand; label: string }[] = [
  { key: "ALL", label: "Any time" },
  { key: "MORNING", label: "Morning" },
  { key: "AFTERNOON", label: "Afternoon" },
  { key: "EVENING", label: "Evening" },
  { key: "NIGHT", label: "Night" },
];

function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getNextSevenDays(): {
  key: string;
  weekday: string;
  dayNum: string;
  month: string;
  isToday: boolean;
  isTomorrow: boolean;
}[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return {
      key: localDateKey(d),
      weekday: new Intl.DateTimeFormat("en-IN", { weekday: "short" })
        .format(d)
        .toUpperCase(),
      dayNum: String(d.getDate()).padStart(2, "0"),
      month: new Intl.DateTimeFormat("en-IN", { month: "short" })
        .format(d)
        .toUpperCase(),
      isToday: i === 0,
      isTomorrow: i === 1,
    };
  });
}

function getTimeBand(iso: string): TimeBand {
  const hour = new Date(iso).getHours();
  if (hour < 12) return "MORNING";
  if (hour < 16) return "AFTERNOON";
  if (hour < 20) return "EVENING";
  return "NIGHT";
}

function shortHallLabel(name: string): string {
  return name.split("—")[0]?.trim() || name;
}

function hallExperienceTag(venueName: string, venueType?: string): string {
  const n = venueName.toLowerCase();
  if (n.includes("imax")) return "Curved IMAX Laser · Dual Aisles · Gold Recliners";
  if (n.includes("atmos") || n.includes("inox"))
    return "360° Dolby Atmos · Plush Loungers · Center Walkway";
  if (n.includes("4dx")) return "4DX Motion Pods · Environmental FX · 3-4-3 Layout";
  if (n.includes("insignia"))
    return "Boutique 56-Seat Auditorium · Laser 4K · Director's Pods";
  if (venueType === "ARENA")
    return "Full Proscenium Arena · Floor VIP, Lower Bowl & Balcony";
  return "Reserved Digital Seating";
}

export default function TitleDetailPage() {
  const params = useParams<{ id: string }>();
  const eventId = params.id;

  const weekDays = useMemo(() => getNextSevenDays(), []);
  const weekKeySet = useMemo(() => new Set(weekDays.map((d) => d.key)), [weekDays]);

  const [selectedDay, setSelectedDay] = useState<string>("");
  const [selectedHallId, setSelectedHallId] = useState<string>("ALL");
  const [selectedFormat, setSelectedFormat] = useState<string>("ALL");
  const [selectedTimeBand, setSelectedTimeBand] = useState<TimeBand>("ALL");
  const [trailerOpen, setTrailerOpen] = useState(false);

  const titleQuery = useQuery({
    queryKey: ["title-detail", eventId],
    queryFn: () => apiFetch<TitlePageResponse>(`/titles/${eventId}`),
    enabled: Boolean(eventId),
    staleTime: 15_000,
  });

  const data = titleQuery.data;
  const primary = data?.primary;
  const details = data?.details;
  const isMovie = (primary?.category ?? "MOVIE").toUpperCase() === "MOVIE";

  // Count how many showtimes exist on each day within the 7-day booking window
  const showtimesByDayCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const st of data?.showtimes ?? []) {
      const k = localDateKey(new Date(st.starts_at));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [data?.showtimes]);

  // Default to the first day in the 7-day window that actually has upcoming showtimes
  const effectiveDay = useMemo(() => {
    if (selectedDay) return selectedDay;
    const firstWithShows = weekDays.find((d) => (showtimesByDayCount.get(d.key) ?? 0) > 0);
    return firstWithShows?.key ?? weekDays[0]?.key ?? "";
  }, [selectedDay, weekDays, showtimesByDayCount]);

  // All formats & halls available across the booking window
  const allFormats = useMemo(() => {
    const set = new Set<string>();
    for (const st of data?.showtimes ?? []) {
      if (st.format_label) set.add(st.format_label);
    }
    return Array.from(set);
  }, [data?.showtimes]);

  const allHalls = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>();
    for (const st of data?.showtimes ?? []) {
      if (!byId.has(st.venue.id)) {
        byId.set(st.venue.id, { id: st.venue.id, name: st.venue.name });
      }
    }
    return Array.from(byId.values());
  }, [data?.showtimes]);

  // Filter showtimes by selected day (for movies within 7-day window), hall, format, and time of day
  const filteredShowtimes = useMemo(() => {
    const raw = data?.showtimes ?? [];
    return raw.filter((st) => {
      const dayKey = localDateKey(new Date(st.starts_at));
      if (isMovie) {
        if (!weekKeySet.has(dayKey)) return false;
        if (effectiveDay && dayKey !== effectiveDay) return false;
      }
      if (selectedHallId !== "ALL" && st.venue.id !== selectedHallId) return false;
      if (selectedFormat !== "ALL" && st.format_label !== selectedFormat) return false;
      if (selectedTimeBand !== "ALL" && getTimeBand(st.starts_at) !== selectedTimeBand) {
        return false;
      }
      return true;
    });
  }, [
    data?.showtimes,
    isMovie,
    weekKeySet,
    effectiveDay,
    selectedHallId,
    selectedFormat,
    selectedTimeBand,
  ]);

  // Group filtered showtimes cleanly by Cinema Hall
  const hallLedgers = useMemo(() => {
    const map = new Map<
      string,
      {
        venueId: string;
        venueName: string;
        city: string;
        capacity: number;
        venueType?: string;
        minPriceMinor: number;
        currency: string;
        slots: TitleShowtimeItem[];
      }
    >();

    for (const st of filteredShowtimes) {
      const existing = map.get(st.venue.id);
      if (!existing) {
        map.set(st.venue.id, {
          venueId: st.venue.id,
          venueName: st.venue.name,
          city: st.venue.city,
          capacity: st.venue.total_capacity,
          venueType: st.venue.venue_type,
          minPriceMinor: st.min_price_minor,
          currency: st.currency,
          slots: [st],
        });
      } else {
        existing.slots.push(st);
        if (st.min_price_minor > 0 && st.min_price_minor < existing.minPriceMinor) {
          existing.minPriceMinor = st.min_price_minor;
        }
      }
    }

    return Array.from(map.values()).map((h) => ({
      ...h,
      slots: [...h.slots].sort(
        (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
      ),
    }));
  }, [filteredShowtimes]);

  if (titleQuery.isLoading) {
    return (
      <div className="min-h-screen w-full bg-[#0B0E14]">
        <div className="skeleton-pulse h-[520px] w-full" />
        <div className="mx-auto max-w-[1440px] space-y-4 px-6 py-10 lg:px-10">
          <div className="skeleton-pulse h-16 w-full rounded-[10px]" />
          <div className="skeleton-pulse h-36 w-full rounded-[10px]" />
        </div>
      </div>
    );
  }

  if (titleQuery.isError || !primary) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-20 text-center">
        <Film className="mx-auto h-8 w-8 text-[#64748B]" strokeWidth={1.5} />
        <h1 className="font-plate mt-4 text-3xl text-[#F8FAFC]">
          Could not load title details
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8]">
          This screening may have ended or the API server is restarting.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#E5A93C] px-5 py-2.5 text-xs font-semibold text-[#0B0E14]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Return to box office
        </Link>
      </div>
    );
  }

  const runtime = formatRuntime(primary.runtime_mins);
  const releaseYear = details?.release_date
    ? new Date(details.release_date).getFullYear()
    : new Date(primary.starts_at).getFullYear();
  const cast = details?.cast ?? [];
  const directors = details?.directors ?? [];
  const writers = details?.writers ?? [];
  const studios = details?.studios ?? [];

  return (
    <div className="min-h-screen w-full bg-[#0B0E14] pb-24">
      {/* FULL-BLEED CINEMA HERO STAGE */}
      <section className="relative w-full overflow-hidden border-b border-white/[0.06]">
        {/* Layer 1: Ambilight Color Bleed */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {primary.backdrop_url ? (
            <img
              src={primary.backdrop_url}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-110 object-cover opacity-30 blur-3xl"
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(ellipse_at_70%_25%,rgba(229,169,60,0.28),transparent_65%)]" />
          )}
        </div>

        {/* Layer 2: Upper-Third Framed Widescreen Backdrop */}
        {primary.backdrop_url && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={primary.backdrop_url}
              alt={primary.title}
              className="h-full w-full object-cover object-[center_20%] opacity-50"
            />
          </div>
        )}

        {/* Layer 3: Theatrical Vignettes */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/82 to-[#0B0E14]/35" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/45 to-[#0B0E14]/65" />

        {/* Foreground Content */}
        <div className="relative z-10 mx-auto max-w-[1440px] px-6 pb-12 pt-6 lg:px-10">
          {/* Top Breadcrumb */}
          <div className="mb-8 flex items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0B0E14]/70 px-3.5 py-1.5 text-xs text-[#CBD5E1] backdrop-blur-md transition-colors hover:border-[#E5A93C]/50 hover:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              Back to box office
            </Link>

            <span className="font-telemetry hidden items-center gap-2 rounded-full border border-white/10 bg-[#0B0E14]/65 px-3.5 py-1.5 text-[11px] text-[#94A3B8] backdrop-blur-md sm:inline-flex">
              <MapPin className="h-3 w-3 text-[#E5A93C]" strokeWidth={1.5} />
              {primary.venue.city} · {allHalls.length}{" "}
              {allHalls.length === 1 ? "venue" : "cinema halls"}
            </span>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE_CINEMA }}
            className="grid grid-cols-1 items-end gap-8 lg:grid-cols-12"
          >
            {/* Left: Floating Collector's 2:3 Poster */}
            <div className="hidden lg:col-span-3 lg:block">
              <div className="poster-stage-wash relative aspect-[2/3] w-full max-w-[280px] overflow-hidden rounded-[12px] border border-[#E5A93C]/30 shadow-[0_32px_70px_-14px_rgba(0,0,0,0.9),0_0_36px_-12px_rgba(229,169,60,0.22)]">
                {primary.poster_url ? (
                  <img
                    src={primary.poster_url}
                    alt={primary.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col justify-between p-6">
                    <span className="font-telemetry text-[10px] text-[#E5A93C]">
                      {primary.category} · {releaseYear}
                    </span>
                    <span className="font-plate text-3xl leading-tight text-[#F8FAFC]">
                      {primary.title}
                    </span>
                    <span className="font-telemetry text-[10px] text-[#94A3B8]">
                      {primary.venue.name}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Editorial Film Billing, Specs, Synopsis & Credits */}
            <div className="lg:col-span-9">
              {/* Top Spec Badges */}
              <div className="flex flex-wrap items-center gap-2 font-telemetry text-xs">
                {details?.certification && (
                  <span className="rounded-[4px] border border-white/20 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-[#F8FAFC]">
                    {details.certification}
                  </span>
                )}
                {primary.rating && (
                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#E5A93C]/35 bg-[#E5A93C]/12 px-2 py-0.5 font-medium text-[#FDE68A]">
                    <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
                    {primary.rating.toFixed(1)}
                    {details?.vote_count ? (
                      <span className="text-[10px] text-[#CBD5E1]/75">
                        ({details.vote_count.toLocaleString("en-IN")})
                      </span>
                    ) : null}
                  </span>
                )}
                {runtime && (
                  <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                    <Clock className="h-3.5 w-3.5 text-[#94A3B8]" strokeWidth={1.5} />
                    {runtime}
                  </span>
                )}
                <span className="text-white/25">·</span>
                <span className="text-[#CBD5E1]">{releaseYear}</span>
                {details?.spoken_languages && details.spoken_languages.length > 0 && (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                      <Globe className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                      {details.spoken_languages.join(", ")}
                    </span>
                  </>
                )}
              </div>

              {/* Title + Tagline */}
              <h1 className="font-plate mt-3 text-4xl leading-[1.03] text-[#F8FAFC] drop-shadow-[0_6px_28px_rgba(0,0,0,0.7)] sm:text-5xl lg:text-6xl">
                {primary.title}
              </h1>

              {details?.tagline && (
                <p className="font-plate mt-2 text-lg italic text-[#E5A93C]/90 sm:text-xl">
                  “{details.tagline}”
                </p>
              )}

              {/* Genres & Formats */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {primary.genres.map((g) => (
                  <span
                    key={g}
                    className="rounded-full border border-white/10 bg-[#0B0E14]/65 px-3 py-0.5 text-xs text-[#CBD5E1] backdrop-blur-md"
                  >
                    {g}
                  </span>
                ))}
                {allFormats.map((fmt) => (
                  <span
                    key={fmt}
                    className="font-telemetry rounded-full border border-[#E5A93C]/30 bg-[#E5A93C]/10 px-3 py-0.5 text-[11px] text-[#E5A93C]"
                  >
                    {fmt}
                  </span>
                ))}
              </div>

              {/* Synopsis */}
              <p className="mt-4 max-w-[74ch] text-sm leading-relaxed text-[#CBD5E1]/90 sm:text-[15px]">
                {primary.description}
              </p>

              {/* Director, Writers, Studios Meta Strip */}
              {(directors.length > 0 || writers.length > 0 || studios.length > 0) && (
                <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 border-t border-white/[0.08] pt-4 text-xs">
                  {directors.length > 0 && (
                    <div>
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Directed by
                      </span>
                      <div className="mt-0.5 font-medium text-[#F1F5F9]">
                        {directors.map((d) => d.name).join(", ")}
                      </div>
                    </div>
                  )}
                  {writers.length > 0 && (
                    <div>
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Screenplay
                      </span>
                      <div className="mt-0.5 font-medium text-[#CBD5E1]">
                        {writers.join(", ")}
                      </div>
                    </div>
                  )}
                  {studios.length > 0 && (
                    <div>
                      <span className="font-telemetry text-[10px] uppercase tracking-wider text-[#64748B]">
                        Production
                      </span>
                      <div className="mt-0.5 font-medium text-[#CBD5E1]">
                        {studios.join(" · ")}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Hero Actions */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#showtimes"
                  className="inline-flex items-center gap-2 rounded-[6px] bg-[#E5A93C] px-5 py-3 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58]"
                >
                  <Ticket className="h-4 w-4" strokeWidth={1.75} />
                  Book tickets
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
                </a>

                {primary.trailer_key && (
                  <button
                    type="button"
                    onClick={() => setTrailerOpen(true)}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-medium text-[#F1F5F9] backdrop-blur-md transition-colors hover:border-[#E5A93C]/50 hover:bg-white/[0.11]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current text-[#E5A93C]" />
                    Watch official trailer
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* CAST & CREW RAIL */}
      {cast.length > 0 && (
        <section className="mx-auto max-w-[1440px] border-b border-white/[0.06] px-6 py-10 lg:px-10">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
              <h2 className="font-plate text-2xl text-[#F8FAFC] sm:text-3xl">
                Starring Cast
              </h2>
            </div>
            <span className="font-telemetry text-[11px] text-[#64748B]">
              Top billed · TMDB Credits
            </span>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-2">
            {cast.map((person, i) => {
              const initials = person.name
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")
                .toUpperCase();
              return (
                <motion.div
                  key={`${person.name}-${i}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.03, ease: EASE_CINEMA }}
                  className="group w-[124px] shrink-0 text-center"
                >
                  <div className="mx-auto h-[124px] w-[124px] overflow-hidden rounded-full border border-white/10 bg-[#131823] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.8)] transition-all duration-300 group-hover:border-[#E5A93C]/50">
                    {person.profile_url ? (
                      <img
                        src={person.profile_url}
                        alt={person.name}
                        loading="lazy"
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-plate text-2xl text-[#E5A93C]/80">
                        {initials}
                      </div>
                    )}
                  </div>
                  <div className="mt-3 truncate text-xs font-medium text-[#F1F5F9]">
                    {person.name}
                  </div>
                  {person.character && (
                    <div className="mt-0.5 truncate font-telemetry text-[10px] text-[#64748B]">
                      {person.character}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* SHOWTIMES & CINEMA HALLS (7-DAY WINDOW + DE-BOXED LEDGER) */}
      <section
        id="showtimes"
        className="mx-auto max-w-[1440px] px-6 pt-10 lg:px-10"
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2 font-telemetry text-[11px] text-[#E5A93C]">
              <Clapperboard className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>
                {isMovie
                  ? "7-day advance booking window · Instant Redis seat locks"
                  : "Live arena schedule · Instant Redis seat locks"}
              </span>
            </div>
            <h2 className="font-plate mt-1 text-3xl text-[#F8FAFC] sm:text-4xl">
              Select Date, Hall & Showtime
            </h2>
          </div>

          <div className="flex items-center gap-4 font-telemetry text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              Plenty open
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
              Filling fast
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#06B6D4]" />
              Flash queue
            </span>
          </div>
        </div>

        {/* 7-Day Date Ribbon (Max 1 Week Ahead from Today) */}
        {isMovie && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-white/[0.07] py-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {weekDays.map((day) => {
                const isActive = effectiveDay === day.key;
                const count = showtimesByDayCount.get(day.key) ?? 0;
                const hasShows = count > 0;

                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={!hasShows}
                    onClick={() => setSelectedDay(day.key)}
                    className={`relative flex min-w-[82px] flex-col items-center rounded-[10px] px-3.5 py-2.5 transition-all duration-200 ${
                      isActive
                        ? "text-[#0B0E14]"
                        : hasShows
                          ? "text-[#CBD5E1] hover:bg-white/[0.04] hover:text-[#F8FAFC]"
                          : "cursor-not-allowed opacity-35"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="title-active-day-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-[10px] bg-[#E5A93C] shadow-[0_10px_26px_-8px_rgba(229,169,60,0.65)]"
                      />
                    )}
                    <span
                      className={`relative z-10 font-telemetry text-[10px] font-medium tracking-wider ${
                        isActive ? "text-[#0B0E14]/80" : "text-[#94A3B8]"
                      }`}
                    >
                      {day.isToday
                        ? "TODAY"
                        : day.isTomorrow
                          ? "TOM"
                          : day.weekday}
                    </span>
                    <span className="relative z-10 font-display mt-0.5 text-xl font-bold leading-none">
                      {day.dayNum}
                    </span>
                    <span
                      className={`relative z-10 mt-1 font-telemetry text-[9px] ${
                        isActive ? "text-[#0B0E14]/75" : "text-[#64748B]"
                      }`}
                    >
                      {day.month} · {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="hidden items-center gap-1.5 font-telemetry text-[11px] text-[#64748B] xl:inline-flex">
              <Calendar className="h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
              Bookings open up to 7 days ahead
            </div>
          </div>
        )}

        {/* Streamlined Filter Ribbon (Halls · Format · Time of Day) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          {/* Hall Filter Pills */}
          {allHalls.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 font-telemetry text-[10px] text-[#64748B]">
                <Building2 className="h-3 w-3" strokeWidth={1.5} />
                HALL:
              </span>
              <button
                type="button"
                onClick={() => setSelectedHallId("ALL")}
                className={`rounded-full border px-3 py-1 font-telemetry text-[11px] transition-colors ${
                  selectedHallId === "ALL"
                    ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                    : "border-white/[0.08] bg-transparent text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                }`}
              >
                All halls ({allHalls.length})
              </button>
              {allHalls.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHallId(h.id)}
                  className={`rounded-full border px-3 py-1 font-telemetry text-[11px] transition-colors ${
                    selectedHallId === h.id
                      ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                      : "border-white/[0.08] bg-transparent text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                  }`}
                >
                  {shortHallLabel(h.name)}
                </button>
              ))}
            </div>
          )}

          {/* Format + Time-of-day Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {allFormats.length > 1 && (
              <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#131823]/75 p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedFormat("ALL")}
                  className={`rounded-full px-2.5 py-1 font-telemetry text-[10px] transition-colors ${
                    selectedFormat === "ALL"
                      ? "bg-[#1F293D] text-[#F8FAFC]"
                      : "text-[#94A3B8] hover:text-[#F1F5F9]"
                  }`}
                >
                  All formats
                </button>
                {allFormats.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setSelectedFormat(fmt)}
                    className={`rounded-full px-2.5 py-1 font-telemetry text-[10px] transition-colors ${
                      selectedFormat === fmt
                        ? "bg-[#1F293D] text-[#E5A93C]"
                        : "text-[#94A3B8] hover:text-[#F1F5F9]"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            )}

            {isMovie && (
              <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#131823]/75 p-0.5">
                {TIME_BANDS.map((band) => (
                  <button
                    key={band.key}
                    type="button"
                    onClick={() => setSelectedTimeBand(band.key)}
                    className={`rounded-full px-2.5 py-1 font-telemetry text-[10px] transition-colors ${
                      selectedTimeBand === band.key
                        ? "bg-[#1F293D] text-[#F8FAFC]"
                        : "text-[#94A3B8] hover:text-[#F1F5F9]"
                    }`}
                  >
                    {band.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* DE-BOXED CINEMA HALL LEDGER */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${effectiveDay}-${selectedHallId}-${selectedFormat}-${selectedTimeBand}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_CINEMA }}
            className="mt-6"
          >
            {hallLedgers.length === 0 ? (
              <div className="rounded-[12px] border border-white/[0.07] bg-[#131823]/40 py-14 text-center">
                <Sparkles className="mx-auto h-6 w-6 text-[#64748B]" strokeWidth={1.5} />
                <h3 className="font-display mt-3 text-base font-medium text-[#F1F5F9]">
                  No screenings match those filters
                </h3>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Try picking another day in the 7-day ribbon or resetting format and time
                  filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHallId("ALL");
                    setSelectedFormat("ALL");
                    setSelectedTimeBand("ALL");
                  }}
                  className="mt-4 rounded-full bg-[#E5A93C] px-4 py-1.5 text-xs font-semibold text-[#0B0E14]"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
                {hallLedgers.map((hall) => (
                  <div
                    key={hall.venueId}
                    className="group/hall relative grid grid-cols-1 items-center gap-6 py-7 transition-colors duration-300 hover:bg-gradient-to-r hover:from-[#E5A93C]/[0.04] hover:via-transparent hover:to-transparent lg:grid-cols-12"
                  >
                    {/* Left 5 Cols: Cinema Hall Identity & Auditorium Specs */}
                    <div className="lg:col-span-5 lg:pr-6">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-2 w-2 rounded-full bg-[#E5A93C]/80 shadow-[0_0_8px_rgba(229,169,60,0.7)]" />
                        <h3 className="font-display text-lg font-semibold text-[#F8FAFC] transition-colors group-hover/hall:text-[#E5A93C]">
                          {hall.venueName}
                        </h3>
                      </div>
                      <p className="mt-1 pl-4 text-xs text-[#94A3B8]">
                        {hallExperienceTag(hall.venueName, hall.venueType)}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 pl-4 font-telemetry text-[11px] text-[#64748B]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" strokeWidth={1.5} />
                          {hall.city}
                        </span>
                        <span>·</span>
                        <span>{hall.capacity} seats</span>
                        {hall.minPriceMinor > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-[#CBD5E1]">
                              From {formatMoney(hall.minPriceMinor, hall.currency)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right 7 Cols: One-Click Interactive Showtime Pills */}
                    <div className="flex flex-wrap items-center gap-3 lg:col-span-7 lg:border-l lg:border-white/[0.06] lg:pl-8">
                      {hall.slots.map((slot) => {
                        const pctOpen = Math.round(
                          (slot.available_count / Math.max(slot.total_seats, 1)) * 100
                        );
                        const statusColor = slot.queue_enabled
                          ? "#06B6D4"
                          : pctOpen > 35
                            ? "#10B981"
                            : pctOpen > 10
                              ? "#F59E0B"
                              : "#EF4444";

                        return (
                          <Link
                            key={slot.id}
                            href={
                              slot.queue_enabled
                                ? `/events/${slot.id}/queue`
                                : `/events/${slot.id}`
                            }
                            className="group/pill relative flex min-w-[152px] flex-col overflow-hidden rounded-[9px] border border-white/[0.11] bg-[#131823]/75 px-4 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E5A93C]/70 hover:bg-[#192133] hover:shadow-[0_12px_26px_-10px_rgba(229,169,60,0.45)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-telemetry text-base font-semibold text-[#F8FAFC] group-hover/pill:text-[#E5A93C]">
                                {formatShowtime(slot.starts_at)}
                              </span>
                              {slot.queue_enabled ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#06B6D4]/15 px-1.5 py-0.5 font-telemetry text-[9px] text-[#06B6D4]">
                                  <Radio className="h-2.5 w-2.5 animate-pulse" />
                                  QUEUE
                                </span>
                              ) : (
                                <span className="font-telemetry text-[10px] text-[#E5A93C]/90">
                                  {slot.format_label ?? "2D"}
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2 font-telemetry text-[10px] text-[#94A3B8]">
                              <span style={{ color: statusColor }}>
                                {slot.available_count} / {slot.total_seats} open
                              </span>
                              {slot.min_price_minor > 0 && (
                                <span className="text-[#CBD5E1]">
                                  {formatMoney(slot.min_price_minor, slot.currency)}
                                </span>
                              )}
                            </div>

                            {/* Subtle Bottom Seat Availability Bar */}
                            <div className="absolute inset-x-0 bottom-0 h-[2.5px] bg-white/[0.06]">
                              <div
                                className="h-full transition-all duration-300"
                                style={{
                                  width: `${Math.max(8, pctOpen)}%`,
                                  backgroundColor: statusColor,
                                }}
                              />
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Trailer Lightbox Modal */}
      <TrailerModal
        trailerKey={trailerOpen ? primary.trailer_key : null}
        title={primary.title}
        onClose={() => setTrailerOpen(false)}
      />
    </div>
  );
}