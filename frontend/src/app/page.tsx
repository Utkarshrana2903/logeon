"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Calendar,
  Columns3,
  Film,
  ListVideo,
  MapPin,
  Radio,
  Search,
  Ticket,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { CinemaCurtain } from "@/components/CinemaCurtain";
import { MarqueePlaybill } from "@/components/MarqueePlaybill";
import { SpotlightHero } from "@/components/SpotlightHero";
import { TrailerModal } from "@/components/TrailerModal";
import {
  apiFetch,
  CatalogGroup,
  checkBackendHealth,
  EventItem,
  formatShortDay,
} from "@/lib/api";

type FilterTab = "ALL" | "MOVIE" | "CONCERT" | "SHOW" | "FLASH";
type LobbyView = "CURTAIN" | "PLAYBILL";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: "ALL", label: "All box office" },
  { key: "MOVIE", label: "Movies now playing" },
  { key: "CONCERT", label: "Concerts" },
  { key: "SHOW", label: "Live shows" },
  { key: "FLASH", label: "Flash-sale queue" },
];

function shortHallLabel(name: string): string {
  return name.split("—")[0]?.trim() || name;
}

function groupCatalogEvents(events: EventItem[]): CatalogGroup[] {
  const map = new Map<string, CatalogGroup>();

  for (const ev of events) {
    const cat = (ev.category ?? "CONCERT").toUpperCase();
    const key = `${cat}::${ev.title.trim().toLowerCase()}`;
    const fmt =
      ev.format_label ??
      (ev.venue.venue_type === "CINEMA" ? "Cinema" : "Live Arena");

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        primary: ev,
        showtimes: [ev],
        formats: [fmt],
        hasFlashSale: ev.queue_enabled,
      });
    } else {
      existing.showtimes.push(ev);
      if (!existing.formats.includes(fmt)) {
        existing.formats.push(fmt);
      }
      if (ev.queue_enabled) {
        existing.hasFlashSale = true;
      }
    }
  }

  return Array.from(map.values());
}

export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [selectedHallId, setSelectedHallId] = useState<string>("ALL");
  const [lobbyView, setLobbyView] = useState<LobbyView>("CURTAIN");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTrailer, setActiveTrailer] = useState<{
    key: string;
    title: string;
  } | null>(null);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: checkBackendHealth,
    refetchInterval: 30_000,
  });

  const eventsQuery = useQuery({
    queryKey: ["events-catalog"],
    queryFn: () => apiFetch<EventItem[]>("/events/catalog"),
  });

  const cinemaHalls = useMemo(() => {
    const byId = new Map<string, { id: string; name: string; capacity: number }>();
    for (const ev of eventsQuery.data ?? []) {
      if (ev.venue.venue_type === "CINEMA" && !byId.has(ev.venue.id)) {
        byId.set(ev.venue.id, {
          id: ev.venue.id,
          name: ev.venue.name,
          capacity: ev.venue.total_capacity,
        });
      }
    }
    return Array.from(byId.values());
  }, [eventsQuery.data]);

  const allGroups = useMemo(
    () => groupCatalogEvents(eventsQuery.data ?? []),
    [eventsQuery.data]
  );

  const featuredGroups = useMemo(() => {
    const withBackdrop = allGroups.filter((g) => Boolean(g.primary.backdrop_url));
    const arenaHeadliners = allGroups.filter(
      (g) =>
        !g.primary.backdrop_url &&
        (g.primary.category ?? "CONCERT") === "CONCERT"
    );
    return [...withBackdrop.slice(0, 3), ...arenaHeadliners.slice(0, 1)];
  }, [allGroups]);

  const hallFilteredGroups = useMemo(() => {
    const raw = eventsQuery.data ?? [];
    const scoped =
      selectedHallId === "ALL"
        ? raw
        : raw.filter(
            (ev) =>
              ev.venue.id === selectedHallId ||
              (ev.category ?? "CONCERT").toUpperCase() !== "MOVIE"
          );
    return groupCatalogEvents(scoped);
  }, [eventsQuery.data, selectedHallId]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hallFilteredGroups.filter((g) => {
      const cat = (g.primary.category ?? "CONCERT").toUpperCase();
      if (activeTab === "FLASH" && !g.hasFlashSale) return false;
      if (activeTab !== "ALL" && activeTab !== "FLASH" && cat !== activeTab) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        g.primary.title,
        g.primary.venue.name,
        g.primary.venue.city,
        ...(g.primary.genres ?? []),
        ...g.formats,
        ...g.showtimes.map((s) => s.venue.name),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [hallFilteredGroups, activeTab, searchQuery]);

  const movieGroups = useMemo(
    () =>
      filteredGroups.filter(
        (g) => (g.primary.category ?? "CONCERT").toUpperCase() === "MOVIE"
      ),
    [filteredGroups]
  );

  const liveEventGroups = useMemo(
    () =>
      filteredGroups.filter(
        (g) => (g.primary.category ?? "CONCERT").toUpperCase() !== "MOVIE"
      ),
    [filteredGroups]
  );

  function openTitlePage(group: CatalogGroup) {
    router.push(`/title/${group.primary.id}`);
  }

  return (
    <div className="min-h-screen w-full">
      {/* Full-Bleed 3D Theatrical Spotlight Stage */}
      {eventsQuery.isLoading ? (
        <div className="skeleton-pulse h-[580px] w-full border-b border-white/[0.06]" />
      ) : (
        featuredGroups.length > 0 && (
          <SpotlightHero
            featured={featuredGroups}
            engineOnline={healthQuery.isSuccess}
            hallCount={cinemaHalls.length}
            onOpenGroup={openTitlePage}
            onWatchTrailer={(key, title) => setActiveTrailer({ key, title })}
          />
        )
      )}

      {/* Wide-Screen Cinema Lobby Body */}
      <div className="mx-auto max-w-[1440px] px-6 pb-16 pt-8 lg:px-10">
        {/* Control Strip: Category Pills + Live Search */}
        <div
          className="flex flex-col justify-between gap-4 border-b pb-5 lg:flex-row lg:items-center"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? "text-[#0B0E14]"
                      : "text-[#94A3B8] hover:text-[#F1F5F9]"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="boxoffice-active-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[#E5A93C] shadow-[0_6px_18px_-6px_rgba(229,169,60,0.65)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movies, halls, formats..."
                className="w-full rounded-full border border-white/[0.09] bg-[#131823]/90 py-2 pl-9 pr-8 text-xs text-[#F1F5F9] placeholder-[#64748B] outline-none transition-colors focus:border-[#E5A93C]/55"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F1F5F9]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Error State */}
        {eventsQuery.isError && (
          <div className="mt-6 rounded-[8px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-5 text-sm text-[#FCA5A5]">
            Could not load live catalog from FastAPI. Ensure Docker Compose is
            running on http://localhost:8000.
          </div>
        )}

        {/* Loading Skeleton Curtain */}
        {eventsQuery.isLoading && (
          <div className="mt-8 flex h-[480px] gap-2.5">
            <div className="skeleton-pulse flex-[3.5] rounded-[14px]" />
            <div className="skeleton-pulse hidden flex-1 rounded-[14px] lg:block" />
            <div className="skeleton-pulse hidden flex-1 rounded-[14px] lg:block" />
            <div className="skeleton-pulse hidden flex-1 rounded-[14px] lg:block" />
          </div>
        )}

        {/* Empty State */}
        {!eventsQuery.isLoading && filteredGroups.length === 0 && (
          <div
            className="mt-10 rounded-[12px] border p-12 text-center"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <Ticket className="mx-auto h-6 w-6 text-[#64748B]" strokeWidth={1.5} />
            <h2 className="font-display mt-3 text-base font-medium text-[#F1F5F9]">
              No matching shows or movies
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Try clearing your search or switching back to all cinema halls.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTab("ALL");
                setSelectedHallId("ALL");
                setSearchQuery("");
              }}
              className="mt-4 rounded-full bg-[#E5A93C] px-4 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#F0BA58]"
            >
              Reset filters
            </button>
          </div>
        )}

        {/* Section 1: Now Playing Cinema Lobby (Curtain <-> Playbill Hybrid) */}
        {movieGroups.length > 0 && (
          <section className="mt-8">
            <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
              <div>
                <div className="flex items-center gap-2 font-telemetry text-[11px] text-[#E5A93C]">
                  <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>
                    Now playing · {movieGroups.length} titles across{" "}
                    {cinemaHalls.length} auditoriums
                  </span>
                </div>
                <h2 className="font-plate mt-1 text-3xl text-[#F8FAFC] sm:text-4xl">
                  {lobbyView === "CURTAIN"
                    ? "The Cinema Lobby"
                    : "Grand Marquee Playbill"}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {cinemaHalls.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 hidden items-center gap-1 font-telemetry text-[10px] text-[#64748B] xl:inline-flex">
                      <Building2 className="h-3 w-3" strokeWidth={1.5} />
                      HALL:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedHallId("ALL")}
                      className={`rounded-full border px-2.5 py-1 font-telemetry text-[11px] transition-colors ${
                        selectedHallId === "ALL"
                          ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                          : "border-white/[0.08] bg-[#131823]/70 text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                      }`}
                    >
                      All halls
                    </button>
                    {cinemaHalls.map((hall) => {
                      const active = selectedHallId === hall.id;
                      return (
                        <button
                          key={hall.id}
                          type="button"
                          onClick={() => setSelectedHallId(hall.id)}
                          className={`rounded-full border px-2.5 py-1 font-telemetry text-[11px] transition-colors ${
                            active
                              ? "border-[#E5A93C]/50 bg-[#E5A93C]/15 text-[#E5A93C]"
                              : "border-white/[0.08] bg-[#131823]/70 text-[#94A3B8] hover:border-white/20 hover:text-[#F1F5F9]"
                          }`}
                        >
                          {shortHallLabel(hall.name)}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#131823]/90 p-1">
                  <button
                    type="button"
                    onClick={() => setLobbyView("CURTAIN")}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      lobbyView === "CURTAIN"
                        ? "text-[#F8FAFC]"
                        : "text-[#94A3B8] hover:text-[#F1F5F9]"
                    }`}
                  >
                    {lobbyView === "CURTAIN" && (
                      <motion.span
                        layoutId="lobby-view-pill"
                        transition={{ type: "spring", stiffness: 450, damping: 34 }}
                        className="absolute inset-0 rounded-full border border-[#E5A93C]/35 bg-[#1F293D]"
                      />
                    )}
                    <Columns3 className="relative z-10 h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                    <span className="relative z-10">Lobby Curtain</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLobbyView("PLAYBILL")}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      lobbyView === "PLAYBILL"
                        ? "text-[#F8FAFC]"
                        : "text-[#94A3B8] hover:text-[#F1F5F9]"
                    }`}
                  >
                    {lobbyView === "PLAYBILL" && (
                      <motion.span
                        layoutId="lobby-view-pill"
                        transition={{ type: "spring", stiffness: 450, damping: 34 }}
                        className="absolute inset-0 rounded-full border border-[#E5A93C]/35 bg-[#1F293D]"
                      />
                    )}
                    <ListVideo className="relative z-10 h-3.5 w-3.5 text-[#E5A93C]" strokeWidth={1.5} />
                    <span className="relative z-10">Showtime Board</span>
                  </button>
                </div>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {lobbyView === "CURTAIN" ? (
                <motion.div
                  key={`curtain-${selectedHallId}-${activeTab}-${searchQuery}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EASE_CINEMA }}
                >
                  <CinemaCurtain
                    groups={movieGroups}
                    onOpenGroup={openTitlePage}
                    onWatchTrailer={(key, title) => setActiveTrailer({ key, title })}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key={`playbill-${selectedHallId}-${activeTab}-${searchQuery}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EASE_CINEMA }}
                >
                  <MarqueePlaybill
                    groups={movieGroups}
                    onOpenGroup={openTitlePage}
                    onWatchTrailer={(key, title) => setActiveTrailer({ key, title })}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )}

        {/* Section 2: Live Concerts & Arena Headliners */}
        {liveEventGroups.length > 0 && (
          <section className="mt-14">
            <div className="mb-5 flex items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 font-telemetry text-[11px] text-[#E5A93C]">
                  <Radio className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Live arena tours · Proscenium stage</span>
                </div>
                <h2 className="font-plate mt-1 text-3xl text-[#F8FAFC]">
                  Concerts & Special Engagements
                </h2>
              </div>
              <span className="font-telemetry hidden text-xs text-[#64748B] sm:inline">
                Logeon Grand Arena · 250-seat live chart
              </span>
            </div>

            <div className="space-y-4">
              {liveEventGroups.map((group) => {
                const ev = group.primary;
                return (
                  <motion.div
                    key={group.key}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.25, ease: EASE_CINEMA }}
                    onClick={() => openTitlePage(group)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openTitlePage(group);
                      }
                    }}
                    className="group/arena relative overflow-hidden rounded-[14px] border border-white/[0.08] bg-[#111622] p-6 transition-colors duration-300 hover:border-[#E5A93C]/45 sm:p-8"
                  >
                    <svg
                      viewBox="0 0 1200 280"
                      className="pointer-events-none absolute inset-0 h-full w-full opacity-55 transition-opacity duration-500 group-hover/arena:opacity-80"
                      aria-hidden="true"
                    >
                      <defs>
                        <radialGradient id={`arenaWash-${ev.id}`} cx="80%" cy="30%" r="65%">
                          <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.22" />
                          <stop offset="55%" stopColor="#E5A93C" stopOpacity="0.04" />
                          <stop offset="100%" stopColor="#0B0E14" stopOpacity="0" />
                        </radialGradient>
                      </defs>
                      <rect width="1200" height="280" fill={`url(#arenaWash-${ev.id})`} />
                      <path
                        d="M 520 275 Q 880 70 1190 275"
                        fill="none"
                        stroke="rgba(229,169,60,0.35)"
                        strokeWidth="1.2"
                      />
                      <path
                        d="M 620 275 Q 880 135 1140 275"
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="1"
                      />
                    </svg>

                    <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
                      <div className="max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2 font-telemetry text-[11px]">
                          <span className="rounded-full border border-[#E5A93C]/40 bg-[#E5A93C]/10 px-2.5 py-0.5 text-[#E5A93C]">
                            Headliner tour
                          </span>
                          {group.hasFlashSale && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/35 bg-[#10B981]/10 px-2.5 py-0.5 text-[#10B981]">
                              <Radio className="h-3 w-3 animate-pulse" strokeWidth={1.5} />
                              Flash-sale queue active
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                            <MapPin className="h-3 w-3 text-[#64748B]" strokeWidth={1.5} />
                            {ev.venue.name}, {ev.venue.city}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                            <Calendar className="h-3 w-3 text-[#64748B]" strokeWidth={1.5} />
                            {formatShortDay(ev.starts_at)}
                          </span>
                        </div>

                        <h3 className="font-plate mt-2.5 text-3xl text-[#F8FAFC] transition-colors group-hover/arena:text-[#E5A93C] sm:text-4xl">
                          {ev.title}
                        </h3>
                        <p className="mt-2 line-clamp-2 text-sm text-[#94A3B8]">
                          {ev.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="inline-flex items-center gap-2 rounded-[7px] bg-[#E5A93C] px-5 py-3 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.55)] transition-colors group-hover/arena:bg-[#F0BA58]">
                          Explore arena seats
                          <ArrowRight className="h-4 w-4" strokeWidth={2} />
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>
        )}

        <footer
          className="mt-16 flex flex-wrap items-center justify-between gap-2 border-t pt-6 font-telemetry text-[11px] text-[#64748B]"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <span>
            Logeon · Two-phase Redis Lua + PostgreSQL ACID ticketing engine
          </span>
          <div className="flex items-center gap-3"><span>Film metadata & artwork powered by TMDB API</span><span className="text-white/15">·</span><button type="button" onClick={() => router.push("/organizer")} className="text-[#64748B] transition-colors hover:text-[#CBD5E1]">Staff portal</button></div>
        </footer>
      </div>

      {/* Animated YouTube Trailer Modal */}
      <TrailerModal
        trailerKey={activeTrailer?.key ?? null}
        title={activeTrailer?.title ?? ""}
        onClose={() => setActiveTrailer(null)}
      />
    </div>
  );
}