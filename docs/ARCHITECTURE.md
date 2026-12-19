# Architecture — Ghillie Wars Replica (v4)

## High-Level Stack
- **Language**: TypeScript (strict mode, ES2022)
- **3D Engine**: Three.js r172 (WebGL2, `THREE.Sky`, `PMREMGenerator` IBL, `PCFSoftShadowMap`, `ACESFilmicToneMapping`, `EffectComposer` with `UnrealBloomPass`, Filmic Grade & `SMAAPass`)
- **2D Optics & Map**: Dedicated Canvas2D layers for crisp scopes (Mil-Dot / BDC / NVG), binoculars, and 100m grid tactical map
- **Audio**: Web Audio API spatial HRTF graph with surface-specific footsteps (all 13 `SurfaceType`s), bush rustles, twig snaps, ambient rain/birds/waterfall loops, and urban/ravine slapback shot echoes
- **Multiplayer**: Single-port Node.js HTTP + `ws` room server (`server/multiplayerServer.mjs`) with 5-seat rooms, `env_event` sync, 15s post-round 3-map voting, 30s `sessionToken` reconnect (restoring original `clientId`), and `rtc_signal` WebRTC PTT signaling
- **Build & Test**: Vite 6 + Vitest 2 (`22/22` unit tests across `5` suites)

## Directory Layout
```text
GhillieWars-Replica/
├── assets/
│   ├── audio/          # 26 generated 44.1kHz WAV SFX + manifest.json
│   ├── models/         # Character & rifle blueprints.json
│   ├── screenshots/    # v4 captures + before/ (v1) + before-v3/ baselines
│   ├── textures/       # 53 generated 512×512 PBR triplets & alpha botanical cards
│   └── ui/             # SVG logo & scope reticles
├── config/             # Data-driven JSON configs (game, maps, camo, weapons)
├── docs/               # Technical audit, engine evaluation, research, architecture, controls
├── scripts/            # Zero-dependency pure-JS PNG/WAV asset generator
├── server/             # Single-port HTTP + WebSocket 5-player room server
├── src/
│   ├── core/           # Engine, AssetLoader, AudioManager, VoiceChatManager, InputManager, StorageManager
│   ├── entities/       # RifleModel, GhillieCharacter, PlayerController, SniperAI
│   ├── modes/          # MatchManager, MultiplayerClient
│   ├── physics/        # Ballistics, Concealment (pure & unit-tested)
│   ├── types/          # Shared TypeScript interfaces
│   ├── ui/             # MainMenu, CustomizeScreen, OpticsOverlay, HUD, Map, QuickCamo
│   └── world/          # TerrainSystem, FoliageSystem, MapBuilder, ZoneSystem
└── tests/              # Vitest unit tests (22 tests across 5 suites)
```

## Core Formulas & Subsystems
### 1. Ballistics & Scope Zeroing (`src/physics/Ballistics.ts`)
Zero elevation pitch solves exact projectile arc interception at zero distance `d`:
$$\theta = \frac{1}{2}\arcsin\left(\frac{d \cdot g}{v_0^2}\right)$$
Each physics frame uses 3 swept substeps integrating gravity, mild aerodynamic drag, and dynamic wind-gust drift, intersecting segment `(prev, next)` against head/torso/limb hitboxes and terrain/AABB/cylinder/`LogCollider` solids.

### 2. Ecological Foliage, Collision & LOS Taxonomy (`src/world/FoliageSystem.ts`, `src/world/TerrainSystem.ts`)
- **Visual foliage**: 3D curved grass clumps, wildflowers, creeping ivy/moss carpets, dead-leaf litter decals, tiny pebbles.
- **Soft-collision gameplay foliage**: Volumetric 5-card bushes, brambles, thorn shrubs, young pine saplings, 2 fern species, tall shoreline cattail reeds — apply movement drag, shake visually via `uSnipers[5]`, trigger spatial `bush_rustle` / `twig_snap` audio, and obstruct optical sightlines via `getFoliageObstruction(a, b)`.
- **Persistent trails**: 16-slot `uTrailStamps` GPU buffer flattens grass for ~22s after prone/crawling; 240-decal instanced pool leaves visible snow footprints/crawl tracks for 45s.
- **Solid natural cover**: Tree trunks, large boulders (`s > 0.92`), tree stumps, and fallen mossy logs (`LogCollider` horizontal capsules — block bullets & movement, vaultable with `Space`, braceable for rifles).

### 3. Concealment, Weather & AI Spotting (`src/physics/Concealment.ts`, `src/entities/SniperAI.ts`)
Weighted 5-zone camo match (`Head 24%`, `Body 36%`, `Hands 12%`, `Legs 18%`, `Feet 10%`) combined with stance (`prone 1.0`, `kneel 0.82`, `crouch 0.70`, `stand 0.38`), foliage density, live canopy/interior shade, ridge skyline exposure, turning speed, weather visibility (`mist`/`rain`/`heavy_rain`/`snow`/`night`), gunfire flash, and scope glare — fairly capped at **`94%`**. `SniperAI` queries `getFoliageObstruction()` and `computeSpottingChance()` so dense bushes genuinely conceal snipers, while rain masks footsteps and distant shots.
