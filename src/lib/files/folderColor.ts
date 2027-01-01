import type { TeleFile } from "../types";
import { isFolderEntry } from "./folderOperations";

/** Preset folder colours offered in the picker. */
export const FOLDER_COLOR_PRESETS = [
  "#eab308", // yellow
  "#f97316", // orange
  "#ef4444", // red
  "#ec4899", // pink
  "#a855f7", // purple
  "#3b82f6", // blue
  "#06b6d4", // cyan
  "#22c55e", // green
  "#84cc16", // lime
  "#78716c", // stone
] as const;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Returns a normalized `#rrggbb` colour, or null when invalid/absent. */
export function normalizeFolderColor(
  color: string | null | undefined
): string | null {
  if (!color || !HEX_COLOR_RE.test(color.trim())) return null;
  let hex = color.trim().slice(1).toLowerCase();
  if (hex.length === 3) {
    hex = hex.split("").map((c) => c + c).join("");
  }
  return `#${hex}`;
}

/**
 * Pure catalog transformation: set (or clear, with null) a folder's colour.
 * Colour lives on the folder TeleFile entry, so it persists in the synced
 * index JSON exactly like `starred`. Non-folder entries are untouched.
 */
export function applyFolderColor(
  files: readonly TeleFile[],
  folderId: string,
  color: string | null
): TeleFile[] {
  const normalized = normalizeFolderColor(color);
  return files.map((f) => {
    if (f.id !== folderId || !isFolderEntry(f)) return f;
    if (normalized === null) {
      const { color: _removed, ...rest } = f;
      return rest as TeleFile;
    }
    return { ...f, color: normalized };
  });
}
