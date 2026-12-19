import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { HeightFogUniforms } from '../core/Engine';
import type { MapConfig, Stance, Vec3 } from '../types/game';
import type { TerrainSystem } from './TerrainSystem';

function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast smooth 2D noise for ecological clearings, thickets & moisture belts
function ecoHash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function ecoNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const n00 = ecoHash(ix, iz, seed);
  const n10 = ecoHash(ix + 1, iz, seed);
  const n01 = ecoHash(ix, iz + 1, seed);
  const n11 = ecoHash(ix + 1, iz + 1, seed);
  return n00 + (n10 - n00) * sx + (n01 - n00) * sz + (n00 - n10 - n01 + n11) * sx * sz;
}

export interface GameplayFoliageVolume {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  opacity: number; // Optical occlusion 0.35..0.92
  kind: 'bush' | 'bramble' | 'thorn' | 'sapling' | 'reed' | 'fern';
}

export interface BrushInteractionResult {
  inBush: boolean;
  dragMultiplier: number;
  rustleIntensity: number;
  twigSnapChance: number;
  foliageDensity: number;
}

const MAX_SNIPERS = 5;
const MAX_TRAIL_STAMPS = 16;
const MAX_SNOW_PRINTS = 240;

/**
 * Ecological Interactive Botanical System (v4):
 *  - Noise-driven natural clearings, dense thickets, under-tree shrub rings,
 *    boulder-edge overgrowth & shoreline reed belts.
 *  - Full Taxonomy: Visual foliage (grass, wildflowers, moss, dead leaves),
 *    Soft-Collision Gameplay Foliage (bushes, brambles, thorn shrubs, saplings,
 *    broad/cluster ferns, tall reeds -> drag, rustle, twig snap, LOS obstruction!),
 *    Solid-Collision Natural Cover (tree trunks, fallen mossy logs, stumps, large boulders).
 *  - Interactive GPU Shaders: up to 5 snipers parting grass & bushes simultaneously +
 *    16 persistent flattened grass/fern trail stamps that recover gradually over 22s.
 *  - Visible snow footprints & prone crawl tracks ring buffer.
 */
export class FoliageSystem {
  readonly group = new THREE.Group();
  private readonly densityGrid = new Map<string, number>();
  private readonly bushGrid = new Map<string, GameplayFoliageVolume[]>();
  private readonly canopyShadeGrid = new Map<string, { x: number; z: number; r: number }[]>();
  private readonly twigGrid = new Set<string>();
  private readonly cellSize = 5;
  private readonly windUniforms: { value: number }[] = [];
  private readonly windScaleUniform = { value: 1.0 };
  private readonly dynamicSmokes: { x: number; y: number; z: number; radius: number; expiresAt: number }[] = [];
  private lastElapsedSec = 0;

  // Multi-sniper bending (local player + up to 4 nearest remotes/bots)
  private readonly sniperUniforms: THREE.Vector4[] = Array.from(
    { length: MAX_SNIPERS },
    () => new THREE.Vector4(9999, 0, 9999, 0)
  );
  // Persistent flattened grass trail stamps (xyz = world pos, w = 0..1 flatten strength)
  private readonly trailStamps: THREE.Vector4[] = Array.from(
    { length: MAX_TRAIL_STAMPS },
    () => new THREE.Vector4(9999, 0, 9999, 0)
  );
  private trailCursor = 0;
  private lastStampTime = -10;

  // Snow footprint / crawl trail instanced ring-buffer
  private snowPrintsMesh: THREE.InstancedMesh | null = null;
  private snowPrintAges: Float32Array = new Float32Array(MAX_SNOW_PRINTS);
  private snowPrintCursor = 0;
  private snowPrintEnabled = false;
  private readonly tmpDummy = new THREE.Object3D();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpNorm = new THREE.Vector3();

  constructor(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    densityScale = 1.0,
    private readonly fogUniforms?: HeightFogUniforms
  ) {
    const rng = seededRng(map.id.length * 104729 + map.treeCount * 97 + 42);
    const rockAnchors = this.buildRocksLogsAndStumps(terrain, map, assetLoader, rng);
    const treeAnchors = this.buildBranching3DTrees(terrain, map, assetLoader, rng);
    this.buildEcologicalUndergrowth(terrain, map, assetLoader, rng, densityScale, treeAnchors, rockAnchors);
    this.buildGroundDecorPatches(terrain, map, assetLoader, rng, treeAnchors, rockAnchors);
    this.build3DGrassBlades(terrain, map, rng, densityScale);
    this.buildWildflowerReeds(terrain, map, assetLoader, rng, densityScale);
    this.initSnowPrintPool(map.id === 'snow_mountains' || map.hasSnowfall);
  }

  private initSnowPrintPool(enableInitially: boolean): void {
    this.snowPrintEnabled = enableInitially;
    const geo = new THREE.CircleGeometry(0.18, 8);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#7a8ea3',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const inst = new THREE.InstancedMesh(geo, mat, MAX_SNOW_PRINTS);
    inst.frustumCulled = false;
    this.tmpDummy.position.set(0, -999, 0);
    this.tmpDummy.scale.set(0.01, 0.01, 0.01);
    this.tmpDummy.updateMatrix();
    for (let i = 0; i < MAX_SNOW_PRINTS; i++) {
      inst.setMatrixAt(i, this.tmpDummy.matrix);
      this.snowPrintAges[i] = 999;
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.visible = enableInitially;
    this.snowPrintsMesh = inst;
    this.group.add(inst);
  }

  setSnowPrintsEnabled(enabled: boolean): void {
    this.snowPrintEnabled = enabled;
    if (this.snowPrintsMesh) this.snowPrintsMesh.visible = enabled;
  }

  recordSnowPrint(x: number, y: number, z: number, yaw: number, normal: Vec3, isProne: boolean): void {
    if (!this.snowPrintEnabled || !this.snowPrintsMesh) return;
    const i = this.snowPrintCursor;
    this.snowPrintCursor = (this.snowPrintCursor + 1) % MAX_SNOW_PRINTS;
    this.snowPrintAges[i] = 0;

    this.tmpNorm.set(normal.x, normal.y, normal.z).normalize();
    this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpNorm);
    const yawQ = new THREE.Quaternion().setFromAxisAngle(this.tmpUp, yaw);
    this.tmpQuat.multiply(yawQ);

    this.tmpDummy.position.set(x, y + 0.035, z);
    this.tmpDummy.quaternion.copy(this.tmpQuat);
    if (isProne) this.tmpDummy.scale.set(1.7, 1, 3.0);
    else this.tmpDummy.scale.set(0.75, 1, 1.35);
    this.tmpDummy.updateMatrix();
    this.snowPrintsMesh.setMatrixAt(i, this.tmpDummy.matrix);
    this.snowPrintsMesh.instanceMatrix.needsUpdate = true;
  }

  setWindScale(scale: number): void {
    this.windScaleUniform.value = Math.max(0.25, Math.min(2.5, scale));
  }

  setSniperPosition(x: number, y: number, z: number, radius = 1.35): void {
    this.sniperUniforms[0].set(x, y, z, radius);
  }

  updateSnipers(list: { x: number; y: number; z: number; radius: number }[]): void {
    for (let i = 0; i < MAX_SNIPERS; i++) {
      const s = list[i];
      if (s) this.sniperUniforms[i].set(s.x, s.y, s.z, s.radius);
      else this.sniperUniforms[i].set(9999, 0, 9999, 0);
    }
  }

  recordTrailStamp(x: number, y: number, z: number, strength: number, elapsedSec: number): void {
    if (elapsedSec - this.lastStampTime < 0.28) return;
    // Reuse nearest active stamp if within 0.9m so prone players keep refreshing one spot
    for (let i = 0; i < MAX_TRAIL_STAMPS; i++) {
      const s = this.trailStamps[i];
      if (s.w > 0.2 && Math.hypot(s.x - x, s.z - z) < 0.9) {
        s.set(x, y, z, Math.max(s.w, Math.min(1, strength)));
        this.lastStampTime = elapsedSec;
        return;
      }
    }
    this.trailStamps[this.trailCursor].set(x, y, z, Math.min(1, strength));
    this.trailCursor = (this.trailCursor + 1) % MAX_TRAIL_STAMPS;
    this.lastStampTime = elapsedSec;
  }

  getFoliageDensityAt(x: number, z: number): number {
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    let sum = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const w = dx === 0 && dz === 0 ? 1.0 : 0.45;
        sum += (this.densityGrid.get(`${gx + dx},${gz + dz}`) ?? 0) * w;
      }
    }
    return Math.min(1, sum / 5.5);
  }

  /**
   * Returns 0..1 ambient shade factor under mature tree canopies (real concealment!).
   */
  getShadeFactor(x: number, z: number): number {
    const gx = Math.floor(x / 10);
    const gz = Math.floor(z / 10);
    let shade = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.canopyShadeGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const c of list) {
          const d = Math.hypot(x - c.x, z - c.z);
          if (d < c.r) {
            shade = Math.max(shade, (1 - d / c.r) * 0.78);
          }
        }
      }
    }
    return shade;
  }

  /**
   * Soft-collision gameplay query for bushes, brambles, thorn shrubs, saplings & tall reeds.
   */
  sampleBrushInteraction(x: number, y: number, z: number, speed: number, stance: Stance): BrushInteractionResult {
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    let inBush = false;
    let maxOpacity = 0;
    let kind: GameplayFoliageVolume['kind'] = 'bush';

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.bushGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const v of list) {
          if (y > v.y + v.height + 0.35 || y + 1.5 < v.y - 0.3) continue;
          const d = Math.hypot(x - v.x, z - v.z);
          if (d < v.radius * 0.92) {
            inBush = true;
            if (v.opacity > maxOpacity) {
              maxOpacity = v.opacity;
              kind = v.kind;
            }
          }
        }
      }
    }

    const density = this.getFoliageDensityAt(x, z);
    const onTwigs = this.twigGrid.has(`${gx},${gz}`);
    const speedNorm = Math.min(1, speed / 4.2);
    const stanceQuiet = stance === 'prone' ? 0.35 : stance === 'kneel' ? 0.62 : stance === 'crouch' ? 0.72 : 1.0;

    if (!inBush) {
      return {
        inBush: false,
        dragMultiplier: 1.0,
        rustleIntensity: 0,
        twigSnapChance: onTwigs && speed > 1.2 ? 0.09 * speedNorm * stanceQuiet : 0,
        foliageDensity: density
      };
    }

    const drag = kind === 'bramble' ? 0.76 : kind === 'thorn' ? 0.8 : kind === 'sapling' ? 0.82 : 0.88;
    return {
      inBush: true,
      dragMultiplier: drag,
      rustleIntensity: Math.min(1, speedNorm * (0.55 + maxOpacity * 0.45) * stanceQuiet),
      twigSnapChance: (kind === 'bramble' || kind === 'thorn' || onTwigs ? 0.16 : 0.05) * speedNorm * stanceQuiet,
      foliageDensity: Math.max(density, maxOpacity)
    };
  }

  addDynamicSmokeVolume(x: number, y: number, z: number, radius: number, durationSec: number, elapsedSec: number): void {
    this.dynamicSmokes.push({ x, y, z, radius, expiresAt: elapsedSec + durationSec });
  }

  getActiveSmokeCount(): number {
    return this.dynamicSmokes.length;
  }

  /**
   * True optical visibility obstruction through bushes, brambles, thorn shrubs,
   * young pine saplings, tall reeds AND active tactical smoke clouds along segment a -> b.
   * Used directly by SniperAI so dense bushes & smoke genuinely break line-of-sight!
   */
  getFoliageObstruction(a: Vec3, b: Vec3): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2) return 0;

    // Check active tactical smoke screens first (near-total optical occlusion!)
    for (const s of this.dynamicSmokes) {
      if (this.lastElapsedSec > s.expiresAt) continue;
      const ab2 = dx * dx + dy * dy + dz * dz;
      const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.y - a.y) * dy + (s.z - a.z) * dz) / ab2));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      const cz = a.z + dz * t;
      if (Math.hypot(cx - s.x, cy - s.y, cz - s.z) < s.radius * 0.92) {
        return 0.95;
      }
    }

    const steps = Math.min(44, Math.max(6, Math.ceil(dist / 2.2)));
    let occlusion = 0;
    let lastCheckedKey = '';

    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const pz = a.z + dz * t;
      const gx = Math.floor(px / this.cellSize);
      const gz = Math.floor(pz / this.cellSize);
      const key = `${gx},${gz}`;
      if (key === lastCheckedKey) continue;
      lastCheckedKey = key;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = this.bushGrid.get(`${gx + ox},${gz + oz}`);
          if (!list) continue;
          for (const v of list) {
            if (py < v.y - 0.15 || py > v.y + v.height) continue;
            const dXZ = Math.hypot(px - v.x, pz - v.z);
            if (dXZ < v.radius) {
              // Ignore bush directly hugging observer's own eyeballs (can peek out!)
              const fromObs = Math.hypot(v.x - a.x, v.z - a.z);
              const mult = fromObs < v.radius + 0.8 ? 0.3 : 1.0;
              occlusion = 1 - (1 - occlusion) * (1 - v.opacity * 0.72 * mult);
              if (occlusion >= 0.94) return 0.95;
            }
          }
        }
      }
    }
    return occlusion;
  }

  getGameplayBushCount(): number {
    let n = 0;
    for (const list of this.bushGrid.values()) n += list.length;
    return n;
  }

  registerGameplayBush(v: GameplayFoliageVolume): void {
    const key = `${Math.floor(v.x / this.cellSize)},${Math.floor(v.z / this.cellSize)}`;
    let list = this.bushGrid.get(key);
    if (!list) {
      list = [];
      this.bushGrid.set(key, list);
    }
    list.push(v);
    this.recordDensity(v.x, v.z, 1.35 + v.opacity * 0.8);
  }

  addRooftopWeedPatch(
    x: number,
    y: number,
    z: number,
    radius: number,
    count: number,
    assetLoader: AssetLoader
  ): void {
    const mat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('grass_tuft.png'),
      1.8,
      '#8fa666',
      0.32,
      `rooftop_weed_${Math.round(x)}`
    );
    const geo = createCrossedTuftGeometry(1.35, 0.95);
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const rng = seededRng(Math.round(x * 13 + z * 71));
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * radius;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      dummy.position.set(px, y - 0.04, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.72 + rng() * 0.68;
      dummy.scale.set(s, s * (0.65 + rng() * 0.55), s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      this.recordDensity(px, pz, 0.95);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  private recordDensity(x: number, z: number, amount: number): void {
    const key = `${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`;
    this.densityGrid.set(key, (this.densityGrid.get(key) ?? 0) + amount);
  }

  private recordCanopyShade(x: number, z: number, r: number): void {
    const key = `${Math.floor(x / 10)},${Math.floor(z / 10)}`;
    let list = this.canopyShadeGrid.get(key);
    if (!list) {
      list = [];
      this.canopyShadeGrid.set(key, list);
    }
    list.push({ x, z, r });
  }

  /**
   * Solid natural cover: large boulders (solid colliders!), small pebbles (visual-only),
   * fallen mossy logs (solid LogCollider, vaultable, braceable!), and tree stumps.
   */
  private buildRocksLogsAndStumps(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): { x: number; y: number; z: number; r: number }[] {
    const isRange = map.id === 'shooting_range';
    const isCity = map.id === 'destroyed_city';
    const rockCount = isRange ? 150 : isCity ? 180 : 320;
    const rockGeo = new THREE.DodecahedronGeometry(0.68, 2);
    const pos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const f = 0.8 + Math.sin(x * 3.8 + y * 2.1) * 0.14 + Math.cos(z * 3.1) * 0.12;
      pos.setXYZ(i, x * f, y * f * 0.56, z * f);
    }
    rockGeo.computeVertexNormals();

    const rockMat = new THREE.MeshStandardMaterial({
      map: assetLoader.cloneRepeated(isCity ? 'terrain_rubble.png' : 'terrain_rock.png', 1.8, 1.8),
      normalMap: assetLoader.cloneRepeated(isCity ? 'terrain_rubble_n.png' : 'terrain_rock_n.png', 1.8, 1.8),
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: assetLoader.cloneRepeated(isCity ? 'terrain_rubble_r.png' : 'terrain_rock_r.png', 1.8, 1.8),
      roughness: 0.86,
      color: map.id === 'factory_desert' ? '#c8b89a' : map.id === 'snow_mountains' ? '#c6cfd8' : isCity ? '#b4afa4' : '#b2b6b0'
    });

    const dummy = new THREE.Object3D();
    const rockMats: THREE.Matrix4[] = [];
    const rockAnchors: { x: number; y: number; z: number; r: number }[] = [];
    const spread = isRange ? 150 : map.size * 0.45;
    for (let i = 0; i < rockCount; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (46 + rng() * 100) : (rng() - 0.5) * spread * 2;
      const pz = isRange ? -rng() * 1500 : (rng() - 0.5) * spread * 2;
      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 42) continue;
      if (isCity && (Math.abs(px) < 10 || Math.abs(pz) < 10) && rng() < 0.72) continue;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.05) continue;

      const s = 0.45 + rng() * 1.65;
      const sx = s * (0.9 + rng() * 0.45);
      const sy = s * 0.78;
      const sz = s * (0.9 + rng() * 0.45);
      dummy.position.set(px, py + 0.06 * sy, pz);
      dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockMats.push(dummy.matrix.clone());

      // Large rocks get real solid collision & anchor undergrowth; tiny stones stay visual-only
      const effR = 0.58 * Math.max(sx, sz);
      if (s > 0.92 && !isRange) {
        terrain.cylinderColliders.push({
          x: px,
          z: pz,
          radius: effR * 0.82,
          minY: py - 0.5,
          maxY: py + sy * 0.52,
          surface: isCity ? 'rubble' : 'stone',
          vaultable: sy * 0.52 < 1.35
        });
        rockAnchors.push({ x: px, y: py, z: pz, r: effR });
      }
    }
    if (rockMats.length > 0) {
      const inst = new THREE.InstancedMesh(rockGeo, rockMat, rockMats.length);
      rockMats.forEach((m4, i) => inst.setMatrixAt(i, m4));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    // Solid fallen mossy logs (woodland, snow, coast driftwood) — blocks players & bullets, vaultable!
    if (map.id === 'forest_ravine' || map.id === 'snow_mountains' || map.id === 'meadows' || map.id === 'coast_dunes') {
      const logGeo = new THREE.CylinderGeometry(0.28, 0.36, 4.8, 9);
      logGeo.rotateZ(Math.PI / 2);
      const logMat = new THREE.MeshStandardMaterial({
        map: assetLoader.cloneRepeated('bark.png', 2, 1.5),
        normalMap: assetLoader.cloneRepeated('bark_n.png', 2, 1.5),
        roughnessMap: assetLoader.cloneRepeated('bark_r.png', 2, 1.5),
        roughness: 0.92,
        color: map.id === 'coast_dunes' ? '#bfb6a2' : '#b2a08a'
      });
      const logMats: THREE.Matrix4[] = [];
      const count = map.id === 'forest_ravine' ? 42 : map.id === 'snow_mountains' ? 28 : 18;
      for (let i = 0; i < count; i++) {
        const px = (rng() - 0.5) * map.size * 0.78;
        const pz = (rng() - 0.5) * map.size * 0.78;
        const py = terrain.getGroundHeight(px, pz);
        if (py <= map.waterLevel + 0.35) continue;
        const yaw = rng() * Math.PI;
        const s = 0.85 + rng() * 0.55;
        dummy.position.set(px, py + 0.24 * s, pz);
        dummy.rotation.set(0, yaw, (rng() - 0.5) * 0.08);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        logMats.push(dummy.matrix.clone());

        // Register solid LogCollider segment matching exact world endpoints!
        const halfLen = 2.4 * s;
        const dirX = Math.cos(yaw);
        const dirZ = -Math.sin(yaw);
        terrain.logColliders.push({
          ax: px - dirX * halfLen,
          ay: py + 0.26 * s,
          az: pz - dirZ * halfLen,
          bx: px + dirX * halfLen,
          by: py + 0.26 * s,
          bz: pz + dirZ * halfLen,
          radius: 0.32 * s,
          surface: 'wood'
        });
        this.twigGrid.add(`${Math.floor(px / this.cellSize)},${Math.floor(pz / this.cellSize)}`);
        rockAnchors.push({ x: px, y: py, z: pz, r: 1.6 * s });
      }
      if (logMats.length > 0) {
        const inst = new THREE.InstancedMesh(logGeo, logMat, logMats.length);
        logMats.forEach((m4, i) => inst.setMatrixAt(i, m4));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        this.group.add(inst);
      }

      // Solid tree stumps (great crouch/kneel cover & weapon bracing!)
      const stumpGeo = new THREE.CylinderGeometry(0.36, 0.56, 0.95, 9);
      stumpGeo.translate(0, 0.47, 0);
      const stumpMats: THREE.Matrix4[] = [];
      for (let i = 0; i < (map.id === 'forest_ravine' ? 40 : 20); i++) {
        const px = (rng() - 0.5) * map.size * 0.78;
        const pz = (rng() - 0.5) * map.size * 0.78;
        const py = terrain.getGroundHeight(px, pz);
        if (py <= map.waterLevel + 0.4) continue;
        const s = 0.8 + rng() * 0.65;
        dummy.position.set(px, py - 0.08, pz);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        stumpMats.push(dummy.matrix.clone());

        terrain.cylinderColliders.push({
          x: px,
          z: pz,
          radius: 0.44 * s,
          minY: py - 0.3,
          maxY: py + 0.88 * s,
          surface: 'wood',
          vaultable: true
        });
        this.twigGrid.add(`${Math.floor(px / this.cellSize)},${Math.floor(pz / this.cellSize)}`);
      }
      if (stumpMats.length > 0) {
        const inst = new THREE.InstancedMesh(stumpGeo, logMat, stumpMats.length);
        stumpMats.forEach((m4, i) => inst.setMatrixAt(i, m4));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        this.group.add(inst);
      }
    }

    return rockAnchors;
  }

  /**
   * True 3D branching trees placed with ecological clearings & woodland thickets.
   */
  private buildBranching3DTrees(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): { x: number; y: number; z: number; s: number; isOak: boolean }[] {
    const count = map.treeCount;
    if (count <= 0) return [];

    const woodGeo = createBranchingTrunkGeometry();
    const woodMat = new THREE.MeshStandardMaterial({
      map: assetLoader.cloneRepeated('bark.png', 1.4, 3.2),
      normalMap: assetLoader.cloneRepeated('bark_n.png', 1.4, 3.2),
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: assetLoader.cloneRepeated('bark_r.png', 1.4, 3.2),
      roughness: 0.92,
      color: map.id === 'snow_mountains' ? '#b0a498' : '#b8a894'
    });

    const isSnow = map.id === 'snow_mountains';
    const pineCanopyMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('pine_canopy.png'),
      map.windSpeed * 0.35,
      isSnow ? '#cbd9e0' : '#a6c092',
      0.34,
      `pine_can_${map.id}`
    );
    const oakCanopyMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('oak_canopy.png'),
      map.windSpeed * 0.45,
      '#c2d496',
      0.34,
      `oak_can_${map.id}`
    );

    const pineGeo = createVolumetricPineBoughsGeometry();
    const oakGeo = createVolumetricOakBoughsGeometry();

    const trunks: THREE.Matrix4[] = [];
    const pineMatrices: THREE.Matrix4[] = [];
    const oakMatrices: THREE.Matrix4[] = [];
    const treeAnchors: { x: number; y: number; z: number; s: number; isOak: boolean }[] = [];
    const dummy = new THREE.Object3D();

    const isRange = map.id === 'shooting_range';
    const isCity = map.id === 'destroyed_city';
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const px = isRange
        ? (rng() > 0.5 ? 1 : -1) * (54 + rng() * 112)
        : (rng() - 0.5) * map.size * 0.88;
      const pz = isRange ? 20 - rng() * 1620 : (rng() - 0.5) * map.size * 0.88;

      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 80) continue;
      if (map.id === 'tutorial' && Math.abs(px) < 16 && pz > -140 && pz < 25) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px + 42, pz - 14) < 16) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px - 10, pz + 4) < 11) continue;
      if (isCity) {
        // Keep ruined buildings & central avenues clear; grow trees in overgrown parks & outskirts!
        const inPark = Math.hypot(px + 78, pz + 68) < 50 || Math.hypot(px - 78, pz - 68) < 50;
        const onOutskirts = Math.hypot(px, pz) > 106;
        if (!inPark && !onOutskirts) continue;
      }

      // Ecological clearing noise so forests have authentic glades and thick groves!
      if (!isRange && !isCity) {
        const clearing = ecoNoise(px * 0.022, pz * 0.022, 901);
        if (map.id === 'meadows' && clearing < 0.52) continue;
        if (map.id === 'forest_ravine' && clearing < 0.28) continue;
      }

      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.55) continue;
      if (terrain.getNormal(px, pz).y < 0.7) continue;

      const s = 0.88 + rng() * 0.74;
      dummy.position.set(px, py - 0.35, pz);
      dummy.rotation.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
      dummy.scale.set(s, s * (0.92 + rng() * 0.34), s);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      trunks.push(mat4);

      const isOak = !isSnow && (map.id === 'meadows' ? rng() < 0.68 : rng() < 0.38);
      if (isOak) oakMatrices.push(mat4);
      else pineMatrices.push(mat4);

      terrain.cylinderColliders.push({
        x: px,
        z: pz,
        radius: 0.34 * s,
        minY: py - 0.5,
        maxY: py + 6.5 * s,
        surface: 'wood'
      });
      this.recordDensity(px, pz, 1.6);
      this.recordCanopyShade(px, pz, 5.4 * s);
      this.twigGrid.add(`${Math.floor(px / this.cellSize)},${Math.floor(pz / this.cellSize)}`);
      treeAnchors.push({ x: px, y: py, z: pz, s, isOak });
      placed++;
    }

    if (trunks.length === 0) return treeAnchors;

    const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
      if (list.length === 0) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m4, i) => m.setMatrixAt(i, m4));
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    };

    addInst(woodGeo, woodMat, trunks);
    addInst(pineGeo, pineCanopyMat, pineMatrices);
    addInst(oakGeo, oakCanopyMat, oakMatrices);
    return treeAnchors;
  }

  /**
   * Ecological Multi-Species Undergrowth:
   *  - Dense woodland bushes, bramble ambush bushes, thorn shrubs, young pine saplings,
   *    cluster ferns & broad bracken ferns.
   *  - Every instance is registered for soft collision, bush rustling, twig snaps & AI LOS blocking!
   */
  private buildEcologicalUndergrowth(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    densityScale: number,
    treeAnchors: { x: number; y: number; z: number; s: number; isOak: boolean }[],
    rockAnchors: { x: number; y: number; z: number; r: number }[]
  ): void {
    if (map.id === 'factory_desert') return;
    const isRange = map.id === 'shooting_range';
    const isSnow = map.id === 'snow_mountains';
    const isCity = map.id === 'destroyed_city';
    const dScale = Math.max(0.45, Math.min(1.25, densityScale));

    const bushMats: THREE.Matrix4[] = [];
    const brambleMats: THREE.Matrix4[] = [];
    const thornMats: THREE.Matrix4[] = [];
    const saplingMats: THREE.Matrix4[] = [];
    const fernMats: THREE.Matrix4[] = [];
    const fernBroadMats: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    const tryAdd = (
      kind: GameplayFoliageVolume['kind'],
      px: number,
      pz: number,
      minS: number,
      maxS: number,
      baseRadius: number,
      baseHeight: number,
      opacity: number,
      outArr: THREE.Matrix4[]
    ) => {
      if (map.id === 'tutorial' && Math.abs(px) < 11 && pz > -135 && pz < 18) return;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.14) return;
      if (terrain.getNormal(px, pz).y < 0.7) return;
      if (isCity && Math.hypot(px, pz) < 62 && terrain.getSurfaceType(px, pz) === 'concrete' && rng() > 0.25) return;

      const s = minS + rng() * (maxS - minS);
      const sy = s * (0.85 + rng() * 0.34);
      dummy.position.set(px, py - 0.1, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(s, sy, s);
      dummy.updateMatrix();
      outArr.push(dummy.matrix.clone());

      this.registerGameplayBush({
        x: px,
        y: py,
        z: pz,
        radius: baseRadius * s,
        height: baseHeight * sy,
        opacity,
        kind
      });
    };

    // 1. Under-tree organic rings (ferns, brambles, young saplings, bushes!)
    for (const t of treeAnchors) {
      if (isRange) continue;
      const ringCount = map.id === 'forest_ravine' ? 3 : 2;
      for (let k = 0; k < ringCount; k++) {
        const a = rng() * Math.PI * 2;
        const r = 1.9 + rng() * 3.4;
        const px = t.x + Math.cos(a) * r;
        const pz = t.z + Math.sin(a) * r;
        const pick = rng();
        if (isSnow) {
          if (pick < 0.55) tryAdd('sapling', px, pz, 0.78, 1.32, 1.25, 2.7, 0.88, saplingMats);
          else tryAdd('bush', px, pz, 0.75, 1.2, 1.1, 1.35, 0.72, bushMats);
        } else if (pick < 0.28) {
          tryAdd('bramble', px, pz, 0.82, 1.36, 1.25, 1.15, 0.84, brambleMats);
        } else if (pick < 0.52) {
          tryAdd('fern', px, pz, 0.82, 1.32, 0.9, 0.95, 0.52, fernMats);
        } else if (pick < 0.76) {
          tryAdd('fern', px, pz, 0.85, 1.38, 0.98, 1.0, 0.58, fernBroadMats);
        } else {
          tryAdd('sapling', px, pz, 0.72, 1.25, 1.22, 2.6, 0.88, saplingMats);
        }
      }
    }

    // 2. Boulder & fallen-log edge overgrowth
    for (const rk of rockAnchors) {
      if (isRange) continue;
      const n = rng() < 0.65 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const a = rng() * Math.PI * 2;
        const r = rk.r * 0.95 + rng() * 1.1;
        const px = rk.x + Math.cos(a) * r;
        const pz = rk.z + Math.sin(a) * r;
        if (isSnow) tryAdd('bush', px, pz, 0.68, 1.15, 1.05, 1.2, 0.7, bushMats);
        else if (rng() < 0.52) tryAdd('bramble', px, pz, 0.75, 1.25, 1.18, 1.08, 0.82, brambleMats);
        else tryAdd('fern', px, pz, 0.78, 1.22, 0.88, 0.92, 0.54, fernBroadMats);
      }
    }

    // 3. Thicket & hedgerow noise clusters (natural clearings vs dense ambush pockets!)
    const spread = isRange ? 155 : map.size * 0.44;
    const freeCount = Math.round(
      (isRange ? 220 : map.id === 'forest_ravine' ? 760 : map.id === 'meadows' ? 460 : map.id === 'destroyed_city' ? 280 : 320) * dScale
    );
    for (let i = 0; i < freeCount; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (42 + rng() * 115) : (rng() - 0.5) * spread * 2;
      const pz = isRange ? 10 - rng() * 1550 : (rng() - 0.5) * spread * 2;
      if (!isRange) {
        const thicket = ecoNoise(px * 0.032, pz * 0.032, 1207);
        if (thicket < 0.42) continue; // Keep natural clearings open for long sniper sightlines!
      }
      const p = rng();
      if (isSnow) {
        if (p < 0.52) tryAdd('bush', px, pz, 0.78, 1.32, 1.1, 1.35, 0.74, bushMats);
        else tryAdd('sapling', px, pz, 0.72, 1.3, 1.25, 2.75, 0.88, saplingMats);
      } else if (p < 0.28) {
        tryAdd('bush', px, pz, 0.8, 1.42, 1.2, 1.55, 0.82, bushMats);
      } else if (p < 0.54) {
        tryAdd('bramble', px, pz, 0.85, 1.4, 1.28, 1.18, 0.85, brambleMats);
      } else if (p < 0.74) {
        tryAdd('thorn', px, pz, 0.78, 1.35, 1.12, 1.42, 0.76, thornMats);
      } else if (p < 0.88) {
        tryAdd('sapling', px, pz, 0.74, 1.28, 1.24, 2.85, 0.9, saplingMats);
      } else {
        tryAdd('fern', px, pz, 0.78, 1.32, 0.94, 0.98, 0.56, p > 0.94 ? fernBroadMats : fernMats);
      }
    }

    const addInst = (
      list: THREE.Matrix4[],
      geo: THREE.BufferGeometry,
      texFile: string,
      tint: string,
      windFactor: number,
      key: string,
      castShadow = true
    ) => {
      if (list.length === 0) return;
      const mat = this.createAlphaFoliageMaterial(
        assetLoader.getTexture(texFile),
        map.windSpeed * windFactor,
        tint,
        0.32,
        `${key}_${map.id}`
      );
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m4, i) => inst.setMatrixAt(i, m4));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    const domeGeo = createVolumetricBushDomeGeometry(2.25, 1.55);
    const lowDomeGeo = createVolumetricBushDomeGeometry(2.35, 1.18);
    const saplingGeo = createCrossedTuftGeometry(2.35, 3.05);
    const fernGeo = createCrossedTuftGeometry(1.75, 1.08);

    addInst(bushMats, domeGeo, isSnow ? 'snow_tuft.png' : 'bush_foliage.png', isSnow ? '#dce5ef' : '#a8bd86', 0.65, 'bush');
    addInst(brambleMats, lowDomeGeo, 'bramble_bush.png', '#a4ae88', 0.5, 'bramble');
    addInst(thornMats, domeGeo, 'thorn_shrub.png', '#bdb48d', 0.55, 'thorn');
    addInst(saplingMats, saplingGeo, 'sapling_pine.png', isSnow ? '#c8d6de' : '#9eb884', 0.4, 'sapling');
    addInst(fernMats, fernGeo, 'fern_cluster.png', '#9ec27a', 0.8, 'fern_c', false);
    addInst(fernBroadMats, fernGeo, 'fern_broad.png', '#adb87a', 0.78, 'fern_b', false);
  }

  /**
   * Ground-hugging creeping ivy/moss carpets & fallen woodland leaf litter decals.
   */
  private buildGroundDecorPatches(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    treeAnchors: { x: number; y: number; z: number; s: number; isOak: boolean }[],
    rockAnchors: { x: number; y: number; z: number; r: number }[]
  ): void {
    if (map.id === 'snow_mountains' || map.id === 'factory_desert' || map.id === 'shooting_range') return;
    const patchGeo = new THREE.PlaneGeometry(3.2, 3.2);
    patchGeo.rotateX(-Math.PI / 2);

    const ivyMats: THREE.Matrix4[] = [];
    const leafMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const nVec = new THREE.Vector3();
    const q = new THREE.Quaternion();

    const stamp = (px: number, pz: number, s: number, target: THREE.Matrix4[]) => {
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.1) return;
      const n = terrain.getNormal(px, pz);
      nVec.set(n.x, n.y, n.z).normalize();
      q.setFromUnitVectors(up, nVec);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(up, rng() * Math.PI * 2));
      dummy.position.set(px, py + 0.045, pz);
      dummy.quaternion.copy(q);
      dummy.scale.set(s, 1, s * (0.8 + rng() * 0.4));
      dummy.updateMatrix();
      target.push(dummy.matrix.clone());
    };

    for (const t of treeAnchors) {
      stamp(t.x + (rng() - 0.5) * 2.2, t.z + (rng() - 0.5) * 2.2, 0.9 + rng() * 0.95, t.isOak ? leafMats : ivyMats);
    }
    for (const rk of rockAnchors) {
      stamp(rk.x + (rng() - 0.5) * 1.4, rk.z + (rng() - 0.5) * 1.4, 0.72 + rng() * 0.7, ivyMats);
    }

    const addDecals = (mats: THREE.Matrix4[], file: string, opacity: number) => {
      if (mats.length === 0) return;
      const mat = new THREE.MeshStandardMaterial({
        map: assetLoader.getTexture(file),
        transparent: true,
        alphaTest: 0.12,
        opacity,
        roughness: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      const inst = new THREE.InstancedMesh(patchGeo, mat, mats.length);
      mats.forEach((m4, i) => inst.setMatrixAt(i, m4));
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    addDecals(ivyMats, 'ivy_moss_patch.png', 0.92);
    addDecals(leafMats, 'dead_leaves_patch.png', 0.9);
  }

  /**
   * True 3D curved grass blade clumps with rolling wind gusts, multi-sniper parting
   * (uSnipers[5]) & persistent flattened grass trails (uTrailStamps[16])!
   */
  private build3DGrassBlades(
    terrain: TerrainSystem,
    map: MapConfig,
    rng: () => number,
    densityScale: number
  ): void {
    const scale = Math.max(0.3, Math.min(1.25, densityScale));
    const baseCount =
      map.id === 'meadows' ? 28000 :
      map.id === 'forest_ravine' ? 24000 :
      map.id === 'tutorial' ? 20000 :
      map.id === 'coast_dunes' ? 18000 :
      map.id === 'destroyed_city' ? 11000 :
      map.id === 'shooting_range' ? 10000 :
      map.id === 'snow_mountains' ? 10000 :
      7500;
    const targetCount = Math.round(baseCount * scale);

    const geo = create3DGrassClumpGeometry();
    const uTime = { value: 0 };
    this.windUniforms.push(uTime);

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    const fogU = this.fogUniforms;
    const snipersU = this.sniperUniforms;
    const trailsU = this.trailStamps;
    const windScaleU = this.windScaleUniform;

    mat.customProgramCacheKey = () => `grass3d_v4_${map.id}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.35, map.windSpeed * 0.14) };
      shader.uniforms.uWindScale = windScaleU;
      shader.uniforms.uSnipers = { value: snipersU };
      shader.uniforms.uTrailStamps = { value: trailsU };
      if (fogU) {
        shader.uniforms.uFogHeight = fogU.uFogHeight;
        shader.uniforms.uFogFalloff = fogU.uFogFalloff;
        shader.uniforms.uFogStrength = fogU.uFogStrength;
        shader.uniforms.uSunDir = fogU.uSunDir;
        shader.uniforms.uSunScatter = fogU.uSunScatter;
      }

      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform float uWindScale;\nuniform vec4 uSnipers[${MAX_SNIPERS}];\nuniform vec4 uTrailStamps[${MAX_TRAIL_STAMPS}];\nvarying vec3 vBladeWorld;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFac = clamp(position.y / 0.85, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec3 instW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #else
            vec3 instW = vec3(0.0);
          #endif
          // Rolling multi-wave wind gust field
          float gust = sin(uTime * 1.45 + instW.x * 0.14 + instW.z * 0.11) * 0.55 +
                       sin(uTime * 2.8 + instW.x * 0.42 - instW.z * 0.35) * 0.3 + 0.15;
          transformed.x += gust * hFac * hFac * uWind * uWindScale;
          transformed.z += gust * hFac * hFac * uWind * uWindScale * 0.48;
          // Multi-sniper real-time grass parting!
          for (int si = 0; si < ${MAX_SNIPERS}; si++) {
            float sRad = uSnipers[si].w;
            if (sRad > 0.05) {
              vec2 toG = instW.xz - uSnipers[si].xz;
              float dS = length(toG);
              if (dS < sRad && dS > 0.01) {
                float push = (1.0 - dS / sRad) * hFac * 0.5;
                vec2 dir = toG / dS;
                transformed.x += dir.x * push;
                transformed.z += dir.y * push;
                transformed.y -= push * 0.55;
              }
            }
          }
          // Persistent flattened prone/crawl trails (gradual recovery over ~22s!)
          float maxFlat = 0.0;
          for (int ti = 0; ti < ${MAX_TRAIL_STAMPS}; ti++) {
            float fStr = uTrailStamps[ti].w;
            if (fStr > 0.02) {
              float dT = length(instW.xz - uTrailStamps[ti].xz);
              if (dT < 1.15) {
                maxFlat = max(maxFlat, (1.0 - dT / 1.15) * fStr);
              }
            }
          }
          if (maxFlat > 0.01) {
            transformed.y *= mix(1.0, 0.24, maxFlat * hFac);
            transformed.x += maxFlat * 0.22 * hFac;
          }`
        ).replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 bwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            bwp = instanceMatrix * bwp;
          #endif
          bwp = modelMatrix * bwp;
          vBladeWorld = bwp.xyz;`
        );

      if (fogU) {
        shader.fragmentShader =
          `uniform float uFogHeight;\nuniform float uFogFalloff;\nuniform float uFogStrength;\nuniform vec3 uSunDir;\nuniform vec3 uSunScatter;\nvarying vec3 vBladeWorld;\n` +
          shader.fragmentShader.replace(
            '#include <fog_fragment>',
            `// Backlit subsurface scattering translucency (sun glowing through grass blades!)
            vec3 sssDir = normalize(vBladeWorld - cameraPosition);
            float sss = pow(clamp(dot(sssDir, normalize(uSunDir)), 0.0, 1.0), 3.0);
            gl_FragColor.rgb += vec3(0.42, 0.54, 0.16) * sss * 0.36;
            #ifdef USE_FOG
              float vfDist = length(cameraPosition - vBladeWorld);
              float vfH = clamp(exp(-(vBladeWorld.y - uFogHeight) * uFogFalloff), 0.0, 1.0);
              float vfMist = (1.0 - exp(-vfDist * fogDensity * 1.12)) * vfH * uFogStrength;
              float vfSun = pow(max(dot(sssDir, normalize(uSunDir)), 0.0), 5.0);
              vec3 vfCol = mix(fogColor, uSunScatter, vfSun * 0.5);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, vfCol, clamp(vfMist, 0.0, 0.9));
            #endif`
          );
      }
    };

    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];

    const isRange = map.id === 'shooting_range';
    const spreadX = isRange ? 175 : map.size * 0.47;
    const spreadZ = isRange ? 1640 : map.size * 0.47;

    for (let i = 0; i < targetCount; i++) {
      const px = isRange ? (rng() - 0.5) * spreadX : (rng() - 0.5) * spreadX * 2;
      const pz = isRange ? 30 - rng() * spreadZ : (rng() - 0.5) * spreadZ * 2;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.08) continue;

      const surface = terrain.getSurfaceType(px, pz);
      if ((surface === 'concrete' || surface === 'rust' || surface === 'rubble') && rng() > 0.1) continue;
      if (surface === 'stone' && rng() > 0.25) continue;
      if (surface === 'sand' && rng() > 0.34) continue;
      if (surface === 'mud' && rng() > 0.45) continue;

      dummy.position.set(px, py - 0.05, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      const isLush = map.id === 'meadows' || map.id === 'forest_ravine' || map.id === 'tutorial';
      const sXZ = (0.85 + rng() * 0.72) * (isLush ? 1.18 : 0.95);
      const sY = (0.78 + rng() * 0.85) * (isLush ? 1.24 : 0.92);
      dummy.scale.set(sXZ, sY, sXZ);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      const v = rng();
      if (surface === 'snow') {
        c.setRGB(0.66 + v * 0.16, 0.72 + v * 0.14, 0.78 + v * 0.12);
      } else if (surface === 'dry_grass' || surface === 'sand') {
        c.setRGB(0.50 + v * 0.16, 0.44 + v * 0.14, 0.22 + v * 0.08);
      } else if (surface === 'forest_moss' || surface === 'forest_dirt' || surface === 'mud') {
        c.setRGB(0.24 + v * 0.14, 0.36 + v * 0.14, 0.14 + v * 0.08);
      } else {
        c.setRGB(0.30 + v * 0.15, 0.45 + v * 0.15, 0.16 + v * 0.08);
      }
      colors.push(c.clone());
      this.recordDensity(px, pz, 0.52);
    }

    if (matrices.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
      inst.setColorAt(i, colors[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    this.group.add(inst);
  }

  /**
   * Wildflower tufts, dry reeds & tall wetland/coastal cattail reeds near shorelines!
   */
  private buildWildflowerReeds(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    densityScale: number
  ): void {
    if (map.id === 'snow_mountains' || map.id === 'factory_desert') return;
    const count = Math.round(
      (map.id === 'meadows' ? 2800 : map.id === 'forest_ravine' ? 2200 : map.id === 'tutorial' ? 1600 : map.id === 'destroyed_city' ? 650 : 1400) *
      Math.max(0.35, densityScale)
    );
    const flowerMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('wildflower_tuft.png'),
      map.windSpeed,
      '#e8e2bc',
      0.32,
      `wildflower_${map.id}`
    );
    const reedMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('dry_grass_tuft.png'),
      map.windSpeed,
      '#e4d4a2',
      0.32,
      `reed_${map.id}`
    );
    const cattailMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('reeds_tall.png'),
      map.windSpeed * 0.9,
      '#dcd0a2',
      0.3,
      `cattail_${map.id}`
    );

    const flowerMats: THREE.Matrix4[] = [];
    const reedMats: THREE.Matrix4[] = [];
    const cattailMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const isRange = map.id === 'shooting_range';
    const spreadX = isRange ? 155 : map.size * 0.45;
    const spreadZ = isRange ? 1580 : map.size * 0.45;

    for (let i = 0; i < count; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (24 + rng() * 120) : (rng() - 0.5) * spreadX * 2;
      const pz = isRange ? 15 - rng() * spreadZ : (rng() - 0.5) * spreadZ * 2;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.08) continue;
      const surf = terrain.getSurfaceType(px, pz);
      if (surf === 'stone' || surf === 'concrete' || surf === 'rubble') continue;

      dummy.position.set(px, py - 0.08, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      const s = 0.92 + rng() * 0.65;
      dummy.scale.set(s, s * (0.85 + rng() * 0.5), s);
      dummy.updateMatrix();

      // Shoreline / damp belt -> tall wetland cattail reeds (register as soft gameplay cover!)
      if (map.waterLevel > -15 && py < map.waterLevel + 2.2) {
        cattailMats.push(dummy.matrix.clone());
        this.registerGameplayBush({
          x: px,
          y: py,
          z: pz,
          radius: 0.9 * s,
          height: 1.75 * s,
          opacity: 0.62,
          kind: 'reed'
        });
      } else if (rng() < 0.48) {
        flowerMats.push(dummy.matrix.clone());
        this.recordDensity(px, pz, 0.72);
      } else {
        reedMats.push(dummy.matrix.clone());
        this.recordDensity(px, pz, 0.78);
      }
    }

    const geo = createCrossedTuftGeometry(1.55, 1.25);
    const tallGeo = createCrossedTuftGeometry(1.65, 1.95);
    const addMesh = (list: THREE.Matrix4[], g: THREE.BufferGeometry, m: THREE.Material) => {
      if (list.length === 0) return;
      const inst = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((mat4, i) => inst.setMatrixAt(i, mat4));
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };
    addMesh(flowerMats, geo, flowerMat);
    addMesh(reedMats, geo, reedMat);
    addMesh(cattailMats, tallGeo, cattailMat);
  }

  private createAlphaFoliageMaterial(
    mapTex: THREE.Texture,
    windSpeed: number,
    tintHex: string,
    alphaTest: number,
    cacheKey: string
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: mapTex,
      color: new THREE.Color(tintHex),
      alphaTest,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      emissive: new THREE.Color(tintHex),
      emissiveIntensity: 0.14
    });

    const uTime = { value: 0 };
    this.windUniforms.push(uTime);
    const fogU = this.fogUniforms;
    const snipersU = this.sniperUniforms;
    const windScaleU = this.windScaleUniform;

    mat.customProgramCacheKey = () => `alpha_foliage_v4_${cacheKey}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.3, windSpeed * 0.12) };
      shader.uniforms.uWindScale = windScaleU;
      shader.uniforms.uSnipers = { value: snipersU };
      if (fogU) {
        shader.uniforms.uFogHeight = fogU.uFogHeight;
        shader.uniforms.uFogFalloff = fogU.uFogFalloff;
        shader.uniforms.uFogStrength = fogU.uFogStrength;
        shader.uniforms.uSunDir = fogU.uSunDir;
        shader.uniforms.uSunScatter = fogU.uSunScatter;
      }

      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform float uWindScale;\nuniform vec4 uSnipers[${MAX_SNIPERS}];\nvarying vec3 vFolWorld;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFactor = clamp(position.y * 0.55, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec3 fInstW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float phase = instanceMatrix[3][0] * 0.41 + instanceMatrix[3][2] * 0.37;
          #else
            vec3 fInstW = vec3(0.0);
            float phase = 0.0;
          #endif
          float sway = sin(uTime * 1.7 + phase) * 0.65 + sin(uTime * 2.9 + phase * 1.6) * 0.35;
          transformed.x += sway * hFactor * hFactor * uWind * uWindScale;
          transformed.z += cos(uTime * 1.35 + phase) * hFactor * hFactor * uWind * uWindScale * 0.5;
          // Push bushes, ferns & reeds aside when snipers brush through them!
          for (int si = 0; si < ${MAX_SNIPERS}; si++) {
            float sr = uSnipers[si].w;
            if (sr > 0.05) {
              vec2 toF = fInstW.xz - uSnipers[si].xz;
              float df = length(toF);
              if (df < sr + 0.35 && df > 0.01) {
                float p = (1.0 - df / (sr + 0.35)) * hFactor * 0.42;
                vec2 d2 = toF / df;
                transformed.x += d2.x * p;
                transformed.z += d2.y * p;
              }
            }
          }`
        ).replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 fwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            fwp = instanceMatrix * fwp;
          #endif
          fwp = modelMatrix * fwp;
          vFolWorld = fwp.xyz;`
        );

      if (fogU) {
        shader.fragmentShader =
          `uniform float uFogHeight;\nuniform float uFogFalloff;\nuniform float uFogStrength;\nuniform vec3 uSunDir;\nuniform vec3 uSunScatter;\nvarying vec3 vFolWorld;\n` +
          shader.fragmentShader.replace(
            '#include <fog_fragment>',
            `// Backlit subsurface scattering translucency (sun shining through ferns & leaves!)
            vec3 vfDir = normalize(vFolWorld - cameraPosition);
            float fSss = pow(clamp(dot(vfDir, normalize(uSunDir)), 0.0, 1.0), 3.0);
            gl_FragColor.rgb += vec3(0.38, 0.50, 0.16) * fSss * 0.34;
            #ifdef USE_FOG
              float vfDist = length(cameraPosition - vFolWorld);
              float vfH = clamp(exp(-(vFolWorld.y - uFogHeight) * uFogFalloff), 0.0, 1.0);
              float vfMist = (1.0 - exp(-vfDist * fogDensity * 1.12)) * vfH * uFogStrength;
              float vfSun = pow(max(dot(vfDir, normalize(uSunDir)), 0.0), 5.0);
              vec3 vfCol = mix(fogColor, uSunScatter, vfSun * 0.5);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, vfCol, clamp(vfMist, 0.0, 0.9));
            #endif`
          );
      }
    };

    return mat;
  }

  update(elapsedSec: number, dt = 0.016): void {
    this.lastElapsedSec = elapsedSec;
    for (const u of this.windUniforms) u.value = elapsedSec;
    for (let i = this.dynamicSmokes.length - 1; i >= 0; i--) {
      if (elapsedSec > this.dynamicSmokes[i].expiresAt) this.dynamicSmokes.splice(i, 1);
    }

    // Gradually recover flattened grass/fern trail stamps over ~22 seconds!
    const decay = dt / 22.0;
    for (let i = 0; i < MAX_TRAIL_STAMPS; i++) {
      if (this.trailStamps[i].w > 0) {
        this.trailStamps[i].w = Math.max(0, this.trailStamps[i].w - decay);
      }
    }

    // Fade old snow footprints after 45 seconds
    if (this.snowPrintEnabled && this.snowPrintsMesh) {
      let dirty = false;
      for (let i = 0; i < MAX_SNOW_PRINTS; i++) {
        if (this.snowPrintAges[i] < 45) {
          this.snowPrintAges[i] += dt;
          if (this.snowPrintAges[i] >= 45) {
            this.tmpDummy.position.set(0, -999, 0);
            this.tmpDummy.scale.set(0.01, 0.01, 0.01);
            this.tmpDummy.updateMatrix();
            this.snowPrintsMesh.setMatrixAt(i, this.tmpDummy.matrix);
            dirty = true;
          }
        }
      }
      if (dirty) this.snowPrintsMesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * Generates 7 curved, tapered 3D grass blades radiating from a root cluster
 * with vertex-color root-to-tip ambient occlusion.
 */
function create3DGrassClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const blades = 8;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (b % 2) * 0.3;
    const rad = 0.08 + (b % 3) * 0.16;
    const ox = Math.cos(a) * rad;
    const oz = Math.sin(a) * rad;
    const dirX = Math.cos(a + 0.25);
    const dirZ = Math.sin(a + 0.25);
    const sideX = -dirZ;
    const sideZ = dirX;
    const height = 0.56 + (b % 4) * 0.14;
    const width = 0.074;
    const lean = 0.2 + (b % 3) * 0.09;

    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = height * t;
      const bend = lean * t * t;
      const hw = width * 0.5 * (1 - t * 0.88);
      const ao = 0.36 + t * 0.72;

      const cx = ox + dirX * bend;
      const cz = oz + dirZ * bend;
      if (s < segs) {
        positions.push(cx - sideX * hw, y, cz - sideZ * hw);
        positions.push(cx + sideX * hw, y, cz + sideZ * hw);
        normals.push(0, 1, 0, 0, 1, 0);
        colors.push(ao, ao, ao, ao, ao, ao);
      } else {
        positions.push(cx, y, cz);
        normals.push(0, 1, 0);
        colors.push(1.08, 1.08, 1.02);
      }
    }

    indices.push(vOff, vOff + 1, vOff + 2, vOff + 1, vOff + 3, vOff + 2);
    indices.push(vOff + 2, vOff + 3, vOff + 4, vOff + 3, vOff + 5, vOff + 4);
    indices.push(vOff + 4, vOff + 5, vOff + 6);
    vOff += 7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Volumetric 5-card angled dome for dense bushes & brambles (reads full from eye-level & overhead!).
 */
function createVolumetricBushDomeGeometry(width: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const cards = [
    { ry: 0, rx: 0, oy: 0, s: 1.0 },
    { ry: Math.PI / 3, rx: 0.14, oy: 0.04, s: 0.96 },
    { ry: (Math.PI * 2) / 3, rx: -0.14, oy: 0.04, s: 0.96 },
    { ry: Math.PI / 6, rx: 0.62, oy: height * 0.18, s: 0.86 },
    { ry: (Math.PI * 5) / 6, rx: -0.58, oy: height * 0.22, s: 0.84 }
  ];

  const v = new THREE.Vector3();
  const euler = new THREE.Euler();
  for (const c of cards) {
    euler.set(c.rx, c.ry, 0);
    const hw = width * 0.5 * c.s;
    const h = height * c.s;
    const pts = [
      [-hw, 0, 0],
      [hw, 0, 0],
      [-hw, h, 0],
      [hw, h, 0]
    ];
    for (const [px, py, pz] of pts) {
      v.set(px, py, pz).applyEuler(euler);
      positions.push(v.x, v.y + c.oy, v.z);
      normals.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff + 1, vOff + 3, vOff + 2);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createCrossedTuftGeometry(width: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
  let vOff = 0;

  for (const a of angles) {
    const hw = width * 0.5;
    const cx = Math.cos(a) * hw;
    const cz = Math.sin(a) * hw;
    positions.push(-cx, 0, -cz, cx, 0, cz, -cx, height, -cz, cx, height, cz);
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    indices.push(vOff, vOff + 1, vOff + 2, vOff + 1, vOff + 3, vOff + 2);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createBranchingTrunkGeometry(): THREE.BufferGeometry {
  const parts: { pos: Float32Array; norm: Float32Array; uv: Float32Array; idx: Uint16Array }[] = [];
  const pushCyl = (cyl: THREE.CylinderGeometry, matrix?: THREE.Matrix4) => {
    if (matrix) cyl.applyMatrix4(matrix);
    parts.push({
      pos: new Float32Array((cyl.attributes.position as THREE.BufferAttribute).array),
      norm: new Float32Array((cyl.attributes.normal as THREE.BufferAttribute).array),
      uv: new Float32Array((cyl.attributes.uv as THREE.BufferAttribute).array),
      idx: new Uint16Array(cyl.index!.array)
    });
  };

  const base = new THREE.CylinderGeometry(0.28, 0.48, 2.2, 8);
  base.translate(0, 1.1, 0);
  pushCyl(base);

  const main = new THREE.CylinderGeometry(0.11, 0.28, 6.2, 8);
  main.translate(0, 5.1, 0);
  pushCyl(main);

  const limbAngles = [0, 1.05, 2.1, 3.14, 4.2, 5.25];
  limbAngles.forEach((a, i) => {
    const len = 2.1 + (i % 2) * 0.7;
    const limb = new THREE.CylinderGeometry(0.04, 0.11, len, 6);
    limb.translate(0, len * 0.5, 0);
    const m = new THREE.Matrix4()
      .makeTranslation(0, 3.2 + i * 0.58, 0)
      .multiply(new THREE.Matrix4().makeRotationY(a))
      .multiply(new THREE.Matrix4().makeRotationZ(0.68 + (i % 2) * 0.18));
    pushCyl(limb, m);
  });

  const totalV = parts.reduce((acc, p) => acc + p.pos.length / 3, 0);
  const totalI = parts.reduce((acc, p) => acc + p.idx.length, 0);
  const pos = new Float32Array(totalV * 3);
  const norm = new Float32Array(totalV * 3);
  const uv = new Float32Array(totalV * 2);
  const idx = new Uint16Array(totalI);
  let vCursor = 0;
  let iCursor = 0;
  for (const p of parts) {
    pos.set(p.pos, vCursor * 3);
    norm.set(p.norm, vCursor * 3);
    uv.set(p.uv, vCursor * 2);
    for (let k = 0; k < p.idx.length; k++) idx[iCursor + k] = p.idx[k] + vCursor;
    vCursor += p.pos.length / 3;
    iCursor += p.idx.length;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

function createVolumetricPineBoughsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const cards: { y: number; r: number; tilt: number; yaw: number; ox: number; oz: number }[] = [];
  for (let tier = 0; tier < 7; tier++) {
    const t = tier / 6;
    const y = 2.7 + t * 5.6;
    const r = 2.75 * (1 - t * 0.68) + 0.55;
    const count = tier < 4 ? 3 : 2;
    for (let k = 0; k < count; k++) {
      const yaw = tier * 0.9 + (k / count) * Math.PI * 2;
      cards.push({
        y,
        r,
        tilt: 0.42 + (k % 2) * 0.25 - t * 0.14,
        yaw,
        ox: Math.cos(yaw) * r * 0.28,
        oz: Math.sin(yaw) * r * 0.28
      });
    }
  }

  const v = new THREE.Vector3();
  const euler = new THREE.Euler();
  for (const c of cards) {
    euler.set(Math.PI * 0.5 - c.tilt, c.yaw, 0.2);
    const pts = [
      [-c.r, -c.r, 0],
      [c.r, -c.r, 0],
      [c.r, c.r, 0],
      [-c.r, c.r, 0]
    ];
    for (const [px, py, pz] of pts) {
      v.set(px, py, pz).applyEuler(euler);
      positions.push(v.x + c.ox, v.y + c.y, v.z + c.oz);
      normals.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createVolumetricOakBoughsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const cards = [
    { x: 0, y: 6.4, z: 0, s: 3.1, rx: 0.22, ry: 0.2 },
    { x: -1.5, y: 5.7, z: 1.0, s: 2.55, rx: 0.65, ry: 1.1 },
    { x: 1.5, y: 5.8, z: -0.9, s: 2.65, rx: -0.55, ry: 2.3 },
    { x: 0.3, y: 7.6, z: 0.2, s: 2.6, rx: 0.18, ry: 0.9 },
    { x: -1.1, y: 6.8, z: -1.3, s: 2.4, rx: -0.78, ry: 0.5 },
    { x: 1.2, y: 6.4, z: 1.4, s: 2.45, rx: 0.85, ry: 2.8 },
    { x: -0.4, y: 7.1, z: 1.6, s: 2.2, rx: -0.45, ry: 1.9 },
    { x: 0.9, y: 5.4, z: 0.3, s: 2.2, rx: 1.2, ry: 0.4 }
  ];

  const v = new THREE.Vector3();
  const euler = new THREE.Euler();
  for (const cd of cards) {
    euler.set(cd.rx, cd.ry, 0);
    const pts = [
      [-cd.s, -cd.s, 0],
      [cd.s, -cd.s, 0],
      [cd.s, cd.s, 0],
      [-cd.s, cd.s, 0]
    ];
    for (const [px, py, pz] of pts) {
      v.set(px, py, pz).applyEuler(euler);
      positions.push(v.x + cd.x, v.y + cd.y, v.z + cd.z);
      normals.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
