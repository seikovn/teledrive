#!/usr/bin/env python3
"""Regenerate every app-icon file from assets/app-icon-source.png.b64.

Why this exists: the fork is updated through a text-only push channel that
cannot carry binary PNGs, so the 1024x1024 source icon is stored as base64
text and all derived sizes are rebuilt here (locally and in CI) with PIL.

Usage: python3 scripts/generate-icons.py   (requires Pillow)
"""
import base64
import io
import os
import sys

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install pillow")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE_B64 = os.path.join(ROOT, "assets", "app-icon-source.png.b64")

# iOS AppIcon set (filename -> pixel size), used in both locations.
IOS_ICONS = {
    "AppIcon-20x20@1x.png": 20,
    "AppIcon-20x20@2x-1.png": 40,
    "AppIcon-20x20@2x.png": 40,
    "AppIcon-20x20@3x.png": 60,
    "AppIcon-29x29@1x.png": 29,
    "AppIcon-29x29@2x-1.png": 58,
    "AppIcon-29x29@2x.png": 58,
    "AppIcon-29x29@3x.png": 87,
    "AppIcon-40x40@1x.png": 40,
    "AppIcon-40x40@2x-1.png": 80,
    "AppIcon-40x40@2x.png": 80,
    "AppIcon-40x40@3x.png": 120,
    "AppIcon-512@2x.png": 1024,
    "AppIcon-60x60@2x.png": 120,
    "AppIcon-60x60@3x.png": 180,
    "AppIcon-76x76@1x.png": 76,
    "AppIcon-76x76@2x.png": 152,
    "AppIcon-83.5x83.5@2x.png": 167,
}

# Android mipmaps: density -> (launcher, foreground) pixel sizes.
ANDROID = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (49, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}

# Desktop / Tauri icons: path relative to repo root -> pixel size.
PNG_TARGETS = {
    "public/teledrive.png": 512,
    "src-tauri/icons/icon.png": 512,
    "src-tauri/icons/32x32.png": 32,
    "src-tauri/icons/64x64.png": 64,
    "src-tauri/icons/128x128.png": 128,
    "src-tauri/icons/128x128@2x.png": 256,
    "src-tauri/icons/notification-logo.png": 256,
    "src-tauri/icons/tray-icon.png": 128,
    "src-tauri/icons/StoreLogo.png": 50,
    "src-tauri/icons/Square30x30Logo.png": 30,
    "src-tauri/icons/Square44x44Logo.png": 44,
    "src-tauri/icons/Square71x71Logo.png": 71,
    "src-tauri/icons/Square89x89Logo.png": 89,
    "src-tauri/icons/Square107x107Logo.png": 107,
    "src-tauri/icons/Square142x142Logo.png": 142,
    "src-tauri/icons/Square150x150Logo.png": 150,
    "src-tauri/icons/Square284x284Logo.png": 284,
    "src-tauri/icons/Square310x310Logo.png": 310,
}
for _name, _size in IOS_ICONS.items():
    PNG_TARGETS[f"src-tauri/icons/ios/{_name}"] = _size
    PNG_TARGETS[
        f"src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/{_name}"
    ] = _size
for _density, (_launcher, _foreground) in ANDROID.items():
    for _base in (
        "src-tauri/icons/android",
        "src-tauri/gen/android/app/src/main/res",
    ):
        PNG_TARGETS[f"{_base}/{_density}/ic_launcher.png"] = _launcher
        PNG_TARGETS[f"{_base}/{_density}/ic_launcher_round.png"] = _launcher
        PNG_TARGETS[f"{_base}/{_density}/ic_launcher_foreground.png"] = _foreground


def main() -> None:
    with open(SOURCE_B64, "rb") as fh:
        raw = base64.b64decode(fh.read())
    source = Image.open(io.BytesIO(raw)).convert("RGB")
    if source.size != (1024, 1024):
        sys.exit(f"source icon must be 1024x1024, got {source.size}")

    cache = {1024: source}

    def resized(size: int) -> Image.Image:
        if size not in cache:
            cache[size] = source.resize((size, size), Image.LANCZOS)
        return cache[size]

    written = 0
    for rel_path, size in sorted(PNG_TARGETS.items()):
        dest = os.path.join(ROOT, rel_path)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        img = resized(size)
        # Tauri generate_context! requires RGBA PNGs; iOS AppIcon must stay RGB.
        if "AppIcon.appiconset" not in rel_path and "icons/ios/" not in rel_path:
            img = img.convert("RGBA")
        img.save(dest, format="PNG")
        written += 1

    # macOS / Windows bundle icons.
    source.save(os.path.join(ROOT, "src-tauri/icons/icon.icns"), format="ICNS")
    source.save(
        os.path.join(ROOT, "src-tauri/icons/icon.ico"),
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    written += 2
    print(f"generate-icons: wrote {written} icon files from {SOURCE_B64}")


if __name__ == "__main__":
    main()
