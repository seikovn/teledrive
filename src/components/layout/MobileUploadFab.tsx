import { useTranslation } from "react-i18next";
import {
  CaretUp,
  FolderSimple,
  FolderSimplePlus,
  Images,
  UploadSimple,
} from "@phosphor-icons/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPlatform } from "@/lib/platform";
import { triggerPhotoPicker } from "@/lib/upload/fileSelector";
import { startIosAutoBackup, subscribeBackupProgress, BackupProgress } from "@/lib/backup/iosAutoBackup";
import { useEffect, useState } from "react";

export interface MobileUploadFabProps {
  /** "drive" = file/photos/folder (+ optional new folder); "gallery" = photos only. */
  variant?: "drive" | "gallery";
  onNewFolder?: () => void;
}

const itemClass =
  "rounded-xl text-xs font-semibold px-3 py-2.5 min-h-[44px] cursor-pointer flex items-center gap-2.5";

/**
 * Persistent, obvious upload entry on mobile (Home/Files/Gallery).
 *
 * iOS: tapping the main "Upload" button IS Step 1 of the backup flow —
 * it calls startIosAutoBackup() directly, which requests photo
 * permission (Step 2, iOS prompt if notDetermined; settings guidance
 * banner if denied) and then shows upload progress (Step 3). Manual
 * pickers stay available, clearly labelled, behind the small chevron.
 *
 * Non-iOS: the whole pill opens the manual menu as before.
 */
export function MobileUploadFab({ variant = "drive", onNewFolder }: MobileUploadFabProps) {
  const { t } = useTranslation("drive");
  const isIos = getPlatform() === "ios";
  const [backup, setBackup] = useState<BackupProgress | null>(null);
  useEffect(() => subscribeBackupProgress(setBackup), []);
  // Hide FAB while backup banner occupies same bottom area (no peeking overlap)
  const bannerVisible = isIos && !!backup && (backup.running || backup.paused || backup.needsStart || backup.waitingWifi || backup.auth === "denied" || backup.auth === "restricted");
  if (bannerVisible) return null;
  const triggerUpload = () =>
    window.dispatchEvent(new CustomEvent("teledrive-trigger-upload"));
  const triggerFolderUpload = () =>
    window.dispatchEvent(new CustomEvent("teledrive-trigger-folder-upload"));

  const manualMenu = (
    <DropdownMenuContent align="end" side="top" sideOffset={10} className="w-60 rounded-2xl p-1.5">
      {isIos && (
        <>
          <DropdownMenuLabel className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("newMenu.manualUpload", "Manual upload")}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
        </>
      )}
      {isIos && (
        <DropdownMenuItem
          onSelect={(e) => { e.preventDefault(); void triggerPhotoPicker(); }}
          className={itemClass}
        >
          <Images weight="duotone" className="h-4 w-4 text-primary" />
          <span>{t("newMenu.manualPhotoUpload", "Manual: photos & videos")}</span>
        </DropdownMenuItem>
      )}
      {variant === "gallery" && !isIos && (
        <DropdownMenuItem
          onSelect={(e) => { e.preventDefault(); triggerUpload(); }}
          className={itemClass}
        >
          <Images weight="duotone" className="h-4 w-4 text-primary" />
          <span>{t("gallery.uploadMedia", "Upload photos")}</span>
        </DropdownMenuItem>
      )}
      {variant === "drive" && (
        <>
          <DropdownMenuItem
            onSelect={(e) => { e.preventDefault(); triggerUpload(); }}
            className={itemClass}
          >
            <UploadSimple weight="duotone" className="h-4 w-4 text-primary" />
            <span>{isIos
              ? t("newMenu.manualFileUpload", "Manual: file upload")
              : t("newMenu.fileUpload", "File upload")}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={(e) => { e.preventDefault(); triggerFolderUpload(); }}
            className={itemClass}
          >
            <FolderSimple weight="duotone" className="h-4 w-4 text-muted-foreground" />
            <span>{isIos
              ? t("newMenu.manualFolderUpload", "Manual: folder upload")
              : t("newMenu.folderUpload", "Folder upload")}</span>
          </DropdownMenuItem>
          {onNewFolder && (
            <DropdownMenuItem
              onSelect={(e) => { e.preventDefault(); onNewFolder(); }}
              className={itemClass}
            >
              <FolderSimplePlus weight="duotone" className="h-4 w-4 text-muted-foreground" />
              <span>{t("browser.emptyState.newFolder", "New folder")}</span>
            </DropdownMenuItem>
          )}
        </>
      )}
    </DropdownMenuContent>
  );

  const pillClass =
    "flex items-center gap-2 h-12 rounded-full bg-primary text-primary-foreground text-sm font-semibold shadow-lg shadow-primary/30 active:scale-95 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  return (
    <div
      className="fixed right-4 z-40 md:hidden"
      style={{ bottom: "calc(var(--mobile-dock-clearance, 60px) + 16px)" }}
    >
      {isIos ? (
        <div className="flex items-stretch overflow-hidden rounded-full shadow-lg shadow-primary/30">
          <button
            type="button"
            aria-label={t("newMenu.uploadBackup", "Upload — back up photos & videos")}
            onClick={() => void startIosAutoBackup()}
            className={`${pillClass} pl-4 pr-3 rounded-r-none shadow-none`}
          >
            <UploadSimple weight="bold" className="h-5 w-5" />
            {t("newMenu.upload", "Upload")}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={t("newMenu.manualUpload", "Manual upload")}
                className={`${pillClass} px-2 rounded-l-none shadow-none border-l border-primary-foreground/25`}
              >
                <CaretUp weight="bold" className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            {manualMenu}
          </DropdownMenu>
        </div>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t("browser.emptyState.uploadFiles", "Upload files")}
              className={`${pillClass} pl-4 pr-5`}
            >
              <UploadSimple weight="bold" className="h-5 w-5" />
              {t("newMenu.upload", "Upload")}
            </button>
          </DropdownMenuTrigger>
          {manualMenu}
        </DropdownMenu>
      )}
    </div>
  );
}
