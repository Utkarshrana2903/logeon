"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Lock, Mail, User, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { ApiError } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

const EASE_CINEMA: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function AuthModal() {
  const { isAuthModalOpen, closeAuthModal, login, register } = useAuthStore();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAuthModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAuthModalOpen, closeAuthModal]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password, "CUSTOMER");
      }
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isAuthModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={closeAuthModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 px-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.24, ease: EASE_CINEMA }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-[14px] border border-white/15 bg-[#101520] p-6 shadow-[0_32px_80px_rgba(0,0,0,0.85)]"
          >
            {/* Warm top accent hairline */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5A93C]/60 to-transparent" />

            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-telemetry text-[10px] uppercase tracking-[0.2em] text-[#E5A93C]">
                  Logeon Account
                </div>
                <h2 className="font-plate mt-1 text-3xl leading-tight text-[#F8FAFC]">
                  {mode === "login" ? "Welcome back" : "Create your account"}
                </h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  {mode === "login"
                    ? "Sign in to reserve seats, manage passes, and access box office features."
                    : "Register to lock seats in real time and download signed QR tickets."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAuthModal}
                className="rounded-full border border-white/10 p-1.5 text-[#94A3B8] transition-colors hover:border-white/25 hover:text-[#F8FAFC]"
                aria-label="Close sign in dialog"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
              {mode === "register" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                    Full name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                      strokeWidth={1.5}
                    />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-[7px] border border-white/10 bg-[#0B0E14] py-2.5 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#64748B] outline-none transition-colors focus:border-[#E5A93C]/65"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                    strokeWidth={1.5}
                  />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-[7px] border border-white/10 bg-[#0B0E14] py-2.5 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#64748B] outline-none transition-colors focus:border-[#E5A93C]/65"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                    strokeWidth={1.5}
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-[7px] border border-white/10 bg-[#0B0E14] py-2.5 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#64748B] outline-none transition-colors focus:border-[#E5A93C]/65"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-[7px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 w-full rounded-[7px] bg-[#E5A93C] px-4 py-2.5 text-sm font-semibold text-[#0B0E14] shadow-[0_10px_28px_-8px_rgba(229,169,60,0.55)] transition-colors hover:bg-[#F0BA58] disabled:opacity-50"
              >
                {submitting
                  ? "Signing in..."
                  : mode === "login"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>

            <div className="mt-5 border-t border-white/[0.07] pt-4 text-center text-xs text-[#94A3B8]">
              {mode === "login" ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                  }}
                  className="transition-colors hover:text-[#F8FAFC]"
                >
                  New to Logeon?{" "}
                  <span className="font-medium text-[#E5A93C]">Create an account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className="transition-colors hover:text-[#F8FAFC]"
                >
                  Already have an account?{" "}
                  <span className="font-medium text-[#E5A93C]">Sign in</span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}