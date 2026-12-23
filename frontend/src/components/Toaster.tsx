"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

import { ToastVariant, useToastStore } from "@/store/toastStore";

const EASE_CRISP: [number, number, number, number] = [0.16, 1, 0.3, 1];

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; iconColor: string; Icon: typeof Info }
> = {
  success: {
    border: "rgba(16, 185, 129, 0.35)",
    iconColor: "#10B981",
    Icon: CheckCircle2,
  },
  warning: {
    border: "rgba(245, 158, 11, 0.38)",
    iconColor: "#F59E0B",
    Icon: AlertCircle,
  },
  error: {
    border: "rgba(239, 68, 68, 0.38)",
    iconColor: "#EF4444",
    Icon: AlertCircle,
  },
  info: {
    border: "rgba(229, 169, 60, 0.35)",
    iconColor: "#E5A93C",
    Icon: Info,
  },
};

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.Icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2, ease: EASE_CRISP }}
              className="pointer-events-auto flex items-start gap-3 rounded-[6px] border px-4 py-3 backdrop-blur-md"
              style={{
                backgroundColor: "rgba(28, 35, 51, 0.94)",
                borderColor: style.border,
              }}
            >
              <Icon
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: style.iconColor }}
                strokeWidth={1.5}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#F1F5F9]">
                  {toast.title}
                </div>
                {toast.description && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#94A3B8]">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="shrink-0 rounded-[3px] p-0.5 text-[#64748B] transition-crisp hover:text-[#F1F5F9]"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}