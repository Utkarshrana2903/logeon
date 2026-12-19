"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { apiFetch, TokenResponse } from "@/lib/api";

export type UserRole = "CUSTOMER" | "ORGANIZER" | "ADMIN";

interface AuthState {
  accessToken: string | null;
  email: string | null;
  role: UserRole | null;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string, role?: UserRole) => Promise<void>;
  loginDemo: (persona: "fan" | "organizer") => Promise<void>;
  logout: () => void;
}

function decodeJwtRole(token: string): UserRole {
  try {
    const payloadSegment = token.split(".")[1];
    const json = atob(payloadSegment.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = JSON.parse(json) as { role?: string };
    if (parsed.role === "ORGANIZER" || parsed.role === "ADMIN") {
      return parsed.role;
    }
  } catch {
    // default fallback
  }
  return "CUSTOMER";
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      email: null,
      role: null,
      isAuthModalOpen: false,

      openAuthModal: () => set({ isAuthModalOpen: true }),
      closeAuthModal: () => set({ isAuthModalOpen: false }),

      login: async (email: string, password: string) => {
        const data = await apiFetch<TokenResponse>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        set({
          accessToken: data.access_token,
          email,
          role: decodeJwtRole(data.access_token),
          isAuthModalOpen: false,
        });
      },

      register: async (
        email: string,
        fullName: string,
        password: string,
        role: UserRole = "CUSTOMER"
      ) => {
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email,
            full_name: fullName,
            password,
            role,
          }),
        });
        await get().login(email, password);
      },

      loginDemo: async (persona: "fan" | "organizer") => {
        if (persona === "organizer") {
          await get().login("organizer@logeon.dev", "Organizer123!");
        } else {
          await get().login("fan@logeon.dev", "Customer123!");
        }
      },

      logout: () => set({ accessToken: null, email: null, role: null }),
    }),
    {
      name: "logeon-auth-v1",
      partialize: (state) => ({
        accessToken: state.accessToken,
        email: state.email,
        role: state.role,
      }),
    }
  )
);