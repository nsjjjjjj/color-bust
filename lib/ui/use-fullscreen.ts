"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type NavWithStandalone = Navigator & {
  standalone?: boolean;
};

export interface FullscreenState {
  readonly available: boolean;
  readonly active: boolean;
  readonly iosHint: boolean;
  readonly hintOpen: boolean;
  readonly toggle: () => Promise<void>;
  readonly closeHint: () => void;
}

type FullscreenMode = "none" | "native" | "active" | "ios-hint";

function isTouchPhone(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const hasTouch = coarse || navigator.maxTouchPoints > 0;
  return hasTouch && Math.min(window.innerWidth, window.innerHeight) <= 600;
}

function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator as NavWithStandalone).standalone === true) return true;
  if (typeof window.matchMedia !== "function") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches
    || window.matchMedia("(display-mode: fullscreen)").matches
  );
}

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as FullscreenDoc;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function canUseNativeFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

function isIPhoneDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPod/i.test(navigator.userAgent);
}

function readMode(): FullscreenMode {
  if (!isTouchPhone()) return "none";
  if (getFullscreenElement()) return "active";
  if (isInstalledApp()) return "none";
  if (canUseNativeFullscreen()) return "native";
  if (isIPhoneDevice()) return "ios-hint";
  return "none";
}

function getServerMode(): FullscreenMode {
  return "none";
}

function subscribe(listener: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  document.addEventListener("fullscreenchange", listener);
  document.addEventListener("webkitfullscreenchange", listener);
  window.addEventListener("resize", listener);
  return () => {
    document.removeEventListener("fullscreenchange", listener);
    document.removeEventListener("webkitfullscreenchange", listener);
    window.removeEventListener("resize", listener);
  };
}

export function useFullscreen(): FullscreenState {
  const mode = useSyncExternalStore(subscribe, readMode, getServerMode);
  const [hintOpen, setHintOpen] = useState(false);

  const toggle = useCallback(async () => {
    if (mode === "ios-hint") {
      setHintOpen(true);
      return;
    }
    const doc = document as FullscreenDoc;
    if (getFullscreenElement()) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        // Ignore fullscreen exit errors.
      }
      return;
    }
    const root = document.documentElement as FullscreenEl;
    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: "hide" });
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      } else {
        return;
      }
    } catch {
      return;
    }
    try {
      const orientation = screen.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
      await orientation?.lock?.("landscape");
    } catch {
      // Orientation lock is optional and fails on some browsers.
    }
  }, [mode]);

  const closeHint = useCallback(() => setHintOpen(false), []);

  return {
    available: mode !== "none",
    active: mode === "active",
    iosHint: mode === "ios-hint",
    hintOpen,
    toggle,
    closeHint,
  };
}
