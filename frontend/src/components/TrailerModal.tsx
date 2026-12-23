"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Film, X } from "lucide-react";
import { useEffect } from "react";

interface TrailerModalProps {
  trailerKey: string | null;
  title: string;
  onClose: () => void;
}

const EASE_CRISP: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function TrailerModal({ trailerKey, title, onClose }: TrailerModalProps) {
  useEffect(() => {
    if (!trailerKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trailerKey, onClose]);

  return (
    <AnimatePresence>
      {trailerKey && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.24, ease: EASE_CRISP }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl overflow-hidden rounded-[8px] border"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
            }}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-3.5"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div className="flex items-center gap-2.5">
                <Film className="h-4 w-4 text-[#E5A93C]" strokeWidth={1.5} />
                <span className="font-display text-sm font-semibold text-[#F1F5F9]">
                  {title} — Official trailer
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="rounded-[4px] border border-white/10 p-1.5 text-[#94A3B8] transition-crisp hover:border-white/20 hover:text-[#F1F5F9]"
                aria-label="Close trailer"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="aspect-video w-full bg-[#0B0E14]">
              <iframe
                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`}
                title={`${title} Trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}