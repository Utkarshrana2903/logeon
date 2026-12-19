"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SavedBookingSummary {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  venueName: string;
  city: string;
  startsAt: string;
  seatCount: number;
  totalMinor: number;
  currency: string;
  createdAt: string;
}

interface BookingHistoryState {
  bookings: SavedBookingSummary[];
  addBooking: (entry: SavedBookingSummary) => void;
}

export const useBookingHistoryStore = create<BookingHistoryState>()(
  persist(
    (set) => ({
      bookings: [],
      addBooking: (entry) =>
        set((state) => ({
          bookings: [
            entry,
            ...state.bookings.filter((b) => b.bookingId !== entry.bookingId),
          ].slice(0, 20),
        })),
    }),
    {
      name: "logeon-bookings-v1",
    }
  )
);