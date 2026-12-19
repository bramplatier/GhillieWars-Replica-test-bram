# Ghillie Wars — Replica (Major Graphics, Stealth & 5-Player Online Overhaul)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), **designed for tense 5-player online hunts** with multi-channel PBR rendering, true 3D vegetation, volumetric height fog, and multi-layer articulated ghillie camouflage where blending in actually works.

> *"Equip the environment. Hold still. Take the shot."*

![Ghillie Wars Main Menu](assets/screenshots/main-menu.png)

## Before vs After (Graphics & Ghillie Overhaul)

| Previous Version | Overhauled PBR & 3D Foliage Edition |
| :---: | :---: |
| ![Before Main Menu](assets/screenshots/before/main-menu-v2.png) | ![After Main Menu](assets/screenshots/main-menu.png) |
| ![Before Customize Studio](assets/screenshots/before/customize-studio-v2.png) | ![After Customize Studio](assets/screenshots/customize-studio.png) |

### Camouflage Comparison: Mismatched vs Matched (Forest Ravine)

| Exposed (`Alpine Snow` on Forest Dirt — `34%`) | Concealed (`Dry Grass` Prone — `94%`, **93 FPS**) |
| :---: | :---: |
| ![Exposed Snow Camo](assets/screenshots/forest-exposed-snow.png) | ![Concealed Dry Grass](assets/screenshots/forest-stealth-94.png) |

## What's Inside the Major Overhaul

- **Engine Evaluation ([docs/ENGINE_EVALUATION.md](docs/ENGINE_EVALUATION.md))** — Honest 8-axis comparison between **Three.js WebGL2** and **Unreal Engine 5** based on the verified local hardware/toolchain (RTX 3060 Ti, UE5 not installed).
- **35 Multi-Channel PBR & Botanical Textures** (`scripts/generate-assets.mjs`):
  - Albedo + Sobel tangent **Normal (`*_n.png`)** + **Roughness (`*_r.png`)** maps across all terrain types and tree bark.
  - Fractured granite/slate rock strata (`terrain_rock.png` via ridged Voronoi noise — zero cow-print blobs!).
  - Tileable dual-wave **`water_normals.png`** for reflective animated **`THREE.Water`**.
  - Serrated alpha-cutout ferns, bushes, oak/pine sprigs & wildflower reeds.
- **Next-Gen WebGL2 Pipeline** ([src/core/Engine.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/core/Engine.ts)):
  - Physically-based **`THREE.Sky`** + live **`PMREMGenerator` IBL** sky reflections on wet rocks, snow, steel & coated scope lenses.
  - Animated volumetric cloud dome + custom **volumetric height fog & sun aerial in-scattering**.
  - **`EffectComposer`**: subtle `UnrealBloomPass` + custom Filmic Color-Grading/Vignette + **`SMAAPass`** anti-aliasing (automatically bypassed on `Low` quality).
- **4-Layer GLSL PBR Terrain Splatting** ([src/world/TerrainSystem.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/world/TerrainSystem.ts)) — Dual-scale world-space tiling, automatic rock cliffs on steep slopes, wet darkened shorelines near water, and valley AO across **`360m` 5-player arenas**.
- **True 3D Curved Grass Blades & 3D Branching Trees** ([src/world/FoliageSystem.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/world/FoliageSystem.ts)) — Root-to-tip AO, rolling wind gusts, **real-time sniper grass parting**, flared bark trunks with angled 3D limbs, volumetric bough canopies, fallen mossy logs, ferns & chest-high hiding shrubs.
- **Multi-Layer Articulated Ghillie Suit & PBR Rifles** ([src/entities/GhillieCharacter.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/entities/GhillieCharacter.ts), [src/entities/RifleModel.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/entities/RifleModel.ts)):
  - Upper/lower arms & legs (elbow & knee bends), draped asymmetric mantle/hood, alternating low prone crawl, chest breathing, terrain-slope hugging & spinning brass casing ejection.
  - Hybrid real **3D curved jute/grass strands** + color-matched foliage cards across **5 independent zones** (`Head`, `Body`, `Hands`, `Legs`, `Feet`).
  - Sculpted rifles (`M24 SWS`, `M40A3`, `VZ54`, `VSS Vintorez`) with cheek risers, Picatinny rails, scope turrets & **reflective coated objective lenses**.
- **Fair Visibility & Concealment Physics** ([src/physics/Concealment.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/physics/Concealment.ts)) — Combines 5-zone camo match, posture, vegetation density, shadow cover, ridge/skyline exposure, turn speed, gunfire flash & scope glare, fairly capped at **`94%`** (`EXPOSED` / `PARTIAL` / `CONCEALED`) with **zero default UAV**, **zero enemy HUD markers**, and **distance/optic spotting**.
- **Complete 5-Player Online Multiplayer** (`host-5p.bat` / `npm run host`):
  - Single-port HTTP + WebSocket server (`:3001`) serving `dist/` and `/ws` from one shareable link (`?room=XXXXXX`).
  - **Max 5 players** (`2–8` configurable), live 5-seat roster, Ready toggles, host controls, bot-fill toggle.
  - **30-second reconnect tokens** (`sessionStorage`), **multi-round cycle** (`round_over` / `next_round`), **full `[Q/E]` Spectator Mode**, **authoritative PvP hit/headshot tracking**, and **delta network sync** (20 Hz moving / 1 Hz motionless).

## More Screenshots

| Meadows & Wildflowers (`77 FPS`) | Coast & Dunes (`THREE.Water`) |
| :---: | :---: |
| ![Meadows](assets/screenshots/meadows-wildflowers.png) | ![Coast and Dunes](assets/screenshots/coast-dunes-water.png) |

| 5-Player Online Lobby | Factory Desert (`140–165 FPS`) |
| :---: | :---: |
| ![5P Lobby](assets/screenshots/lobby-5p.png) | ![Factory Desert](assets/screenshots/factory-desert-rooftop.png) |

| Rangefinder Binoculars | Sniper Scope & Tactical Map |
| :---: | :---: |
| ![Binoculars](assets/screenshots/rangefinder-binoculars.png) | ![Tactical Map](assets/screenshots/tactical-map.png) |

## Quick Start

### Host a 5-Player Online Game (Recommended)
Double-click **`host-5p.bat`** (Windows) or run:
```bash
npm install
npm run host
```
This builds `dist/` and serves both the game and WebSocket multiplayer on **`http://localhost:3001`** (printing your LAN URL for friends). Click **5-Player Online Lobby → Create 5P Room → Copy Invite Link**!

### Local Dev / Build / Tests
```bash
npm install
npm run generate-assets   # Regenerates all 35 multi-channel PBR & botanical PNGs
npm run dev               # Vite dev server (http://localhost:5173)
npm run build             # Type-checks (tsc) & builds dist/
npm test                  # Vitest suite (16/16 passing)
```

## Documentation
- [docs/ENGINE_EVALUATION.md](docs/ENGINE_EVALUATION.md) — Three.js WebGL2 vs Unreal Engine 5 evaluation
- [docs/RESEARCH.md](docs/RESEARCH.md) — Steam App 5211690 research
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture, ballistics & stealth math
- [docs/CONTROLS.md](docs/CONTROLS.md) — Full keyboard/mouse & gamepad reference

## Disclaimer
Fan-made educational replica inspired by **Ghillie Wars** (J2LRG Games / J2Large Games LLC). All textures, audio effects, 3D geometry, and code in this repository are freshly generated or authored for this project; no proprietary Steam assets are redistributed.
