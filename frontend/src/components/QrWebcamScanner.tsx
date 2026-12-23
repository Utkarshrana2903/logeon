"use client";

import { Camera, CameraOff, Upload } from "lucide-react";
import { ChangeEvent, useEffect, useId, useRef, useState } from "react";

interface QrWebcamScannerProps {
  onDecoded: (decodedText: string) => void;
  disabled?: boolean;
}

export function QrWebcamScanner({
  onDecoded,
  disabled = false,
}: QrWebcamScannerProps) {
  const rawId = useId();
  const regionId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const fileRegionId = `${regionId}-file`;

  const [cameraOn, setCameraOn] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const onDecodedRef = useRef(onDecoded);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onDecodedRef.current = onDecoded;
  }, [onDecoded]);

  useEffect(() => {
    if (!cameraOn) return;

    let cancelled = false;
    let instance: import("html5-qrcode").Html5Qrcode | null = null;

    async function startScanner() {
      try {
        setStatusMsg("Requesting camera access...");
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        instance = new Html5Qrcode(regionId);
        await instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 210, height: 210 } },
          (decodedText) => {
            const now = Date.now();
            if (
              decodedText === lastScanRef.current.text &&
              now - lastScanRef.current.at < 3500
            ) {
              return;
            }
            lastScanRef.current = { text: decodedText, at: now };
            onDecodedRef.current(decodedText);
          },
          () => {
            // ignore per-frame decode misses
          }
        );

        if (!cancelled) {
          setStatusMsg("Camera active — hold a Logeon QR pass in frame");
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error
              ? err.message
              : "Camera unavailable or permission denied.";
          setStatusMsg(`Camera error: ${msg}`);
          setCameraOn(false);
        }
      }
    }

    startScanner();

    return () => {
      cancelled = true;
      if (instance) {
        const ref = instance;
        const stopPromise = ref.isScanning
          ? ref.stop().catch(() => undefined)
          : Promise.resolve();
        stopPromise.finally(() => {
          try {
            ref.clear();
          } catch {
            // ignore unmount clear errors
          }
        });
      }
    };
  }, [cameraOn, regionId]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      setStatusMsg("Decoding QR image...");
      const { Html5Qrcode } = await import("html5-qrcode");
      const fileScanner = new Html5Qrcode(fileRegionId);
      try {
        const decoded = await fileScanner.scanFile(file, false);
        setStatusMsg("QR image decoded.");
        onDecodedRef.current(decoded);
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // ignore cleanup errors
        }
      }
    } catch {
      setStatusMsg("No readable Logeon QR code found in that image.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setStatusMsg(null);
            setCameraOn((prev) => !prev);
          }}
          className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-xs font-medium transition-crisp disabled:opacity-40 ${
            cameraOn
              ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5] hover:bg-[#EF4444]/20"
              : "border-[#E5A93C]/40 bg-[#E5A93C]/10 text-[#E5A93C] hover:bg-[#E5A93C]/20"
          }`}
        >
          {cameraOn ? (
            <>
              <CameraOff className="h-3.5 w-3.5" strokeWidth={1.5} />
              Stop webcam
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
              Scan with webcam
            </>
          )}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/15 bg-[#1C2333] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] transition-crisp hover:border-white/25 hover:bg-white/10 disabled:opacity-40"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
          Scan QR image
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
      </div>

      {/* Hidden container used exclusively for file decoding */}
      <div id={fileRegionId} className="hidden" />

      {cameraOn && (
        <div
          className="overflow-hidden rounded-[6px] border bg-[#0B0E14] p-2"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div id={regionId} className="w-full" />
        </div>
      )}

      {statusMsg && (
        <p className="font-telemetry text-[11px] text-[#94A3B8]">{statusMsg}</p>
      )}
    </div>
  );
}