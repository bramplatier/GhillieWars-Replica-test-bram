# Ghillie Wars — Replica (Native Unity 6 HDRP Edition + Web Reference)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), now rebuilt as a **native Windows DirectX 12 Unity 6 HDRP (`6000.4.10f1`, HDRP 17) Edition** alongside the original browser/Three.js reference edition — **engineered for tense 5-player online hunts**.

> *"Equip the environment. Hold still. Take the shot."*

## Native Unity 6 HDRP Showcase (`144 FPS` on RTX 3060 Ti · DX12 · 0 Shader Errors)

| Forest Ravine — HDRP Volumetric Morning God Rays & Tall Grass | Prone 5-Zone Woodland Ghillie Concealment & Flattened Grass |
| :---: | :---: |
| ![Unity HDRP Forest Morning](assets/screenshots/unity/01_forest_ravine_morning.png) | ![Unity HDRP Prone Ghillie](assets/screenshots/unity/02_forest_prone_ghillie_conceal.png) |

| Destroyed City — Enterable Ruins, Truck Wrecks & LOS-Blocking Smoke | Snow Mountains — Mil-Dot Scope, Live Rangefinder & Snowfall |
| :---: | :---: |
| ![Unity HDRP Destroyed City Smoke](assets/screenshots/unity/03_destroyed_city_smoke.png) | ![Unity HDRP Snow Scope](assets/screenshots/unity/04_snow_mountains_scope.png) |

| Outdoor 3D Ghillie & Rifle Customize Studio (5 Zones × 13 Camos) | Main Menu & 5-Player Online Lobby over Live HDRP Valley |
| :---: | :---: |
| ![Unity HDRP Customize Studio](assets/screenshots/unity/05_customize_studio_ghillie.png) | ![Unity HDRP Main Menu](assets/screenshots/unity/06_main_menu_lobby.png) |

### Unity 6 HDRP Edition Highlights (`unity-game/`)
- **Native HDRP 17 Rendering (DirectX 12):** Physically Based Sky, Volumetric Clouds, Volumetric Fog with directional god-ray scattering, GTAO (`ScreenSpaceAmbientOcclusion`), Contact Shadows, Screen-Space Reflections (water & rain), Temporal Anti-Aliasing, and ACES Filmic Tonemapping.
- **1024×1024 PBR Assets & Native Unity Terrain (`scripts/generate-unity-assets.mjs`):** 56 deterministic 1024px textures (11 seamless Albedo + Normal + packed HDRP `MaskMap` [`R=Metallic, G=AO, B=Detail, A=Smoothness`] triplets + 19 alpha-cutout botanical/ghillie cards + `water_normals`, `smoke_puff`, `scope_vignette`, `footprint_decal`) and 31 spatial 44.1kHz WAVs.
- **Interactive Ecological Foliage (`EcologicalFoliageSystem.cs`):** GPU-instanced multi-species grass, ferns, brambles, thorn shrubs, young pine saplings, cattail reeds, branching 11-tier pines & oaks, fallen logs, stumps, and rock-edge overgrowth. Up to **5 snipers** bend & flatten grass (recovering over ~22s), shake bushes with soft movement drag + rustle/twig snaps, stamp snow/mud footprints, and hide behind true optical LOS-blocking thickets and `[4]` Smoke Canisters.
- **Multi-Layer 5-Zone Ghillie & Genuine Concealment:** Customize Head, Body, Hands, Legs & Feet across all **13 camo patterns** (`camoConfig.json`), camo-matched rifle foliage wraps, 4 sniper rifles (`M24 SWS`, `M40A3`, `VZ54`, `VSS Vintorez`), rain wetness, and multi-factor concealment (`ConcealmentSystem.cs`, capped fairly at `94%`, zero UAV/wallhacks).
- **Complete Tactical Movement & Ballistics:** Stand, Crouch (`C`), Kneel (`X`), Prone (`Z`), slow/fast/directional crawl, Prone Roll (`Q/E`), Vault (`Space`), Climbable Ladders, auto `BIPOD`/`BRACED`, Freelook (`Alt`), Binoculars (`B`), variable zoom (`4x/8x/12x`), zeroing (`100m–1609m`), gravity bullet drop + quadratic drag + wind drift, breath inhale/exhale, `[3]` Distraction Stone, `[4]` LOS-blocking Smoke Canister, supersonic vapor wake & skippable slow-mo Bullet Cam.
- **Native 5-Player Online Multiplayer (`UnityMultiplayerClient.cs`):** Direct C# `ClientWebSocket` speaking the exact protocol of `server/multiplayerServer.mjs` (`ws://localhost:3001/ws`) — rooms, server browser, room codes, ready status, 20Hz player sync, `env_event` relay, PvP hits, spectator mode, `Tab`/`F1` scoreboard, `Enter` chat, reconnect tokens, and post-round 3-map voting.
- **8 Maps & 6 Modes + Fair Progression:** `Forest Ravine`, `Meadows`, `Snow Mountains`, `Factory Desert`, `Coast & Dunes`, `Destroyed City`, `Training Clearing`, and `1-Mile Shooting Range` across Battle Royale (Sniper Hunt), Team Snipers (2v3), Hide & Seek, Deathmatch, Target Hunt & Range — with persisted XP/levels, stats, achievements, 3 loadout presets & match history (zero pay-to-win).

### Quick Start — Native Unity 6 HDRP Edition
- **Play Solo (already built locally on `D:`):** Double-click **`play-unity.bat`** (runs `unity-game\Builds\GhillieWars.exe`).
- **Host / Play 5-Player Online:** Double-click **`play-unity-5p.bat`** (starts `server/multiplayerServer.mjs` on `ws://localhost:3001/ws` and opens `GhillieWars.exe` — click **5P ONLINE LOBBY → CONNECT → CREATE 5P ROOM**).
- **Rebuild from Unity 6 (`6000.4+`):**
  ```bash
  node scripts/generate-unity-assets.mjs   # Regenerate all 56 HDRP textures + copy 31 WAVs & configs
  ```
  Then open `unity-game/` in Unity 6 and click **Ghillie Wars → Build All (Import, Materials, Scene & Windows .exe)** (or headless CLI `-executeMethod GhillieWarsBuilder.BuildAll`).

---

## Web / Three.js Reference Edition (v5)

![Ghillie Wars Main Menu](assets/screenshots/main-menu.png)

## v5 RTX-Style Realism & Tactical Showcase

| Destroyed City — Rain Puddles, Vehicle Wreck & Volumetric Smoke | Forest Ravine — Morning God Rays & Backlit SSS Grass |
| :---: | :---: |
| ![Destroyed City v5 Smoke](assets/screenshots/destroyed-city-v5-smoke.png) | ![Forest Morning SSS v5](assets/screenshots/forest-morning-sss-v5.png) |

| Snow Mountains — Snow-Capped Boulders & Near-Invisible Alpine Camo |
| :---: |
| ![Snow Mountains v5](assets/screenshots/snow-mountains-v5.png) |

### What's New in v5
- **Screen-Space Volumetric Sun Shafts ("God Rays") & `ULTRA` Tier** ([Engine.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/core/Engine.ts)): 10-tap sun-aligned radial scatter pass that flares naturally through trees & morning mist when facing the sun (auto-fades at night/rain/NVG), plus **`ULTRA (4K Shadows)`** (`4096×4096` shadow map).
- **Reflective Rainwater Puddles + Animated Ripple Rings** ([TerrainSystem.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/world/TerrainSystem.ts)): Flat basins collect shimmering sky-reflecting rainwater (`roughness = 0.04`) with concentric expanding raindrop ripples, plus cracked weathered concrete/asphalt with zero grid seams.
- **Backlit Foliage Subsurface Scattering (SSS) & Snow-Capped Boulders** ([FoliageSystem.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/world/FoliageSystem.ts), [MapBuilder.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/world/MapBuilder.ts)): Finer 8-blade tapered 3D grass clumps & alpha foliage transmit warm backlit sunlight; rocks in snowy weather automatically receive frosted world-up snow caps.
- **Upgraded `Destroyed City` Ruins & Fixed Inward Spawn Facing**: Multi-part burned-out military truck wrecks with peek-through cab pillars, curved khaki sandbag sniper nests (automatic **`BRACED`** kneeling cover!), jagged broken parapets, protruding rusted steel rebar, tilted streetlamps, and soft rising crater smoke plumes. Fixed inward spawn yaw (`Math.atan2(x, z)`) across server, player & AI.
- **Tactical Tools, Bullet Cam & Audio Polish** ([MatchManager.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/modes/MatchManager.ts), [TacticalHUD.ts](file:///C:/Users/Brams-kermis/.gemini/antigravity/scratch/GhillieWars-Replica/src/ui/TacticalHUD.ts)):
  - **`[3]` Distraction Stone** (unlimited, 3s cooldown -> arcing pebble, `pebble_clink`, lures AI bots & relays online!).
  - **`[4]` Spotter Smoke Canister** (2/match -> soft radial volumetric smoke screen that **genuinely blocks AI LOS** & relays to all 5 online players!).
  - **Supersonic bullet vapor wake**, boosted dynamic muzzle-flash light, skippable **cinematic slow-motion bullet cam** (solo headshots & `90m+` kills, toggleable in Settings), **breath inhale/exhale audio**, **directional acoustic compass ripple**, and **tactical Kill Ribbons** (`FIRST BLOOD`, `HEADSHOT`, `LONGSHOT`, `BUSH AMBUSH`, `GHOST ELIMINATION`, `+25 XP`).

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
npm run generate-assets   # Regenerates all 53 PBR/botanical PNGs & 31 WAV audio assets
npm run dev               # Vite dev server (http://localhost:5173)
npm run build             # Type-checks (tsc) & builds dist/
npm test                  # Vitest suite (24/24 passing across 5 suites)
```

## Documentation
- [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md) — Honest v3 → v4 code-level audit
- [docs/ENGINE_EVALUATION.md](docs/ENGINE_EVALUATION.md) — Three.js WebGL2 vs Unreal Engine 5 evaluation
- [docs/RESEARCH.md](docs/RESEARCH.md) — Steam App 5211690 research
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture, ballistics, foliage LOS & stealth math
- [docs/CONTROLS.md](docs/CONTROLS.md) — Full keyboard/mouse & gamepad reference

## Disclaimer
Fan-made educational replica inspired by **Ghillie Wars** (J2LRG Games / J2Large Games LLC). All textures, audio effects, 3D geometry, and code in this repository are freshly generated or authored for this project; no proprietary Steam assets are redistributed.
