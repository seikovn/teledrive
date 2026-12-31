
import { FOLDER_COLOR_PRESETS, normalizeFolderColor } from "@/lib/files/folderColor";
import { cn } from "@/lib/utils";

interface FolderColorPickerProps {
  /** Current folder colour (`#rrggbb`) or undefined for default. */
  value?: string;
  onChange: (color: string | null) => void;
}

/** Preset swatches + custom colour input + reset, for folder menus. */
export function FolderColorPicker({ value, onChange }: FolderColorPickerProps) {
  const current = normalizeFolderColor(value);
  return (
    <div
      className="px-3 py-2"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
        Folder colour
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {FOLDER_COLOR_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-label={`Folder colour ${preset}`}
            onClick={() => onChange(preset)}
            className={cn(
              "h-5 w-5 rounded-full border border-black/10 cursor-pointer",
              current === preset && "ring-2 ring-ring ring-offset-1 ring-offset-popover"
            )}
            style={{ backgroundColor: preset }}
          />
        ))}
        <label
          className="relative h-5 w-5 rounded-full border border-border cursor-pointer overflow-hidden"
          title="Custom colour"
          style={{
            background:
              "conic-gradient(#ef4444,#f97316,#eab308,#22c55e,#06b6d4,#3b82f6,#a855f7,#ef4444)",
          }}
        >
          <input
            type="color"
            aria-label="Custom folder colour"
            className="absolute inset-0 opacity-0 cursor-pointer"
            value={current ?? "#3b82f6"}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
        {current && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer ml-1"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
