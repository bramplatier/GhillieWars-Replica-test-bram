# Ghillie Wars — Replica (Native Unity 6 HDRP — Windows & Linux Omarchy + Web Reference)

A playable 3D tactical sniper hunt replica inspired by **Ghillie Wars** on Steam ([App ID 5211690](https://store.steampowered.com/app/5211690/Ghillie_Wars/)), built as a **native cross-platform Unity 6 HDRP (`6000.4.10f1`, HDRP 17)** PC game for **Windows x64 (DirectX 12 / Vulkan)** and **Linux x86_64 — Omarchy / Arch + Hyprland (Native Vulkan)** alongside the original Three.js browser reference — **engineered for tense 5-player online hunts** with real **CC0 Poly Haven photogrammetry PBR textures & 3D models**, authoritative lag-compensated hit validation, 3D audio occlusion, and `Low / Medium / High / Ultra` graphics settings.

> *"Equip the environment. Hold still. Take the shot."*

## Native Unity 6 HDRP Showcase — Complete 3D Realism Overhaul (Blender 4.2 + CC0 Photogrammetry · RTX 3060 Ti · 0 Shader Errors)

| Map 1: Dense Forest — Blender M24 SWS, Alpine Firs & Morning Valley Mist | Map 2: Meadow & Countryside — Wildflowers, Woodland Oaks, Barn & Walnut VZ54 |
| :---: | :---: |
| ![Dense Forest & M24 SWS](assets/screenshots/unity/01_dense_forest_rifle.png) | ![Meadow Countryside & VZ54](assets/screenshots/unity/02_meadow_countryside_hedgerows.png) |

| Map 3: Snow Forest & Mountain — 4-Layer Alpine Sniper in 8× FFP Scope + DOPE Card | Prone 4-Layer Woodland Ghillie Concealment & Tripwire Alarm Flare |
| :---: | :---: |
| ![Snow Mountain FFP Scope](assets/screenshots/unity/03_snow_mountain_scope.png) | ![Dense Forest Prone Ghillie](assets/screenshots/unity/04_dense_forest_prone_ghillie.png) |

| Close-Up: Open-Hood 4-Layer 3D Ghillie Operator, Goggles, MOLLE Rig & M24 SWS | Close-Up: Notched-Log Timber Cabin, Photogrammetry Crates, Fire Pit & Forest Ridge |
| :---: | :---: |
| ![Customize Studio](assets/screenshots/unity/05_customize_studio_ghillie.png) | ![Close-Up Cabin & Camp Props](assets/screenshots/unity/07_closeup_cabin_forest.png) |

| Clean 3-Map Tactical Main Menu over Live HDRP Forest Valley |
| :---: |
| ![3-Map Main Menu](assets/screenshots/unity/06_main_menu_3maps.png) |

### Major Overhaul Highlights (`unity-game/` — Windows DX12 `524 MB` & Linux Omarchy Vulkan `503 MB`)
- **Complete 3D Realism Pipeline (Blender 4.2 LTS + CC0 Poly Haven Photogrammetry):**
  - **4-Layer Modular 3D Ghillie Suit & Anatomical Operator (`GhillieCharacterRig.cs` + 7 Blender FBXs):** Matte balaclava, reflective ballistic goggles, open-front draped scout hood, MOLLE plate carrier with 3× 7.62 mag pouches, PRC-152 field radio, war-belt, recon backpack, knee/elbow pads, laced Vibram combat boots, **3D diamond camo rope netting** (`ghillie_burlap`), **340+ individually sculpted curved 3D Hessian burlap jute strips** (`ghillie_hessian`) + tied wooden twigs (`pine_bark_real`), and dynamic wind-animated foliage clusters with rain wetness & field mud wear across all 5 independent camo zones.
  - **High-Poly Hard-Surface Military Sniper Rifles (`SniperRifleRig.cs` + 4 Blender FBXs):** Boolean-recessed ejection ports, stainless bolt bodies, 14-slot beveled MIL-STD-1913 Picatinny rails, 6-flute match barrels, Nightforce/Leupold scopes with throw levers & 4-screw ring mounts, and articulated `Part_BoltHandle`, `Part_Magazine`, `Part_Suppressor`, `Part_MuzzleBrake` & `Part_Bipod` for **M24 SWS**, **M40A3**, oiled **CC0 Walnut VZ54** & **VSS Vintorez**, paired with **1P gloved sniper hands**, 4-stage bolt cycling, spinning **7.62×51mm brass ejection**, and **Machined FFP Christmas-Tree Scope Optics**.
  - **Photogrammetry-Textured Forest & Architecture (`TerrainWorldBuilder.cs`, `EcologicalFoliageSystem.cs`):** 5 Blender-sculpted game-ready trees (`Tree_AlpineFir_A/B/C`, `Tree_WoodlandOak_A/B`) mapped to real photographed CC0 Poly Haven `fir_tree_01_twig` & `tree_small_02_leaves` canopies alongside gnarled photogrammetry `island_tree_01`, GPU-instanced photogrammetry ferns (`fern_02`), shrubs (`shrub_02`, `wild_rooibos_bush`, `pine_sapling_small`), exposed `pine_roots`, `rock_face_01` cliffs, mossy boulders, notched-log `Cabin_Timber_AAA` & X-braced `Watchtower_Ranger_AAA` on leveled terrain pads, and scanned field camp props (`wooden_military_crate`, `ammo_box`, `stone_fire_pit`, `vintage_radio_transceiver`, `wooden_ladder`).
- **Focused on 3 Hand-Crafted Master Maps (Zero Filler Maps):**
  1. **`Dense Forest`**: Deep fallen-leaf woodland floor (`forest_leaves_floor`), winding river ravine with HDRP `LocalVolumetricFog` valley mist, waterfall cliff crags, curving ranger trail, wooden river bridge, log cabin camp & ranger watchtower.
  2. **`Meadow & Countryside`**: Rolling wildflower pasture hills, **5 dense multi-row natural hedgerows (heggen)** with crawl-through ambush gaps & split-rail fences, weathered dry-stone farm walls, muddy farm track, spreading oak copses & abandoned timber barn.
  3. **`Snow Forest & Mountain`**: Towering alpine granite ridges & `rock_face_01` crags, wind-carved snowdrifts, frost-tinted alpine firs, snow-capped boulders, 60s visible snow tracks, alpine lodge & high-altitude watchtower.
- **Windows x64 (DX12 / Vulkan) + Linux Omarchy x86_64 (Native Vulkan):** Native binaries (`unity-game/Builds/Windows/GhillieWars.exe` and `unity-game/Builds/Linux/GhillieWars.x86_64`) with dedicated launchers (`play-unity.bat`, `play-unity-5p.bat`, `play-linux-omarchy.sh`, `play-linux-omarchy-5p.sh`) and [docs/LINUX_OMARCHY_GUIDE.md](docs/LINUX_OMARCHY_GUIDE.md).
- **Hardened Authoritative 5-Player Server (`server/multiplayerServer.mjs`):** Cross-play between Windows, Omarchy Linux, and browser clients with RTT lag-compensated hit validation, 3-map post-round voting (`dense_forest`, `meadow_countryside`, `snow_mountain`), anti-speedhack clamping, token-bucket rate limiting, payload caps, XSS sanitization, room codes, server browser, and reconnect tokens.
- **ACE3-Style Sniper Fieldcraft, Physiology & Dynamic Atmosphere ([docs/IMPROVEMENT_LOG.md](docs/IMPROVEMENT_LOG.md)):**
  - **Live Heart Rate Physiology (`♥ BPM` 56–158):** Sprinting, rolling, and near-miss suppression spike heart rate (subtle heartbeat audio + rhythmic reticle pulse); resting prone or holding breath steadies aim.
  - **Live Laminated DOPE Ballistic Card (`[K]`):** Real-time physics-solved Mil-Dot drop & crosswind holdovers (`100m–500m`) for your active rifle & live crosswind — zero arcade aim lines!
  - **High-Velocity Wood Penetration:** 7.62 NATO sniper rounds (`M24`, `M40A3`, `VZ54`) punch through wooden cabin walls, watchtower planks & split-rail fences with velocity loss, deflection & entry/exit splinters.
  - **Acoustic Shot Masking & 3D Wind Flags:** Lightning + rolling thunderclaps or distant high-altitude recon flyovers open a **-75% noise masking window**; physical 3D red wind ribbons on the watchtower, timber barn & alpine lodge visually show crosswind direction and speed.
  - **Perimeter Tripwire Alarm Flare (`[5]`):** Flank defense synced online (`tripwire_flare`) — pops a bright crimson HDRP magnesium flare when an enemy sniper approaches within `3.2m`, plus **3 fair selectable military reticles** (`FFP Mil-Dot`, `PSO-1 Chevron`, `Night Cross`), **Binocular Spot-Ping (`[F]`)**, **HDRP `LocalVolumetricFog` river valley mist**, and biome atmospheric motes.
- **Tactical Utility AI & Immersion:** 3 AI difficulty tiers (`Recruit / Marksman / Ghost`), Shoot-and-Scoot displacement, lateral sound-triangulated flanking, suppression dive, speed-of-sound distant shot delay, startled bird flocks, water splashes, prone muzzle-blast grass parting, Killcam, rebindable keys, and `Low / Medium / High / Ultra` + opt-in SSGI & Dynamic Upscaling in **SETTINGS**.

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
