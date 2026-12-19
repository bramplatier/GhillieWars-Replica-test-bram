# Ghillie Wars — Replica (v4 Next-Level Stealth, Foliage & 5-Player Overhaul)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), **engineered for tense 5-player online hunts** with ecological interactive vegetation, true bush/foliage line-of-sight blocking, multi-channel PBR rendering, weather gameplay, **Destroyed City**, and multi-layer articulated ghillie camouflage.

> *"Equip the environment. Hold still. Take the shot."*

![Ghillie Wars Main Menu](assets/screenshots/main-menu.png)

## Visual Progression (v1 → v3 → v4)

| v1 Prototype | v3 PBR & 3D Grass | v4 Ecological Foliage & Polish |
| :---: | :---: | :---: |
| ![v1 Menu](assets/screenshots/before/main-menu-v2.png) | ![v3 Menu](assets/screenshots/before-v3/main-menu.png) | ![v4 Menu](assets/screenshots/main-menu.png) |
| ![v1 Studio](assets/screenshots/before/customize-studio-v2.png) | ![v3 Studio](assets/screenshots/before-v3/customize-studio.png) | ![v4 Studio](assets/screenshots/customize-studio.png) |

## v4 Highlights

| Forest Ravine — `Bramble & Thorn Brush` Prone (**94% CONCEALED**) | Destroyed City — Overcast Rain & Enterable Ruins |
| :---: | :---: |
| ![Forest Foliage v4](assets/screenshots/forest-foliage-v4.png) | ![Destroyed City Rain](assets/screenshots/destroyed-city-rain.png) |

| Snow Mountains — Snowfall & Visible Footprints | 5-Player Online Lobby (Modes, Weather & Map Vote) |
| :---: | :---: |
| ![Snow Trails v4](assets/screenshots/snow-trails-v4.png) | ![5P Lobby](assets/screenshots/lobby-5p.png) |

| Live `F1` Scoreboard |
| :---: |
| ![Scoreboard v4](assets/screenshots/scoreboard-v4.png) |

### What's New in v4
- **Full Technical Audit ([docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md))** — Documents every gap audited at `ca95aab` and fixed in v4.
- **53 Multi-Channel PBR & Botanical Textures + 26 44.1kHz Spatial WAVs** (`scripts/generate-assets.mjs`):
  - New botanical alpha cards: `bramble_bush`, `thorn_shrub`, `fern_broad`, `ivy_moss_patch`, `dead_leaves_patch`, `reeds_tall`, `sapling_pine`, `autumn_tuft`, `urban_rubble_strips`.
  - New seamless PBR triplets: `terrain_mud`, `terrain_wood`, `terrain_rubble` (plus softened `terrain_sand` ripples).
  - New audio: footsteps for `leaves`, `mud`, `sand`, `wood`, `metal`, plus `twig_snap`, `bush_rustle`, `rain_loop`, `birds_ambient`, `waterfall_loop`, `rifle_echo_urban`, `bipod_deploy`, `vault_cloth`.
- **Ecological Interactive Vegetation & Full Collision Taxonomy** (`src/world/FoliageSystem.ts`, `src/world/TerrainSystem.ts`):
  - Noise-driven clearings & thickets, under-tree shrub rings, boulder-edge overgrowth, shoreline cattail reeds, fallen mossy logs (`LogCollider` — solid for movement & bullets, vaultable & braceable!), tree stumps, large solid boulders & visual-only pebbles.
  - Real-time multi-sniper grass & bush bending (`uSnipers[5]`), persistent flattened prone/crawl grass trails (`uTrailStamps[16]` recovering over ~22s), soft bush drag/rustling/twig snaps, and **240-decal snow footprints/crawl tracks**.
  - **True Optical LOS Obstruction (`getFoliageObstruction`)**: dense bushes, brambles, thorn shrubs & low pine saplings genuinely block `SniperAI` spotting!
- **Deeper Camouflage, Expanded Movement & Dynamic Weather**:
  - 4 new ghillie materials (`bramble_brush`, `autumn_leaves`, `mud_bark`, `urban_rubble`), color-matched rifle wraps, **3 saved Loadout Presets**, reticle optic selector, and live `shadowFactor`, `skylineExposure`, `turnSpeed`, and `weatherVisibility` wired into `Concealment.ts` (fairly capped at **`94%`**).
  - New mechanics: **`X` Kneel**, **slow silent vs `Shift` fast crawl**, **`Q`/`E` prone evasion roll**, **`Space` obstacle vaulting**, and automatic **`BIPOD` / `BRACED`** sway & recoil reduction.
  - Selectable **`WeatherType`** (`clear`, `overcast`, `mist`, `rain`, `heavy_rain`, `snow`) + `morning` time-of-day: fog cuts spotting range, rain masks footsteps & adds wet PBR sheen + rain streaks, snow activates footprints/trails on any map, dynamic wind gusts sync foliage, audio & ballistics.
- **New Map: `Destroyed City` + Map Polish**:
  - Enterable ruined buildings (Central Hotel, East & West Apartment Blocks) with real doorways, braceable sniper windows, ladders, rooftops, rubble barricades & overgrown park corners — plus an enterable wooden ranger cabin in `Forest Ravine`.
- **Complete 5-Player Online Multiplayer** (`host-5p.bat` / `npm run host`):
  - New 5P modes: **Sniper Hunt (BR 1 Life)**, **Team Snipers (2v3)**, **Hide & Seek** (head-start prep for hiders), plus Deathmatch, Tutorial & 1-Mile Shooting Range.
  - **Synced `env_event`** (remote footsteps, bush rustle & twig snaps), **15s post-round 3-Map Vote (`vote_map` → `next_round`)**, **30s reconnect token (restoring original `clientId`)**, **`F1` Scoreboard**, **`Enter` Chat**, **auto-reconnect toast**, opt-in **Push-to-Talk WebRTC Voice (`U`)**, and persisted **Match History** (last 15 matches).

## Quick Start

### Host a 5-Player Online Game (Recommended)
Double-click **`host-5p.bat`** (Windows) or run:
```bash
npm install
npm run host
```
Builds `dist/` and serves both the game and WebSocket multiplayer on **`http://localhost:3001`** (printing your LAN URL for friends). Click **5-Player Online Lobby → Create 5P Room → Copy Invite Link**!

### Local Dev / Build / Tests
```bash
npm install
npm run generate-assets   # Regenerates all 53 PBR/botanical PNGs & 26 WAV audio assets
npm run dev               # Vite dev server (http://localhost:5173)
npm run build             # Type-checks (tsc) & builds dist/
npm test                  # Vitest suite (22/22 passing across 5 suites)
```

## Documentation
- [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md) — Honest v3 → v4 code-level audit
- [docs/ENGINE_EVALUATION.md](docs/ENGINE_EVALUATION.md) — Three.js WebGL2 vs Unreal Engine 5 evaluation
- [docs/RESEARCH.md](docs/RESEARCH.md) — Steam App 5211690 research
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture, ballistics, foliage LOS & stealth math
- [docs/CONTROLS.md](docs/CONTROLS.md) — Full keyboard/mouse & gamepad reference

## Disclaimer
Fan-made educational replica inspired by **Ghillie Wars** (J2LRG Games / J2Large Games LLC). All textures, audio effects, 3D geometry, and code in this repository are freshly generated or authored for this project; no proprietary Steam assets are redistributed.
