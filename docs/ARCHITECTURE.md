# Architecture — Ghillie Wars Replica

## High-Level Stack
- **Language**: TypeScript (strict mode, ES2022)
- **3D Engine**: Three.js (WebGL2, `PCFSoftShadowMap`, `ACESFilmicToneMapping`, GPU `InstancedMesh` grass with custom wind sway shader)
- **2D Optics & Map**: Dedicated Canvas2D layers for crisp scopes, binoculars, NVG scanlines, and 100m grid tactical map
- **Audio**: Web Audio API spatial HRTF graph with distance-delayed rifle cracks + 44.1kHz generated WAV effects
- **Multiplayer**: Node.js `ws` WebSocket room server (`server/multiplayerServer.mjs`)
- **Build & Test**: Vite 6 + Vitest 2

## Directory Layout
```text
GhillieWars-Replica/
├── assets/
│   ├── audio/          # 13 generated 44.1kHz WAV SFX + manifest.json
│   ├── models/         # Character & rifle blueprints.json
│   ├── screenshots/    # In-game verification screenshots
│   ├── textures/       # 12 generated 512×512 PNG terrain & alpha foliage cards
│   └── ui/             # SVG logo & scope reticles
├── config/             # Data-driven JSON configs (game, maps, camo, weapons)
├── docs/               # Research, architecture, and controls documentation
├── scripts/            # Zero-dependency pure-JS PNG/WAV asset generator
├── server/             # WebSocket LAN/online room server
├── src/
│   ├── core/           # Engine, AssetLoader, AudioManager, InputManager, StorageManager
│   ├── entities/       # RifleModel, GhillieCharacter, PlayerController, SniperAI
│   ├── modes/          # MatchManager, MultiplayerClient
│   ├── physics/        # Ballistics, Concealment (pure & unit-tested)
│   ├── types/          # Shared TypeScript interfaces
│   ├── ui/             # MainMenu, CustomizeScreen, OpticsOverlay, HUD, Map, QuickCamo
│   └── world/          # TerrainSystem, FoliageSystem, MapBuilder, ZoneSystem
└── tests/              # Vitest unit tests (14 assertions across 4 suites)
```

## Core Formulas
### 1. Ballistics & Scope Zeroing (`src/physics/Ballistics.ts`)
Zero elevation pitch solves exact projectile arc interception at zero distance $d$:
$$\theta = \frac{1}{2}\arcsin\left(\frac{d \cdot g}{v_0^2}\right)$$
Each physics frame uses 3 swept substeps integrating gravity, mild aerodynamic drag, and wind drift, intersecting segment `(prev, next)` against head/torso/limb hitboxes (prioritizing headshots) and terrain/AABB/cylinder colliders.

### 2. 5-Zone Camouflage Concealment (`src/physics/Concealment.ts`)
Weighted zone match against underfoot `SurfaceType`:
- Head: `24%`, Body: `36%`, Hands: `12%`, Legs: `18%`, Feet: `10%`
- Combined with stance silhouette factor (`prone: 1.0`, `crouch: 0.72`, `stand: 0.42`), O(1) spatial hash foliage cover bonus, movement speed penalty, gunfire exposure, and active scope glare exposure.

### 3. AI Detection & Telegraphing (`src/entities/SniperAI.ts`)
Bots compute each candidate's real concealment score, apply line-of-sight raycasting, hear nearby rifle cracks (respecting suppressors), telegraph aiming with visible scope glare so attentive players can spot & counter-snipe, and adapt camo presets to their chosen cover.
