"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  apiFetch,
  registerTokenRefreshHandler,
  TokenResponse,
  UserProfile,
} from "@/lib/api";

export type UserRole = "CUSTOMER" | "ORGANIZER" | "ADMIN";

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  email: string | null;
  fullName: string | null;
  role: UserRole | null;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    fullName: string,
    password: string,
    role?: UserRole
  ) => Promise<void>;
  fetchProfile: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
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

export function fallbackNameFromEmail(email: string | null): string {
  if (!email) return "Guest";
  const prefix = email.split("@")[0]?.trim() || "Member";
  return prefix.charAt(0).toUpperCase() + prefix.slice(1);
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      email: null,
      fullName: null,
      role: null,
      isAuthModalOpen: false,

      openAuthModal: () => set({ isAuthModalOpen: true }),
      closeAuthModal: () => set({ isAuthModalOpen: false }),

      login: async (email: string, password: string) => {
        const normalizedEmail = email.trim().toLowerCase();
        const data = await apiFetch<TokenResponse>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: normalizedEmail, password }),
        });

        let resolvedName = fallbackNameFromEmail(normalizedEmail);
        let resolvedRole = decodeJwtRole(data.access_token);

        try {
          const me = await apiFetch<UserProfile>("/auth/me", {}, data.access_token);
          if (me.full_name?.trim()) {
            resolvedName = me.full_name.trim();
          }
          if (me.role === "ORGANIZER" || me.role === "ADMIN" || me.role === "CUSTOMER") {
            resolvedRole = me.role;
          }
        } catch {
          // keep fallback display name
        }

        set({
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
          email: normalizedEmail,
          fullName: resolvedName,
          role: resolvedRole,
          isAuthModalOpen: false,
        });
      },

      register: async (
        email: string,
        fullName: string,
        password: string,
        role: UserRole = "CUSTOMER"
      ) => {
        const normalizedEmail = email.trim().toLowerCase();
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: normalizedEmail,
            full_name: fullName.trim(),
            password,
            role,
          }),
        });
        await get().login(normalizedEmail, password);
      },

      fetchProfile: async () => {
        const token = get().accessToken;
        if (!token) return;
        try {
          const me = await apiFetch<UserProfile>("/auth/me", {}, token);
          set((state) => ({
            email: me.email || state.email,
            fullName: me.full_name?.trim() || fallbackNameFromEmail(me.email || state.email),
            role:
              me.role === "ORGANIZER" || me.role === "ADMIN" || me.role === "CUSTOMER"
                ? me.role
                : state.role,
          }));
        } catch {
          // handled silently by token refresh if expired
        }
      },

      refreshSession: async () => {
        const currentRefresh = get().refreshToken;
        if (!currentRefresh) {
          set({
            accessToken: null,
            refreshToken: null,
            email: null,
            fullName: null,
            role: null,
            isAuthModalOpen: true,
          });
          return null;
        }

        try {
          const data = await apiFetch<TokenResponse>("/auth/refresh", {
            method: "POST",
            body: JSON.stringify({ refresh_token: currentRefresh }),
          });
          set({
            accessToken: data.access_token,
            refreshToken: data.refresh_token,
            role: decodeJwtRole(data.access_token),
          });
          return data.access_token;
        } catch {
          set({
            accessToken: null,
            refreshToken: null,
            email: null,
            fullName: null,
            role: null,
            isAuthModalOpen: true,
          });
          return null;
        }
      },

      logout: () =>
        set({
          accessToken: null,
          refreshToken: null,
          email: null,
          fullName: null,
          role: null,
        }),
    }),
    {
      name: "logeon-auth-v1",
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        email: state.email,
        fullName: state.fullName,
        role: state.role,
      }),
    }
  )
);

registerTokenRefreshHandler(() => useAuthStore.getState().refreshSession());