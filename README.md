# Ghillie Wars — Replica (Native Unity 6 HDRP — Windows & Linux Omarchy + Web Reference)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), built as a **native cross-platform Unity 6 HDRP (`6000.4.10f1`, HDRP 17)** PC game for **Windows x64 (DirectX 12 / Vulkan)** and **Linux x86_64 — Omarchy / Arch + Hyprland (Native Vulkan)** alongside the original Three.js browser reference — **engineered for tense 5-player online hunts** with real **CC0 Poly Haven photogrammetry PBR textures & 3D models**, authoritative lag-compensated hit validation, 3D audio occlusion, and `Low / Medium / High / Ultra` graphics settings.

> *"Equip the environment. Hold still. Take the shot."*

## Native Unity 6 HDRP + Poly Haven Photogrammetry Showcase (`124 FPS` on RTX 3060 Ti · 0 Shader Errors)

| Forest Ravine — Photogrammetry Forest Floor & Morning God Rays | Prone 5-Zone Woodland Ghillie (Slope-Aligned IK & Flattened Grass) |
| :---: | :---: |
| ![Unity HDRP Forest Morning](assets/screenshots/unity/01_forest_ravine_morning.png) | ![Unity HDRP Prone Ghillie](assets/screenshots/unity/02_forest_prone_ghillie_conceal.png) |

| Destroyed City — Photogrammetry Barriers, Crates, Wrecks & Smoke | Snow Mountains — Photogrammetry Snow, Mil-Dot Scope & Rangefinder |
| :---: | :---: |
| ![Unity HDRP Destroyed City Smoke](assets/screenshots/unity/03_destroyed_city_smoke.png) | ![Unity HDRP Snow Scope](assets/screenshots/unity/04_snow_mountains_scope.png) |

| New Map: Misty Swamp — Marsh Ferns, Reeds, Moss Rocks & Mist | Outdoor 3D Ghillie & Rifle Customize Studio (5 Zones × 13 Camos) |
| :---: | :---: |
| ![Unity HDRP Misty Swamp](assets/screenshots/unity/07_misty_swamp_photogrammetry.png) | ![Unity HDRP Customize Studio](assets/screenshots/unity/05_customize_studio_ghillie.png) |

| Main Menu (10 Maps · Settings · 5P Online Lobby · Stats) |
| :---: |
| ![Unity HDRP Main Menu](assets/screenshots/unity/06_main_menu_lobby.png) |

### Cross-Platform Realism Overhaul Highlights (`unity-game/`)
- **Windows x64 (DX12 / Vulkan) + Linux Omarchy x86_64 (Native Vulkan):** Native binaries for both Windows (`unity-game/Builds/Windows/GhillieWars.exe`) and **Omarchy Linux / Arch + Hyprland** (`unity-game/Builds/Linux/GhillieWars.x86_64`), with dedicated launchers (`play-unity.bat`, `play-unity-5p.bat`, `play-linux-omarchy.sh`, `play-linux-omarchy-5p.sh`) and [docs/LINUX_OMARCHY_GUIDE.md](docs/LINUX_OMARCHY_GUIDE.md).
- **Real CC0 Photogrammetry PBR Assets (*Powered by [Poly Haven](https://polyhaven.com)*):** 11 photoscanned seamless PBR ground/surface sets (`forest_floor`, `leafy_grass`, `mud_forest`, `mossy_rock`, `snow_02`, `coast_sand_01`, `concrete_floor_worn_001`, `rubble`, `bark_brown_01`, `wood_planks_dirt`, `rusty_metal_02`) auto-packed into Unity HDRP `MaskMap`s + 9 real CC0 photogrammetry 3D FBX models (`boulder_01`, `rock_moss_set_01`, `dead_tree_trunk`, `tree_stump_01`, `grass_medium_01`, `concrete_road_barrier`, `old_military_crate`, `Barrel_01`, `street_lamp_01`).
- **Native HDRP 17 Rendering & Live Graphics Settings (`Low / Medium / High / Ultra`):** Physically Based Sky, Volumetric Clouds, Volumetric Fog god rays, GTAO, Contact Shadows, SSR, TAA, ACES Tonemapping — configurable live in the **SETTINGS** tab alongside FOV, mouse sensitivity, master volume, and 3D Audio Occlusion.
- **Interactive Ecological Foliage & 10 Tactical Maps:** `Forest Ravine`, `Meadows`, `Snow Mountains`, `Factory Desert`, `Coast & Dunes`, `Destroyed City`, **`Misty Swamp`**, **`Rocky Mountains`**, `Training Clearing`, and `1-Mile Shooting Range`. Up to 5 snipers flatten/bend grass (~22s recovery), rustle/snap bushes, stamp snow/mud tracks, and hide behind true optical LOS-blocking thickets and `[4]` Smoke Canisters.
- **Sculpted 5-Zone Ghillie Rig, Slope-Conforming Prone IK & 3D Audio Occlusion:** Articulated limbs, chest rig & draped hood/mantle, hillside normal-conforming prone alignment, raycast LowPass wall/hill audio occlusion + environmental reverb zones (`Forest`, `Alley`, `Mountains`, `Plain`), and realistic stepped ballistics + bullet cam.
- **Authoritative Lag-Compensated 5-Player Server (`server/multiplayerServer.mjs`):** Cross-play between Windows, Omarchy Linux, and browser clients with RTT `ping`/`pong`, 1.5s rolling position history buffers, server-side rewind hit validation (`verifyLagCompensatedHit`), anti-spoof rejection, room codes, server browser, map voting, spectator mode & reconnect tokens.

### Quick Start — Windows & Linux Omarchy
- **Windows Solo:** Double-click **`play-unity.bat`**
- **Windows 5P Online Host:** Double-click **`play-unity-5p.bat`**
- **Linux / Omarchy Solo (Vulkan):** `chmod +x play-linux-omarchy.sh && ./play-linux-omarchy.sh`
- **Linux / Omarchy 5P Online Host:** `chmod +x play-linux-omarchy-5p.sh && ./play-linux-omarchy-5p.sh`
- **Research & Omarchy Docs:**
  - [docs/SECTION22_AAA_DEEP_RESEARCH.md](docs/SECTION22_AAA_DEEP_RESEARCH.md) — Section 22 12-game AAA benchmark study, Utility AI, barrel folding, speed-of-sound audio, SSGI/FSR2 & security hardening
  - [docs/TECHNICAL_RESEARCH_AND_OVERHAUL_PLAN.md](docs/TECHNICAL_RESEARCH_AND_OVERHAUL_PLAN.md) — Full audit, 7-engine comparison matrix, rendering/physics/multiplayer research & asset plan
  - [docs/LINUX_OMARCHY_GUIDE.md](docs/LINUX_OMARCHY_GUIDE.md) — Arch/Omarchy Vulkan drivers, Hyprland `windowrulev2` rules & cross-play guide
- **Rebuild Both Platforms in Unity 6 (`6000.4+` with Windows & Linux Build Support):**
  ```bash
  node scripts/fetch-polyhaven-assets.mjs   # Fetch CC0 Poly Haven photogrammetry PBR sets & FBX models
  ```
  Then open `unity-game/` in Unity 6 and click **Ghillie Wars → Build Cross-Platform All (Photogrammetry + Windows .exe + Linux Omarchy Vulkan)**.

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
