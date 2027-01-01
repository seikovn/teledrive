import { useTranslation } from "react-i18next";
import {
  FolderSimple,
  FolderSimplePlus,
  Images,
  UploadSimple,
} from "@phosphor-icons/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPlatform } from "@/lib/platform";
import { triggerPhotoPicker } from "@/lib/upload/fileSelector";

export interface MobileUploadFabProps {
  /** "drive" = file/photos/folder (+ optional new folder); "gallery" = photos only. */
  variant?: "drive" | "gallery";
  onNewFolder?: () => void;
}

const itemClass =
  "rounded-xl text-xs font-semibold px-3 py-2.5 min-h-[44px] cursor-pointer flex items-center gap-2.5";

/**
 * Persistent, obvious upload entry on mobile. Empty states have their own
 * upload buttons, but once files exist those disappear — and the tab bar has
 * no "+" (removed at the user's request), so non-empty Files/Gallery/Home
 * need this FAB. Sits above the docked tab bar via --mobile-dock-clearance,
 * mobile only (desktop keeps the sidebar "New" button).
 */
export function MobileUploadFab({ variant = "drive", onNewFolder }: MobileUploadFabProps) {
  const { t } = useTranslation("drive");
  const isIos = getPlatform() === "ios";
  const triggerUpload = () =>
    window.dispatchEvent(new CustomEvent("teledrive-trigger-upload"));
  const triggerFolderUpload = () =>
    window.dispatchEvent(new CustomEvent("teledrive-trigger-folder-upload"));

  return (
    <div
      className="fixed right-4 z-40 md:hidden"
      style={{ bottom: "calc(var(--mobile-dock-clearance, 60px) + 16px)" }}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("browser.emptyState.uploadFiles", "Upload files")}
            className="flex items-center gap-2 h-12 pl-4 pr-5 rounded-full bg-primary text-primary-foreground text-sm font-semibold shadow-lg shadow-primary/30 active:scale-95 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <UploadSimple weight="bold" className="h-5 w-5" />
            {t("newMenu.upload", "Upload")}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" sideOffset={10} className="w-56 rounded-2xl p-1.5">
          {isIos && (
            <DropdownMenuItem
              onSelect={(e) => { e.preventDefault(); void triggerPhotoPicker(); }}
              className={itemClass}
            >
              <Images weight="duotone" className="h-4 w-4 text-primary" />
              <span>{t("newMenu.photoUpload", "Photos & Videos")}</span>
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
                <span>{t("newMenu.fileUpload", "File upload")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={(e) => { e.preventDefault(); triggerFolderUpload(); }}
                className={itemClass}
              >
                <FolderSimple weight="duotone" className="h-4 w-4 text-muted-foreground" />
                <span>{t("newMenu.folderUpload", "Folder upload")}</span>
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
      </DropdownMenu>
    </div>
  );
}
