# Running Ghillie Wars (Unity 6 HDRP) on Linux & Omarchy (Arch + Hyprland)

Ghillie Wars ships with native cross-platform builds for **Windows x64 (DirectX 12 / Vulkan)** and **Linux x86_64 (Vulkan)**, specifically tuned for **Omarchy** (Arch Linux + Hyprland Wayland).

## 1. Prerequisites on Omarchy / Arch Linux
Ensure your Vulkan GPU drivers and Node.js (for hosting 5-player rooms) are installed:
```bash
# NVIDIA (RTX / GTX)
sudo pacman -S --needed nvidia-utils vulkan-icd-loader vulkan-tools

# AMD Radeon
sudo pacman -S --needed vulkan-radeon lib32-vulkan-radeon vulkan-icd-loader vulkan-tools

# Intel Arc / Xe
sudo pacman -S --needed vulkan-intel vulkan-icd-loader vulkan-tools
```

## 2. Launching the Game
Make the launchers executable once and run:
```bash
chmod +x play-linux-omarchy.sh play-linux-omarchy-5p.sh

# Solo / join remote 5P server:
./play-linux-omarchy.sh

# Host a 5-Player Online Room (Windows + Linux cross-play!) + launch game:
./play-linux-omarchy-5p.sh
```
- By default, `play-linux-omarchy.sh` launches `unity-game/Builds/Linux/GhillieWars.x86_64 -force-vulkan` via XWayland (`SDL_VIDEODRIVER=x11`) to prevent Hyprland dropdown/cursor-lock quirks. Pass `--wayland` to test native Wayland directly.

## 3. Recommended Hyprland Window Rules (`~/.config/hypr/hyprland.conf`)
Add these optional rules so Hyprland treats Ghillie Wars as a smooth fullscreen/floating tactical shooter with zero pointer-warp clipping:
```ini
windowrulev2 = immediate, class:^(Ghillie Wars)$
windowrulev2 = float, class:^(Ghillie Wars)$
windowrulev2 = center, class:^(Ghillie Wars)$
windowrulev2 = size 1600 900, class:^(Ghillie Wars)$
```

## 4. Windows ↔ Omarchy Linux 5-Player Cross-Play
Both the Windows build (`GhillieWars.exe`) and the Linux build (`GhillieWars.x86_64`) connect to the exact same authoritative Node.js server (`server/multiplayerServer.mjs`, port `3001`, `/ws`) with RTT ping/pong and server-side lag-compensated hit validation. Friends on Windows, Omarchy Linux, or the browser reference client can play together in the same 5-player room via LAN IP or Room Code!
