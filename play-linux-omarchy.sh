#!/usr/bin/env bash
# Ghillie Wars â€” Native Linux Vulkan Launcher (tuned for Omarchy / Arch Linux + Hyprland)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$SCRIPT_DIR/unity-game/Builds/Linux/GhillieWars.x86_64"

if [[ ! -f "$BIN" ]]; then
  echo "[Ghillie Wars] Linux binary not found at: $BIN"
  echo "Build it in Unity 6 (6000.4+ with Linux Build Support) via:"
  echo "  Menu -> Ghillie Wars -> Build Cross-Platform All"
  exit 1
fi

chmod +x "$BIN"

# Verify Vulkan ICD presence on Omarchy / Arch Linux
if command -v vulkaninfo >/dev/null 2>&1; then
  GPU_NAME="$(vulkaninfo --summary 2>/dev/null | grep -m1 'deviceName' || true)"
  echo "[Ghillie Wars] Vulkan detected: ${GPU_NAME:-ready}"
else
  echo "[Ghillie Wars] Tip: install vulkan-tools + your GPU driver (vulkan-radeon / vulkan-intel / nvidia-utils) if Vulkan fails."
fi

# Omarchy uses Hyprland (Wayland). Unity 6 Linux players run most reliably on XWayland + Vulkan,
# or pass --wayland to opt into SDL Wayland directly.
if [[ "${1:-}" == "--wayland" ]]; then
  shift
  export SDL_VIDEODRIVER=wayland
else
  export SDL_VIDEODRIVER=x11
fi

echo "[Ghillie Wars] Launching Native Unity 6 HDRP (Vulkan)..."
exec "$BIN" -force-vulkan -screen-width 1600 -screen-height 900 -screen-fullscreen 0 "$@"
