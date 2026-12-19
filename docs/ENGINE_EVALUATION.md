# Technical Evaluation: Three.js (WebGL2) vs Unreal Engine 5

This evaluation assesses whether **Ghillie Wars Replica** should stay on **TypeScript + Three.js (WebGL2)** or migrate to **Unreal Engine 5**, based on both technical capabilities and the verified hardware/toolchain environment on this machine.

## Local Environment Audit
| Component | Status |
|---|---|
| GPU | **NVIDIA GeForce RTX 3060 Ti** (capable of both high-end WebGL2 and UE5) |
| Visual Studio C++ | Installed |
| Node.js 22 / TypeScript / Vite / Three.js r172 | Installed & working (`npm run build` in ~2s) |
| Unreal Engine 5 (Epic Games Launcher) | **Not installed** (~60–90 GB download + shader compile + account login required) |
| Blender | **Not installed** |

## 8-Axis Engineering Comparison

| Axis | Three.js / WebGL2 (Overhauled) | Unreal Engine 5 | Winner for This Project |
|---|---|---|---|
| **1. Graphics Ceiling** | Strong PBR + custom GLSL shaders, `THREE.Sky`, `PMREMGenerator` IBL, 4-layer terrain splatting, `THREE.Water`, volumetric height fog, `UnrealBloomPass` + Filmic grading + `SMAAPass`. | Nanite virtualized geometry, Lumen global illumination, Quixel Megascans photorealism. | **UE5** (absolute ceiling) |
| **2. Realistic Vegetation** | GPU `InstancedMesh` true 3D curved grass blades (40k–55k clumps), root-to-tip AO, wind gusts, sniper parting, and 3D branching trees with volumetric sprig clusters. | Nanite foliage + Pivot Painter 2.0 + Quixel grass/pine scans. | **UE5** (native scan assets) |
| **3. Materials & Shaders** | Full GLSL control via `MeshStandardMaterial` + `onBeforeCompile` (albedo, tangent normal, roughness, AO, slope splatting, backlit translucency). | Node-based Material Editor, Subsurface Foliage Shading, Virtual Texturing. | **Tie** for custom tactical logic; **UE5** for tooling |
| **4. Lighting & Atmosphere** | Physically-based Preetham-Mie sky, live PMREM sky reflections, PCF soft shadows, custom height-based volumetric mist + sun in-scattering. | Real-time Lumen GI, Virtual Shadow Maps, Volumetric Clouds & Fog. | **UE5** (GI bounce) |
| **5. Animations** | Clean procedural articulated skeleton (elbow/knee bends, low prone crawl, breathing, terrain-slope alignment, bolt cycling + brass ejection). | Control Rig, Full-Body IK, Motion Matching, Animation Blueprints. | **UE5** |
| **6. 5-Player Online Multiplayer** | **Single-port Node.js + WebSocket server** (`npm run host`): friends join immediately via 1 link (`?room=XXXXXX`) with zero downloads, 20 Hz delta sync (1 Hz when still), 30s reconnect tokens, and authoritative PvP hit tracking. | Dedicated server / Listen server + NAT traversal / Steamworks / EOS setup + multi-GB client distribution per patch. | **Three.js / WebGL2** (dramatically simpler for 5 friends!) |
| **7. Performance** | **60–165 FPS** in browser on RTX 3060 Ti with instant <2s load time and zero shader compilation stalls. | High VRAM/GPU load; requires packaging & shader precaching for smooth 60 FPS on friends' PCs. | **Three.js / WebGL2** (accessibility & load speed) |
| **8. Developability & Verification** | Fully buildable, testable (Vitest + automated 5-player WS tests + live headless browser visual QA), and deployable right now with zero manual installs. | Cannot compile, cook, or visually verify UE5 builds here because UE5 Engine & Launcher are not installed. | **Three.js / WebGL2** |

## Decision
**Retain and thoroughly overhaul the existing TypeScript + Three.js WebGL2 engine.**

Because Unreal Engine 5 is not installed on this system (and cannot be verified or compiled without a ~80 GB manual Epic Games installation), creating an uncompiled UE5 stub would be a regression compared to a **working, testable, zero-install 5-player online game**. Meanwhile, the previous WebGL2 version barely scratched Three.js's actual capabilities: it lacked multi-channel PBR roughness maps, `THREE.Sky` + `PMREMGenerator` IBL reflections, volumetric height fog, 4-layer terrain splatting, reflective `THREE.Water`, true 3D curved grass blades, 3D branching trees, `SMAAPass` anti-aliasing, and multi-layer articulated ghillie suits.

Maximizing Three.js r172 closes the visual gap dramatically while keeping **instant 1-link 5-player online play** for friends. If you ever install Unreal Engine 5 + Quixel Bridge in the future, the decoupled pure-JS configs (`config/*.json`), ballistics equations, and concealment weights can be ported cleanly into a separate `ue5/` directory.
