"use client";

import { X } from "lucide-react";
import { FormEvent, useState } from "react";

import { ApiError } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

export function AuthModal() {
  const { isAuthModalOpen, closeAuthModal, login, register, loginDemo } = useAuthStore();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isAuthModalOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), fullName.trim(), password, "CUSTOMER");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemo(persona: "fan" | "organizer") {
    setError(null);
    setSubmitting(true);
    try {
      await loginDemo(persona);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Demo sign-in failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
      <div
        className="w-full max-w-md rounded-[8px] border p-6"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-strong)",
        }}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
              {mode === "login" ? "Sign in to Logeon" : "Create a Logeon account"}
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Use a demo persona or your own credentials.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="rounded-[4px] p-1 text-[#94A3B8] transition-crisp hover:bg-white/5 hover:text-[#F1F5F9]"
            aria-label="Close sign in dialog"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDemo("fan")}
            className="rounded-[4px] border border-white/10 bg-[#131823] px-3 py-2 text-xs font-medium text-[#F1F5F9] transition-crisp hover:border-white/20 hover:bg-white/5 disabled:opacity-50"
          >
            Demo fan
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDemo("organizer")}
            className="rounded-[4px] border border-white/10 bg-[#131823] px-3 py-2 text-xs font-medium text-[#E5A93C] transition-crisp hover:border-[#E5A93C]/40 hover:bg-[#E5A93C]/10 disabled:opacity-50"
          >
            Demo organizer
          </button>
        </div>

        <div className="my-5 border-t border-white/10" />

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <div>
              <label className="mb-1 block text-xs text-[#94A3B8]">Full name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-[4px] border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E5A93C] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-[#94A3B8]">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@logeon.dev"
              className="w-full rounded-[4px] border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E5A93C] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#94A3B8]">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-[4px] border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E5A93C] focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-[4px] bg-[#F1F5F9] px-4 py-2 text-sm font-medium text-[#0B0E14] transition-crisp hover:bg-white disabled:opacity-50"
          >
            {submitting
              ? "Working..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <div className="mt-4 text-center text-xs text-[#94A3B8]">
          {mode === "login" ? (
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className="transition-crisp hover:text-[#F1F5F9]"
            >
              Need an account? Create one
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className="transition-crisp hover:text-[#F1F5F9]"
            >
              Already have an account? Sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}