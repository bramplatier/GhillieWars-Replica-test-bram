# Ghillie Wars — Replica (5-Player Online & High-Graphics Edition)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), **tuned specifically for tense 5-player online hunts** with lush high-density PBR foliage and organic ghillie camouflage where snipers genuinely disappear in plain sight.

> *"Equip the environment. Hold still. Take the shot."*

![Ghillie Wars Main Menu](assets/screenshots/main-menu.png)

## What's New in the Graphics & 5-Player Edition

- **High-Fidelity PBR & Botanical Graphics** — 26 generated 512×512 textures including Sobel tangent **normal maps** for every terrain surface, mossy boulders, concrete walls, rusted silos & tree bark (`bark.png` / `bark_n.png`), **volumetric drifting cloud & sun-halo sky shader**, soft sunlit hemisphere lighting, and subtle **`EffectComposer` + `UnrealBloomPass` post-processing**.
- **True Hide-in-Plain-Sight Density** — Tight **`280m` 5-player tactical arenas** carpeted in continuous overlapping grass, tall golden wildflower reeds (`wildflower_tuft.png`), chest-high hiding shrubs (`bush_foliage.png`), woodland ferns (`fern_cluster.png`), scattered mossy rocks, and **realistic multi-tiered layered-bough Pine & Oak trees** (no cone trees!).
- **Organic Non-Blocky Ghillie Sniper** — Sculpted with rounded `CapsuleGeometry` / spheres and cloaked in **~100 billowing radial starburst foliage tuft cards** using the exact same backlit lighting as the ground vegetation + **prone terrain-slope alignment**, letting you reach **`99% INVISIBLE`** right inside ferns and tall grass!
- **Full 5-Player Online Multiplayer (`host-5p.bat` / `npm run host`)**:
  - **Single-port HTTP + WebSocket hosting** (`:3001`) serving both the game and real-time sync from **one link**.
  - **5-Seat Online Lobby** with callsigns, Ready toggles, 5-zone camo swatches, host settings (Map, Mode, Max Players `2–8`, Fill Empty Seats with AI Bots), and **Copy Invite Link** (`?room=XXXXXX` auto-joins friends!).
  - **Real-time 3D remote snipers**: 20 Hz state interpolation, live 5-zone camo sync, scope glare, spatial gunfire audio/tracers, and **authoritative PvP hit/headshot/elimination tracking** with killer killcam.

## Screenshots

| 3D Customize Studio (Organic Ghillie) | 5-Player Online Lobby |
| :---: | :---: |
| ![Customize Studio](assets/screenshots/customize-studio.png) | ![5-Player Online Lobby](assets/screenshots/lobby-5p.png) |

| Forest Ravine — 99% Invisible Stealth | Meadows Wildflower Cover |
| :---: | :---: |
| ![Forest Stealth 99%](assets/screenshots/forest-stealth-99.png) | ![Meadows Wildflowers](assets/screenshots/meadows-wildflowers.png) |

| Rangefinder Binoculars | Sniper Scope & Reticle |
| :---: | :---: |
| ![Rangefinder Binoculars](assets/screenshots/rangefinder-binoculars.png) | ![Sniper Scope](assets/screenshots/sniper-scope.png) |

| Tactical 100m Grid Map | Shooting Range (100m–1 Mile) |
| :---: | :---: |
| ![Tactical Map](assets/screenshots/tactical-map.png) | ![Shooting Range](assets/screenshots/shooting-range.png) |

## Quick Start

### Host a 5-Player Online Game (Recommended)
Double-click **`host-5p.bat`** (Windows) or run:
```bash
npm install
npm run host
```
This builds `dist/` and starts a **single-port HTTP + WebSocket server on port `3001`**, printing your local & LAN URLs (`http://<your-ip>:3001`). Share the **Copy Invite Link** (`?room=XXXXXX`) with up to 4 friends!

### Play Solo / Local Dev
Double-click **`play.bat`** or run:
```bash
npm install
npm run generate-assets   # Generates 26 PNG textures (incl. normal maps) & 13 WAV SFX
npm run dev               # Vite dev server on http://localhost:5173
```

### Build & Tests
```bash
npm run build             # Type-checks with tsc and builds production bundle into dist/
npm test                  # Runs Vitest suite (15/15 passing tests)
```

## Core Features
- **5-Zone Camouflage**: Independent **Head, Body, Hands, Legs, Feet** customization (`Tab`/`G` mid-match with 1-click *Match Surroundings*); rifle `Foliage Wrap` syncs dynamically with body camo.
- **Optics & Ballistics**: Rangefinder Binoculars (`B`/`2`, **zero scope glare**), Sniper Scope (`RMB`, mil-dot/BDC/NVG, zoom `4x`/`8x`/`12x`, zeroing `PgUp`/`PgDn`, breath-hold `Shift`, Night Vision `N`), wind drift & gravity drop.
- **4 Rifles & Loadout**: `M24 SWS` (level playing field starter), `M40A3`, `VZ54`, `VSS Vintorez`, 7 attachments, 5 finishes, and 8 field gear perks.
- **5 Arenas + Tutorial + Shooting Range**: *Forest Ravine*, *Meadows*, *Snow Mountains*, *Factory Desert*, *Coast & Dunes*, *Learn the Hunt*, and *100m–1 Mile Shooting Range*.
- **Modes**: 5-Player Battle Royale (prep timer, 1 life, 4-stage shrinking zone, killcam, spectate), Deathmatch (UAV radar sweep), Team Deathmatch, Capture the Flag.

## Documentation
- [docs/RESEARCH.md](docs/RESEARCH.md) — Steam App 5211690 research & visual breakdown
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Engine design, ballistics & stealth math
- [docs/CONTROLS.md](docs/CONTROLS.md) — Full controls reference

## Disclaimer
Fan-made educational replica inspired by **Ghillie Wars** (J2LRG Games / J2Large Games LLC). All textures, audio effects, 3D geometry, and code in this repository are freshly generated or authored for this project; no proprietary Steam assets are redistributed.
