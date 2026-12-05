"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, FlipHorizontal2, ImagePlus, Zap, ZapOff, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/scan/browser";

type Facing = "environment" | "user";
type Problem = "denied" | "unsupported" | "notfound" | "busy" | "insecure" | "other";
type State = { kind: "idle" } | { kind: "starting" } | { kind: "live" } | { kind: "paused" } | { kind: "error"; problem: Problem };

const PROBLEMS: Record<Problem, { title: string; body: string }> = {
  denied: {
    title: "Camera access is blocked",
    body: "Allow the camera for this site in your browser's address bar or settings, then try again. You can also choose photos from your device below.",
  },
  insecure: { title: "The camera needs a secure connection", body: "Open Card.io over https:// to use the camera. You can still choose photos from your device." },
  unsupported: { title: "This browser can't open the camera here", body: "Use the button below to take a photo with your device's camera app, or choose photos from your device." },
  notfound: { title: "No camera found", body: "Connect a camera, or choose photos from your device instead." },
  busy: { title: "The camera is in use", body: "Another app or tab is using it. Close that and try again, or choose photos from your device." },
  other: { title: "The camera couldn't start", body: "Try again, or choose photos from your device." },
};

function classify(e: unknown): Problem {
  const name = (e as DOMException | undefined)?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "notfound";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "busy";
  return "other";
}

type TorchCaps = MediaTrackCapabilities & { torch?: boolean };

/**
 * A live camera with capture. Nothing starts until the student presses "Turn on camera", a red "Camera on"
 * indicator shows while it runs, and every track is stopped when the scanner closes, the tab is hidden, the
 * page is left or the component unmounts. Controls only appear when the device supports them.
 */
export function CameraCapture({
  onCapture,
  onFiles,
  pageCount,
  maxPages,
}: {
  onCapture: (blob: Blob) => void;
  onFiles: (files: File[]) => void;
  pageCount: number;
  maxPages: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [facing, setFacing] = useState<Facing>("environment");
  const [cameras, setCameras] = useState(0);
  const [torch, setTorch] = useState<"none" | "off" | "on">("none");
  const [flash, setFlash] = useState(false);
  const live = state.kind === "live";
  const full = pageCount >= maxPages;

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorch("none");
  }, []);

  const start = useCallback(
    async (want: Facing) => {
      stop();
      if (!window.isSecureContext) return setState({ kind: "error", problem: "insecure" });
      if (!navigator.mediaDevices?.getUserMedia) return setState({ kind: "error", problem: "unsupported" });
      setState({ kind: "starting" });
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: want }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        // The component may have closed while the permission prompt was open.
        if (!videoRef.current) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        const v = videoRef.current;
        v.srcObject = stream;
        await v.play().catch(() => {});
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as TorchCaps;
        setTorch(caps.torch ? "off" : "none");
        // Device labels and counts are only available after permission has been granted.
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setCameras(devices.filter((d) => d.kind === "videoinput").length);
        setFacing(want);
        setState({ kind: "live" });
      } catch (e) {
        stop();
        setState({ kind: "error", problem: classify(e) });
      }
    },
    [stop],
  );

  // Release the camera whenever the scanner goes away: unmount, a hidden tab, or leaving the page.
  useEffect(() => {
    const release = () => {
      stop();
      setState((s) => (s.kind === "live" || s.kind === "starting" ? { kind: "paused" } : s));
    };
    const onVisibility = () => document.visibilityState === "hidden" && release();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", release);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", release);
      stop();
    };
  }, [stop]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = torch !== "on";
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next ? "on" : "off");
    } catch {
      setTorch("none");
    }
  }

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth || full) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob(
      (b) => {
        if (!b) return;
        setFlash(true);
        setTimeout(() => setFlash(false), 120);
        onCapture(b);
      },
      "image/jpeg",
      0.92,
    );
  }

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) onFiles(files);
  };

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-line-strong bg-neutral-950">
        {/* The preview keeps a phone-friendly shape; the video is letterboxed inside it. */}
        <div className="relative mx-auto aspect-[3/4] max-h-[70dvh] w-full sm:aspect-[4/3]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            aria-label="Camera preview"
            className={`h-full w-full object-contain ${facing === "user" ? "-scale-x-100" : ""} ${live ? "" : "invisible"}`}
          />
          {flash && <div className="absolute inset-0 bg-white/70" aria-hidden />}

          {live && (
            <p role="status" className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-sm font-medium text-white">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden /> Camera on
            </p>
          )}

          {!live && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
              {state.kind === "error" ? <VideoOff className="h-8 w-8 opacity-80" aria-hidden /> : <Camera className="h-8 w-8 opacity-80" aria-hidden />}
              {state.kind === "idle" && (
                <>
                  <p className="max-w-xs text-sm text-white/90">Card.io only turns on the camera when you press the button. Photos stay on your device until you read them.</p>
                  <Button onClick={() => start("environment")}>Turn on camera</Button>
                </>
              )}
              {state.kind === "starting" && (
                <p role="status" className="text-sm text-white/90">
                  Waiting for camera permission…
                </p>
              )}
              {state.kind === "paused" && (
                <>
                  <p role="status" className="text-sm text-white/90">Camera turned off.</p>
                  <Button onClick={() => start(facing)}>Turn camera back on</Button>
                </>
              )}
              {state.kind === "error" && (
                <div role="alert" className="flex flex-col items-center gap-3">
                  <p className="text-base font-semibold">{PROBLEMS[state.problem].title}</p>
                  <p className="max-w-xs text-sm text-white/85">{PROBLEMS[state.problem].body}</p>
                  {state.problem !== "insecure" && state.problem !== "unsupported" && state.problem !== "notfound" && <Button onClick={() => start(facing)}>Try again</Button>}
                </div>
              )}
            </div>
          )}
        </div>

        {live && (
          <div className="flex items-center justify-between gap-2 bg-black/80 px-3 py-3">
            <div className="flex min-w-24 items-center gap-1">
              {torch !== "none" && (
                <Button variant="ghost" size="icon" onClick={toggleTorch} aria-pressed={torch === "on"} aria-label="Flashlight" className="text-white hover:bg-white/15 hover:text-white">
                  {torch === "on" ? <Zap className="h-5 w-5" aria-hidden /> : <ZapOff className="h-5 w-5" aria-hidden />}
                </Button>
              )}
            </div>
            <button
              type="button"
              onClick={capture}
              disabled={full}
              aria-label={full ? `Page limit reached (${maxPages})` : `Take photo of page ${pageCount + 1}`}
              className="grid h-16 w-16 place-items-center rounded-full border-4 border-white bg-white/15 transition-colors hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:opacity-40"
            >
              <span className="h-11 w-11 rounded-full bg-white" aria-hidden />
            </button>
            <div className="flex min-w-24 items-center justify-end gap-1">
              {cameras > 1 && (
                <Button variant="ghost" size="icon" onClick={() => start(facing === "environment" ? "user" : "environment")} aria-label={facing === "environment" ? "Switch to front camera" : "Switch to rear camera"} className="text-white hover:bg-white/15 hover:text-white">
                  <FlipHorizontal2 className="h-5 w-5" aria-hidden />
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => { stop(); setState({ kind: "paused" }); }} className="text-white hover:bg-white/15 hover:text-white">
                Turn off
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink shadow-xs hover:border-faint hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
          <ImagePlus className="h-4 w-4" aria-hidden />
          Choose photos
          <input type="file" accept={ACCEPTED_IMAGE_TYPES.join(",")} multiple onChange={pick} disabled={full} className="sr-only" />
        </label>
        {/* On phones this opens the camera app itself, which works even where the in-page camera doesn't. */}
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink shadow-xs hover:border-faint hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
          <Camera className="h-4 w-4" aria-hidden />
          Use camera app
          <input type="file" accept="image/*" capture="environment" onChange={pick} disabled={full} className="sr-only" />
        </label>
        <p className="text-sm text-muted">
          {pageCount} of {maxPages} pages
        </p>
      </div>

    </div>
  );
}
