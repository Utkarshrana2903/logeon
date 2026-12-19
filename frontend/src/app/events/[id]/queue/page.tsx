"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Lock, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { apiFetch, ApiError, EventItem, QueueStatus } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

export default function WaitingRoomPage() {
    const params = useParams<{ id: string }>();
    const eventId = params.id;
    const router = useRouter();
    const { accessToken, openAuthModal } = useAuthStore();

    const [joinError, setJoinError] = useState<string | null>(null);
    const [hasJoined, setHasJoined] = useState(false);
    const initialPositionRef = useRef<number | null>(null);

    const eventQuery = useQuery({
        queryKey: ["event", eventId],
        queryFn: () => apiFetch<EventItem>(`/events/${eventId}`),
        enabled: Boolean(eventId),
    });

    // Automatically join the Redis ZSET queue once authenticated
    useEffect(() => {
        if (!accessToken || !eventId || hasJoined) return;

        let cancelled = false;
        async function join() {
            setJoinError(null);
            try {
                const res = await apiFetch<QueueStatus>(
                    `/events/${eventId}/queue/join`,
                    { method: "POST" },
                    accessToken
                );
                if (!cancelled) {
                    if (res.position && initialPositionRef.current === null) {
                        initialPositionRef.current = res.position;
                    }
                    setHasJoined(true);
                }
            } catch (err) {
                if (!cancelled) {
                    setJoinError(err instanceof ApiError ? err.detail : "Could not join waiting room");
                }
            }
        }

        join();
        return () => {
            cancelled = true;
        };
    }, [accessToken, eventId, hasJoined]);

    const statusQuery = useQuery({
        queryKey: ["queue-status", eventId, accessToken],
        queryFn: () =>
            apiFetch<QueueStatus>(`/events/${eventId}/queue/status`, {}, accessToken),
        enabled: Boolean(accessToken && eventId && hasJoined),
        refetchInterval: (query) => {
            const data = query.state.data;
            return data?.status === "ADMITTED" ? false : 2000;
        },
    });

    const statusData = statusQuery.data;

    useEffect(() => {
        if (statusData?.position && initialPositionRef.current === null) {
            initialPositionRef.current = statusData.position;
        }
    }, [statusData?.position]);

    // Auto-redirect to seat map 1.2s after admission token is granted
    useEffect(() => {
        if (statusData?.status !== "ADMITTED") return;
        const timer = setTimeout(() => {
            router.push(`/events/${eventId}`);
        }, 1200);
        return () => clearTimeout(timer);
    }, [statusData?.status, eventId, router]);

    const progressPct = (() => {
        if (statusData?.status === "ADMITTED") return 100;
        if (!statusData?.position) return 12;
        const start = Math.max(initialPositionRef.current ?? statusData.position, 1);
        const moved = Math.max(0, start - statusData.position);
        return Math.min(95, Math.max(15, Math.round(((moved + 1) / (start + 1)) * 100)));
    })();

    return (
        <div className="mx-auto max-w-2xl px-6 py-12">
            <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] transition-crisp hover:text-[#F1F5F9]"
            >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Back to events
            </Link>

            <div
                className="mt-6 rounded-[8px] border p-8"
                style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                }}
            >
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <span className="font-telemetry text-xs text-[#E5A93C]">
                            Flash-sale waiting room
                        </span>
                        <h1 className="font-display mt-1 text-2xl font-semibold text-[#F1F5F9]">
                            {eventQuery.data?.title ?? "Loading event..."}
                        </h1>
                        {eventQuery.data && (
                            <p className="mt-1 text-xs text-[#94A3B8]">
                                {eventQuery.data.venue.name}, {eventQuery.data.venue.city}
                            </p>
                        )}
                    </div>
                </div>

                <div
                    className="my-6 border-t"
                    style={{ borderColor: "var(--border-hairline)" }}
                />

                {!accessToken ? (
                    <div className="space-y-4">
                        <div className="flex items-center gap-2.5 text-sm text-[#94A3B8]">
                            <Lock className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                            Sign in to claim your first-in, first-out spot in the Redis queue.
                        </div>
                        <button
                            type="button"
                            onClick={openAuthModal}
                            className="rounded-[4px] bg-[#F1F5F9] px-4 py-2 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-white"
                        >
                            Sign in to join queue
                        </button>
                    </div>
                ) : joinError ? (
                    <div className="rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 p-4 text-sm text-[#FCA5A5]">
                        {joinError}
                    </div>
                ) : statusData?.status === "ADMITTED" ? (
                    <div className="space-y-5">
                        <div className="flex items-center gap-2.5 text-[#10B981]">
                            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
                            <span className="font-display text-lg font-semibold">
                                Admitted to seat map
                            </span>
                        </div>

                        <div
                            className="rounded-[4px] border p-4 font-telemetry text-xs"
                            style={{
                                backgroundColor: "var(--bg-canvas)",
                                borderColor: "var(--border-hairline)",
                            }}
                        >
                            <div className="text-[#64748B]">Admission token (15 min TTL)</div>
                            <div className="mt-1 truncate text-[#10B981]">
                                {statusData.admission_token}
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                            <span className="text-xs text-[#94A3B8]">
                                Redirecting to the live arena...
                            </span>
                            <Link
                                href={`/events/${eventId}`}
                                className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#10B981] px-4 py-2 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-[#34D399]"
                            >
                                Enter arena now
                                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                            </Link>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {/* Telemetry Strip */}
                        <div className="grid grid-cols-3 gap-3">
                            <div
                                className="rounded-[4px] border p-4"
                                style={{
                                    backgroundColor: "var(--bg-canvas)",
                                    borderColor: "var(--border-hairline)",
                                }}
                            >
                                <div className="text-xs text-[#64748B]">Queue rank</div>
                                <div className="font-telemetry mt-1 text-2xl font-semibold text-[#F1F5F9]">
                                    {statusData?.position ? `#${statusData.position}` : "--"}
                                </div>
                            </div>

                            <div
                                className="rounded-[4px] border p-4"
                                style={{
                                    backgroundColor: "var(--bg-canvas)",
                                    borderColor: "var(--border-hairline)",
                                }}
                            >
                                <div className="flex items-center gap-1 text-xs text-[#64748B]">
                                    <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    In queue
                                </div>
                                <div className="font-telemetry mt-1 text-2xl font-semibold text-[#F1F5F9]">
                                    {statusData?.queue_size ?? "--"}
                                </div>
                            </div>

                            <div
                                className="rounded-[4px] border p-4"
                                style={{
                                    backgroundColor: "var(--bg-canvas)",
                                    borderColor: "var(--border-hairline)",
                                }}
                            >
                                <div className="flex items-center gap-1 text-xs text-[#64748B]">
                                    <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    Est. wait
                                </div>
                                <div className="font-telemetry mt-1 text-2xl font-semibold text-[#E5A93C]">
                                    {statusData ? `${statusData.estimated_wait_seconds}s` : "--"}
                                </div>
                            </div>
                        </div>

                        {/* Linear Progress Bar */}
                        <div>
                            <div className="mb-2 flex items-center justify-between font-telemetry text-xs text-[#94A3B8]">
                                <span>FIFO admission progress</span>
                                <span>{progressPct}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#0B0E14]">
                                <div
                                    className="h-full bg-[#E5A93C] transition-all duration-500 ease-out"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>

                        <div className="flex flex-col justify-between gap-3 border-t border-white/10 pt-4 text-xs text-[#64748B] sm:flex-row sm:items-center">
                            <span className="font-telemetry">
                                Redis ZSET queue · Celery Beat admits batches every 5s
                            </span>
                            <Link
                                href={`/events/${eventId}`}
                                className="text-[#94A3B8] transition-crisp hover:text-[#F1F5F9]"
                            >
                                Preview seat map
                            </Link>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}