import { useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { GearSix, HardDrives, House, Images } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { refreshAppHeight } from "@/lib/platform";
import { useIosBackupProgress } from "@/components/settings/IosAutoBackupPanel";

/**
 * Shared floating dock surface recipe used by both the bottom navigation capsule
 * and the paired circular `+` action trigger so elevation and hairline match.
 */
export const MOBILE_DOCK_SURFACE_CLASS =
  "bg-white/90 dark:bg-[#141518]/90 backdrop-blur-md border border-slate-900/[0.08] dark:border-white/[0.11] shadow-[0_8px_24px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_12px_32px_-4px_rgba(0,0,0,0.75),0_2px_8px_rgba(0,0,0,0.5)]";



/**
 * Shared 4-destination floating mobile dock (Home · Files · Gallery · Settings).
 * Uses pill-in-pill active indicators, Phosphor weight switching (`regular` → `fill`),
 * a zero-blur bottom fade scrim, and honors safe-area insets.
 */
export function MobileBottomNav() {
  const location = useLocation();
  // Tab bar was flush on first open, then floated after screen switch /
  // reopen: re-measure viewport height on every route + lifecycle change.
  useEffect(() => {
    refreshAppHeight();
    const raf = requestAnimationFrame(refreshAppHeight);
    const onVis = () => { if (!document.hidden) refreshAppHeight(); };
    window.addEventListener("resize", refreshAppHeight);
    window.addEventListener("orientationchange", refreshAppHeight);
    window.addEventListener("pageshow", refreshAppHeight);
    document.addEventListener("visibilitychange", onVis);
    window.visualViewport?.addEventListener("resize", refreshAppHeight);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", refreshAppHeight);
      window.removeEventListener("orientationchange", refreshAppHeight);
      window.removeEventListener("pageshow", refreshAppHeight);
      document.removeEventListener("visibilitychange", onVis);
      window.visualViewport?.removeEventListener("resize", refreshAppHeight);
    };
  }, [location.pathname]);
  const { t } = useTranslation("drive");
  const backup = useIosBackupProgress();
  const backupBadge = backup && (backup.running||backup.paused) ? (backup.total?`${Math.floor(backup.current/backup.total*100)}%`:"…") : backup && (backup.auth==="denied"||backup.auth==="restricted"||backup.waitingWifi) ? "!" : null;

  const tabs = useMemo(
    () => [
      { label: t("nav.home", "Home"), icon: House, path: "/drive/home" },
      { label: t("nav.filesShort", "Files"), icon: HardDrives, path: "/drive/my-drive" },
      { label: t("nav.gallery", "Gallery"), icon: Images, path: "/drive/gallery" },
      { label: t("nav.settings", "Settings"), icon: GearSix, path: "/settings" },
    ],
    [t]
  );

  return (
    <>
      {/* Full-width bar docked flush to the bottom edge (original layout):
          no floating gap, safe-area padding inside the bar. */}
      <div className="fixed bottom-0 left-0 right-0 z-40 select-none">
        <nav
          aria-label={t("nav.mobileNavLabel", "Primary navigation")}
          className={cn(
            "flex items-stretch justify-around w-full",
            "h-[calc(var(--mobile-nav-height)+var(--safe-area-bottom,0px))]",
            "pb-[var(--safe-area-bottom,0px)] pl-[var(--safe-area-left,0px)] pr-[var(--safe-area-right,0px)]",
            "bg-white/95 dark:bg-[#141518]/95 backdrop-blur-md border-t border-slate-900/[0.08] dark:border-white/[0.11]"
          )}
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.path ||
              (item.path === "/drive/my-drive" &&
                (location.pathname.startsWith("/drive/folder/") ||
                  location.pathname === "/drive/starred" ||
                  location.pathname === "/drive/recent" ||
                  location.pathname === "/drive/archived" ||
                  location.pathname === "/drive/trash" ||
                  location.pathname.startsWith("/drive/backups"))) ||
              (item.path === "/settings" && location.pathname.startsWith("/settings"));

            return (
              <Link
                key={item.path}
                to={item.path}
                aria-label={item.path==="/drive/home"&&backupBadge?`${item.label}, sao lưu ${backupBadge}`:item.label}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group relative flex flex-col items-center justify-center flex-1 min-w-0 h-full transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-[0.94]",
                  isActive
                    ? "text-accent-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-3 top-1.5 bottom-1.5 rounded-full bg-accent transition-[transform,opacity] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)]",
                    isActive ? "scale-100 opacity-100" : "scale-90 opacity-0"
                  )}
                />
                <Icon
                  weight={isActive ? "fill" : "regular"}
                  className="relative h-5 w-5 shrink-0"
                />
                {item.path==="/drive/home"&&backupBadge&&<span aria-hidden="true" className="absolute top-0.5 right-[calc(50%-26px)] z-10 min-w-5 rounded-full bg-primary px-1 py-0.5 text-center text-[10px] font-bold leading-none text-primary-foreground tabular-nums">{backupBadge}</span>}
                <span className="relative text-[11px] leading-none font-medium tracking-tight truncate max-w-full px-1 mt-0.5">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
