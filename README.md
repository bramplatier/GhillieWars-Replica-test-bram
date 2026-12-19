# Ghillie Wars — Replica

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)).

> *"Equip the environment. Hold still. Take the shot."*

![Ghillie Wars Main Menu](assets/screenshots/main-menu.png)

## Features

- **5-Zone Independent Camouflage System** — Customize **Head, Body, Hands, Legs, and Feet** with ghillie foliage tuft cards (`Meadow Grass`, `Dry Grass`, `Forest Moss`, `Forest Dirt & Bark`) and surface-print camos (`Slate Stone`, `Alpine Snow`, `Desert Sand`, `Industrial Concrete`, `Oxidized Rust`). Switch presets mid-match via `Tab` / `G` or click **Match Surroundings**.
- **True Concealment Physics** — Real-time stealth score factoring weighted camo affinity against underfoot surface, stance (`Stand` / `Crouch` / `Prone`), O(1) spatial grass density, movement speed, gunfire flash exposure, and scope glare.
- **Rangefinder Binoculars & Ballistic Sniper Optics**:
  - **Binoculars (`B` / `2`)**: Dual ocular view, live laser rangefinder distance in meters, bearing, elevation, target surface readout, and **zero scope glare**.
  - **Sniper Scope (`RMB`)**: Calibrated mil-dot / BDC / NVG reticles, variable zoom (`4x` / `8x` / `12x` via mouse wheel), scope zeroing (`PageUp`/`PageDown` or `[`/`]`), breath-hold steadying (`Shift`), wind drift, and Night Vision (`N`).
- **4 Rifles, 7 Attachments, 5 Finishes & 8 Field Gear Perks**: Starter `M24 SWS` (level playing field) plus `M40A3`, `VZ54`, and integrally suppressed `VSS Vintorez`. Cosmetic `Foliage Wrap` dynamically matches your body camo!
- **5 Distinct Arenas + Tutorial + 1-Mile Shooting Range**:
  - **Forest Ravine** — Rocky bluffs, waterfall cove, shallow river with waist-deep drowning limit, dense tall grass & boulders.
  - **Meadows** — Rolling lush grass hills, abandoned barn, stone walls, soaring ambient birds.
  - **Snow Mountains** — Alpine ridges, snowfall, foothills warehouses.
  - **Factory Desert** — Industrial concrete rooftops, parapets, sandbags, climbable ladders, rusted fuel silos & hazy skyline.
  - **Coast & Dunes** — Golden sand dunes, coastal bunkers & ocean cliffs.
  - **Learn the Hunt (Tutorial)** — 4-step interactive training mission.
  - **Shooting Range** — 11 targets from `100m` to `1,000m` plus `1 Mile (1,609m)` for the *Clean Sweep* challenge.
- **Game Modes**: Battle Royale (prep timer, 1 life per round, 5-stage shrinking zone, shooter killcam, spectate), Deathmatch (60s UAV radar sweep), Team Deathmatch, Capture the Flag (physical flags with live world distance), plus **WebSocket LAN/Online Multiplayer Room Browser**.
- **Interactive 3D Customize Studio** — Drag to rotate your sniper, toggle Stand/Crouch/Prone poses, and preview camouflage against Forest, Meadow, Snow, Sand, or Concrete backdrops.
- **Tactical 100m Grid Map (`M`)** — Contour terrain render, `A–F` / `1–6` 100m grid, shrinking zone circles, UAV blips, and click-to-measure distance & bearing tool.
- **Hidden Collectible Trinkets** — 3 hidden trinkets per map (`E` to collect) + 16 career achievements with XP progression.

## Screenshots

| 3D Customize Studio | Rangefinder Binoculars |
| :---: | :---: |
| ![Customize Studio](assets/screenshots/customize-studio.png) | ![Rangefinder Binoculars](assets/screenshots/rangefinder-binoculars.png) |

| Sniper Scope & Reticle | Tactical 100m Grid Map |
| :---: | :---: |
| ![Sniper Scope](assets/screenshots/sniper-scope.png) | ![Tactical Map](assets/screenshots/tactical-map.png) |

| Factory Desert Rooftop | Shooting Range (100m–1 Mile) |
| :---: | :---: |
| ![Factory Desert Rooftop](assets/screenshots/factory-desert-rooftop.png) | ![Shooting Range](assets/screenshots/shooting-range.png) |

## Quick Start

### Option 1: One-Click Windows Launcher
Double-click `play.bat` in the project folder. It installs dependencies if missing, starts the WebSocket multiplayer server in a separate window, launches Vite, and opens `http://localhost:5173`.

### Option 2: Manual Setup
```bash
git clone https://github.com/bramplatier/GhillieWars-Replica-test-bram.git
cd GhillieWars-Replica-test-bram
npm install
npm run generate-assets   # Generates 12 procedural 512×512 PNG textures & 13 WAV SFX
npm run dev               # Starts game client on http://localhost:5173
```

To host/join multiplayer rooms locally (optional — all solo/bot modes work immediately without it):
```bash
npm run server            # Starts WebSocket room server on ws://localhost:3001
```

### Build & Tests
```bash
npm run build             # Type-checks with tsc and builds production bundle into dist/
npm test                  # Runs Vitest unit tests (ballistics, concealment, terrain, config)
```

## Controls

See [docs/CONTROLS.md](docs/CONTROLS.md) for the full keyboard/mouse & gamepad mapping. Quick summary:
- **Move / Crawl / Climb Ladder**: `WASD` / Arrows (`Shift` to Sprint / Fast Climb / Hold Breath)
- **Crouch / Prone**: `C` / `Z` (or `Left Ctrl`)
- **Freelook**: Hold `Alt`
- **Binoculars / Rifle / Scope**: `B` (or `2`) / `1` / `RMB`
- **Zoom / Zeroing / Night Vision**: `Mouse Wheel` / `PgUp` & `PgDn` (or `[` & `]`) / `N`
- **Quick Camo / Tactical Map / Collect Trinket**: `Tab` (or `G`) / `M` / `E`

## Documentation
- [docs/RESEARCH.md](docs/RESEARCH.md) — Steam App 5211690 research & visual breakdown
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Engine design, ballistics & stealth math
- [docs/CONTROLS.md](docs/CONTROLS.md) — Full controls reference

## Disclaimer
Fan-made educational replica inspired by **Ghillie Wars** (J2LRG Games / J2Large Games LLC). All textures, audio effects, 3D geometry, and code in this repository are freshly generated or authored for this project; no proprietary Steam assets are redistributed.
