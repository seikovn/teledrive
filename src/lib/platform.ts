/**
 * Platform detection utilities for Tauri 2 mobile + desktop.
 *
 * Usage:
 *   import { getPlatform, isMobilePlatform, isTouchDevice } from '@/lib/platform';
 *
 *   const p = getPlatform();        // 'android' | 'ios' | 'desktop'
 *   const mobile = isMobilePlatform(); // true on Android / iOS
 */

export type AppPlatform = "desktop" | "android" | "ios";

let _platform: AppPlatform | null = null;

/**
 * Detects the runtime platform using Navigator properties and user agent.
 */
export function detectPlatform(): AppPlatform {
  if (typeof window === "undefined" || !window.navigator) {
    return "desktop";
  }

  const ua = window.navigator.userAgent.toLowerCase();

  if (/android/.test(ua)) {
    return "android";
  }

  if (/iphone|ipad|ipod/.test(ua)) {
    return "ios";
  }

  // iPadOS 13+ desktop mode reporting as Macintosh
  if (
    window.navigator.maxTouchPoints &&
    window.navigator.maxTouchPoints > 2 &&
    /macintosh/.test(ua)
  ) {
    return "ios";
  }

  return "desktop";
}

/**
 * Returns the current platform ('android' | 'ios' | 'desktop').
 */
export function getPlatform(): AppPlatform {
  if (_platform === null) {
    _platform = detectPlatform();
  }
  return _platform;
}

/**
 * Returns true if running on a mobile OS (Android or iOS/iPadOS).
 */
export function isMobilePlatform(): boolean {
  const p = getPlatform();
  return p === "android" || p === "ios";
}

/**
 * Returns true if device supports touch input.
 */
export function isTouchDevice(): boolean {
  if (typeof window === "undefined" || !window.navigator) return false;
  return "ontouchstart" in window || window.navigator.maxTouchPoints > 0;
}

export async function initPlatform(): Promise<void> {
  const p = getPlatform();
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.add(`platform-${p}`);
    if (p === "android" || p === "ios") {
      root.classList.add("platform-mobile");
      // LiveContainer/sideload hosts can report env(safe-area-inset-top)=0
      // while the iOS status bar / Dynamic Island still overlays the web
      // view, obscuring headers. iOS floor 59px (Dynamic Island inset);
      // on real devices env() already reports ~59px so max() is a no-op.
      root.style.setProperty("--safe-area-top",
        p === "ios" ? "max(env(safe-area-inset-top, 0px), 59px)"
                    : "max(env(safe-area-inset-top, 0px), 24px)");
      root.style.setProperty("--safe-area-bottom", "max(env(safe-area-inset-bottom, 0px), 16px)");
    }
  }
}



/** Measured viewport geometry for diagnostics (tab-bar gap debugging):
 *  layout vs visual viewport vs physical screen vs safe-area bottom. */
export function viewportDiagnostics(): string {
  if (typeof window === "undefined") return "n/a";
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)";
  document.body?.appendChild(probe);
  const safe = probe ? getComputedStyle(probe).paddingBottom : "?";
  probe.remove();
  const vv = window.visualViewport;
  return `inner=${window.innerWidth}x${window.innerHeight}` +
    ` visual=${vv ? `${Math.round(vv.width)}x${Math.round(vv.height)}` : "?"}` +
    ` screen=${window.screen?.width}x${window.screen?.height}` +
    ` safeBottom=${safe} dpr=${window.devicePixelRatio}`;
}

/** Re-measure app height on resize/visibility/route change. WKWebView
 *  (esp. inside LiveContainer) can leave 100dvh stale after reopen or
 *  screen switch, floating the fixed tab bar above the bottom edge.
 *  Pin --app-height to the measured layout viewport instead. */
export function refreshAppHeight(): void {
  if (typeof window === "undefined") return;
  const h = window.innerHeight;
  if (h > 0) document.documentElement.style.setProperty("--app-height", `${h}px`);
}
