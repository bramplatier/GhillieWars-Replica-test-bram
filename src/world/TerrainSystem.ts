import * as THREE from 'three';
import type { MapConfig, MapId, SurfaceType, Vec3 } from '../types/game';
import type { AssetLoader } from '../core/AssetLoader';
import { injectVolumetricHeightFog, type HeightFogUniforms } from '../core/Engine';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  surface: SurfaceType;
  walkableTop?: boolean;
  vaultable?: boolean;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  surface: SurfaceType;
  vaultable?: boolean;
}

export interface LogCollider {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  surface: SurfaceType;
}

export interface LadderVolume {
  x: number;
  z: number;
  minY: number;
  maxY: number;
  normalX: number;
  normalZ: number;
  radius: number;
}

// Fast deterministic seeded hash / 2D value noise (pure JS, Vitest-safe)
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const n00 = hash2(ix, iz, seed);
  const n10 = hash2(ix + 1, iz, seed);
  const n01 = hash2(ix, iz + 1, seed);
  const n11 = hash2(ix + 1, iz + 1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sz;
}

function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * freq, z * freq, seed + i * 131) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

export function sampleRawTerrainHeight(mapId: MapId, x: number, z: number): number {
  switch (mapId) {
    case 'forest_ravine': {
      const hills = (fbm(x * 0.011, z * 0.011, 11, 4) - 0.5) * 14;
      const micro = (fbm(x * 0.038, z * 0.038, 37, 3) - 0.5) * 1.9;
      // River channel slicing near x = -42 + sin(z*0.022)*18
      const riverCenter = -42 + Math.sin(z * 0.022) * 18;
      const riverDist = Math.abs(x - riverCenter);
      const riverCarve = riverDist < 17 ? -Math.pow(1 - riverDist / 17, 1.7) * 5.8 : 0;
      // Waterfall high cliff bluff on west side near z = 14
      const cliffMask =
        x < -50 && z > -24 && z < 52
          ? Math.min(1, (-50 - x) / 14) * (1 - Math.abs(z - 14) / 38)
          : 0;
      const ridge = Math.max(0, Math.hypot(x, z) - 108) * 0.22;
      return hills + micro + riverCarve + Math.max(0, cliffMask) * 12 + ridge;
    }
    case 'meadows': {
      const rolling = (fbm(x * 0.0085, z * 0.0085, 22, 4) - 0.5) * 12;
      const detail = (fbm(x * 0.03, z * 0.03, 63, 2) - 0.5) * 1.2;
      const rim = Math.max(0, Math.hypot(x, z) - 110) * 0.18;
      return rolling + detail + rim;
    }
    case 'snow_mountains': {
      const macro = (fbm(x * 0.01, z * 0.01, 44, 5) - 0.42) * 26;
      const ridges = Math.abs(fbm(x * 0.016, z * 0.016, 89, 3) - 0.5) * -10 + 5;
      const valley = Math.max(0, 1 - Math.hypot(x + 22, z - 44) / 42);
      return (macro + ridges) * (1 - valley * 0.72);
    }
    case 'factory_desert': {
      const dist = Math.hypot(x, z);
      const flatBlend = Math.min(1, Math.max(0, (dist - 70) / 55));
      const dunes = (fbm(x * 0.014, z * 0.014, 55, 3) - 0.45) * 14;
      const slight = (fbm(x * 0.034, z * 0.034, 99, 2) - 0.5) * 0.55;
      return slight + dunes * flatBlend;
    }
    case 'coast_dunes': {
      const coastLine = -62 + Math.sin(z * 0.024) * 20;
      const inland = x - coastLine;
      if (inland < 0) return Math.max(-5, inland * 0.14);
      const duneWave = Math.sin(x * 0.055 + fbm(x * 0.016, z * 0.016, 77, 2) * 4.0) * 2.8;
      const macro = (fbm(x * 0.01, z * 0.01, 71, 4) - 0.35) * 10;
      const slope = Math.min(1, inland / 32);
      return (Math.max(0, macro + 3.5) + duneWave) * slope;
    }
    case 'tutorial': {
      const hills = (fbm(x * 0.012, z * 0.012, 108, 3) - 0.5) * 6.0;
      const flatCenter = Math.max(0, 1 - Math.hypot(x, z) / 48);
      return hills * (1 - flatCenter * 0.65);
    }
    case 'destroyed_city': {
      // Subtle bombed-out street elevation, plaza crater dips & peripheral park mounds
      const dist = Math.hypot(x, z);
      const parkBlend = Math.max(0, Math.min(1, (dist - 88) / 48));
      const streetMicro = (fbm(x * 0.032, z * 0.032, 612, 2) - 0.5) * 0.35;
      const crater1 = Math.max(0, 1 - Math.hypot(x - 14, z + 2) / 9.5) * -1.15;
      const crater2 = Math.max(0, 1 - Math.hypot(x + 28, z + 38) / 11.0) * -1.35;
      const parkHills = (fbm(x * 0.014, z * 0.014, 623, 3) - 0.42) * 7.5 * parkBlend;
      const rim = Math.max(0, dist - 122) * 0.16;
      return streetMicro + crater1 + crater2 + parkHills + rim;
    }
    case 'shooting_range': {
      // Crisp flat firing lane extending from z = +25 down to z = -1650 with banked side berms
      const laneBerm = Math.max(0, (Math.abs(x) - 55) / 80);
      const sideHills = laneBerm * (14 + fbm(x * 0.012, z * 0.008, 303, 3) * 22);
      const backstop = z < -1630 ? (-1630 - z) * 0.45 : 0;
      const gentle = (fbm(x * 0.015, z * 0.015, 309, 2) - 0.5) * 0.25;
      return gentle + sideHills + backstop;
    }
  }
}

export function sampleRawSurfaceType(
  mapId: MapId,
  x: number,
  z: number,
  height: number,
  slope: number,
  waterLevel: number
): SurfaceType {
  if (height <= waterLevel + 0.08 && mapId !== 'shooting_range') {
    return 'water';
  }
  const patch = fbm(x * 0.025, z * 0.025, 421, 2);

  switch (mapId) {
    case 'forest_ravine':
      if (slope > 0.42 || height > 9.5) return 'stone';
      if (height < waterLevel + 0.55) return 'mud';
      if (height < waterLevel + 1.25) return 'forest_moss';
      if (patch > 0.58) return 'dry_grass';
      if (patch > 0.34) return 'forest_moss';
      return 'forest_dirt';
    case 'meadows':
      if (slope > 0.5) return 'stone';
      if (patch > 0.72) return 'dry_grass';
      return 'meadow_grass';
    case 'snow_mountains':
      if (slope > 0.55) return 'stone';
      if (height < -1.5 && patch < 0.35) return 'stone';
      return 'snow';
    case 'factory_desert':
      if (Math.hypot(x, z) < 64) return patch > 0.66 ? 'rust' : 'concrete';
      return patch > 0.62 ? 'dry_grass' : 'sand';
    case 'coast_dunes':
      if (height < 2.2) return 'sand';
      if (patch > 0.45) return 'dry_grass';
      return 'meadow_grass';
    case 'destroyed_city': {
      // Overgrown park corners (SW & NE) blend natural moss/bramble soil with concrete & urban rubble
      const parkNW = Math.hypot(x + 78, z + 68) < 52;
      const parkSE = Math.hypot(x - 78, z - 68) < 52;
      if (parkNW || parkSE) return patch > 0.52 ? 'dry_grass' : 'forest_moss';
      if (Math.abs(x) < 12 || Math.abs(z) < 11) return patch > 0.7 ? 'rubble' : 'concrete';
      if (patch > 0.48) return 'rubble';
      return 'concrete';
    }
    case 'tutorial':
      if (Math.hypot(x, z) < 30) return 'dry_grass';
      return patch > 0.5 ? 'dry_grass' : 'forest_moss';
    case 'shooting_range':
      if (Math.abs(x) < 18 && z > -1620 && z < 40) return 'dry_grass';
      if (Math.abs(x) > 85) return 'stone';
      return 'meadow_grass';
  }
}

export class TerrainSystem {
  readonly map: MapConfig;
  readonly mesh: THREE.Mesh;
  readonly boxColliders: BoxCollider[] = [];
  readonly cylinderColliders: CylinderCollider[] = [];
  readonly logColliders: LogCollider[] = [];
  readonly ladders: LadderVolume[] = [];
  readonly rainWetnessUniform = { value: 0 };
  readonly timeUniform = { value: 0 };

  constructor(map: MapConfig, assetLoader: AssetLoader, fogUniforms?: HeightFogUniforms) {
    this.map = map;
    this.mesh = this.buildTerrainMesh(assetLoader, fogUniforms);
  }

  setRainWetness(amount: number): void {
    this.rainWetnessUniform.value = Math.max(0, Math.min(1, amount));
  }

  update(elapsedSec: number): void {
    this.timeUniform.value = elapsedSec;
  }

  getGroundHeight(x: number, z: number): number {
    return sampleRawTerrainHeight(this.map.id, x, z);
  }

  /**
   * Returns highest walkable height (terrain OR walkable building rooftop top) at (x, z).
   */
  getHeight(x: number, z: number, currentFootY = 999): number {
    let h = this.getGroundHeight(x, z);
    for (const b of this.boxColliders) {
      if (!b.walkableTop) continue;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        if (b.maxY <= currentFootY + 1.35 && b.maxY > h) {
          h = b.maxY;
        }
      }
    }
    return h;
  }

  getNormal(x: number, z: number): Vec3 {
    const e = 0.6;
    const hL = this.getGroundHeight(x - e, z);
    const hR = this.getGroundHeight(x + e, z);
    const hD = this.getGroundHeight(x, z - e);
    const hU = this.getGroundHeight(x, z + e);
    const v = new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
    return { x: v.x, y: v.y, z: v.z };
  }

  getWaterDepth(x: number, z: number): number {
    if (this.map.waterLevel < -15) return 0;
    const h = this.getGroundHeight(x, z);
    return Math.max(0, this.map.waterLevel - h);
  }

  getSurfaceType(x: number, z: number, y?: number): SurfaceType {
    // Check standing on a structure rooftop/box first
    if (y !== undefined) {
      for (const b of this.boxColliders) {
        if (
          b.walkableTop &&
          x >= b.minX - 0.1 &&
          x <= b.maxX + 0.1 &&
          z >= b.minZ - 0.1 &&
          z <= b.maxZ + 0.1 &&
          Math.abs(y - b.maxY) < 0.65
        ) {
          return b.surface;
        }
      }
    }
    const h = this.getGroundHeight(x, z);
    const n = this.getNormal(x, z);
    const slope = 1 - n.y;
    return sampleRawSurfaceType(this.map.id, x, z, h, slope, this.map.waterLevel);
  }

  /**
   * Resolves horizontal player movement against solid box & cylinder colliders.
   */
  resolveHorizontalCollision(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    const maxR = this.map.id === 'shooting_range' ? 880 : this.map.size * 0.48;
    if (this.map.id === 'shooting_range') {
      rx = Math.max(-140, Math.min(140, rx));
      rz = Math.max(-1640, Math.min(45, rz));
    } else {
      const dist = Math.hypot(rx, rz);
      if (dist > maxR) {
        rx = (rx / dist) * maxR;
        rz = (rz / dist) * maxR;
      }
    }

    for (const c of this.cylinderColliders) {
      if (y + height < c.minY || y > c.maxY - 0.2) continue;
      const dx = rx - c.x;
      const dz = rz - c.z;
      const d = Math.hypot(dx, dz);
      const minDist = c.radius + radius;
      if (d < minDist) {
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        rx = c.x + nx * minDist;
        rz = c.z + nz * minDist;
      }
    }

    // Solid fallen log segment colliders (horizontal capsule)
    for (const log of this.logColliders) {
      const minY = Math.min(log.ay, log.by) - log.radius;
      const maxY = Math.max(log.ay, log.by) + log.radius;
      if (y + height < minY || y > maxY - 0.14) continue;
      const abx = log.bx - log.ax;
      const abz = log.bz - log.az;
      const abLen2 = abx * abx + abz * abz;
      const t = abLen2 > 1e-6 ? Math.max(0, Math.min(1, ((rx - log.ax) * abx + (rz - log.az) * abz) / abLen2)) : 0;
      const cx = log.ax + abx * t;
      const cz = log.az + abz * t;
      const dx = rx - cx;
      const dz = rz - cz;
      const d = Math.hypot(dx, dz);
      const minDist = log.radius + radius;
      if (d < minDist) {
        const nx = d > 1e-4 ? dx / d : 0;
        const nz = d > 1e-4 ? dz / d : 1;
        rx = cx + nx * minDist;
        rz = cz + nz * minDist;
      }
    }

    for (const b of this.boxColliders) {
      if (y + height < b.minY + 0.05 || y > b.maxY - 0.25) continue;
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          rx = closestX + (dx / d) * radius;
          rz = closestZ + (dz / d) * radius;
        } else {
          // Inside box horizontally — push to nearest edge
          const penL = rx - b.minX;
          const penR = b.maxX - rx;
          const penT = rz - b.minZ;
          const penB = b.maxZ - rz;
          const m = Math.min(penL, penR, penT, penB);
          if (m === penL) rx = b.minX - radius;
          else if (m === penR) rx = b.maxX + radius;
          else if (m === penT) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
      }
    }

    return { x: rx, z: rz };
  }

  /**
   * Detects a low solid obstacle (stone wall, rubble pile, fallen log, windowsill)
   * directly ahead that the sniper can vault over with Space.
   */
  findVaultableAhead(
    x: number,
    footY: number,
    z: number,
    fx: number,
    fz: number
  ): { destX: number; destY: number; destZ: number; peakY: number } | null {
    const checkDist = 1.2;
    const tx = x + fx * checkDist;
    const tz = z + fz * checkDist;

    for (const log of this.logColliders) {
      const topY = Math.max(log.ay, log.by) + log.radius;
      const relH = topY - footY;
      if (relH < 0.35 || relH > 1.35) continue;
      const abx = log.bx - log.ax;
      const abz = log.bz - log.az;
      const abLen2 = abx * abx + abz * abz;
      const t = abLen2 > 1e-6 ? Math.max(0, Math.min(1, ((tx - log.ax) * abx + (tz - log.az) * abz) / abLen2)) : 0;
      const cx = log.ax + abx * t;
      const cz = log.az + abz * t;
      if (Math.hypot(tx - cx, tz - cz) < log.radius + 0.65) {
        const destX = x + fx * (checkDist + 1.05);
        const destZ = z + fz * (checkDist + 1.05);
        return {
          destX,
          destY: this.getHeight(destX, destZ, footY + 0.6),
          destZ,
          peakY: topY + 0.15
        };
      }
    }

    for (const b of this.boxColliders) {
      if (b.vaultable === false) continue;
      const relH = b.maxY - footY;
      if (relH < 0.42 || relH > 1.45) continue;
      const thickX = b.maxX - b.minX;
      const thickZ = b.maxZ - b.minZ;
      if (Math.min(thickX, thickZ) > 2.2) continue;
      if (tx >= b.minX - 0.35 && tx <= b.maxX + 0.35 && tz >= b.minZ - 0.35 && tz <= b.maxZ + 0.35) {
        const destX = x + fx * 2.35;
        const destZ = z + fz * 2.35;
        return {
          destX,
          destY: this.getHeight(destX, destZ, b.maxY),
          destZ,
          peakY: b.maxY + 0.18
        };
      }
    }
    return null;
  }

  /**
   * Detects valid rifle-bracing cover ahead (low walls, windowsills, logs, stumps, boulders).
   */
  hasBraceSupportAhead(
    x: number,
    footY: number,
    z: number,
    fx: number,
    fz: number,
    eyeRelY: number
  ): boolean {
    const px = x + fx * 0.95;
    const pz = z + fz * 0.95;
    const minTop = footY + Math.max(0.28, eyeRelY - 0.68);
    const maxTop = footY + eyeRelY + 0.14;

    for (const log of this.logColliders) {
      const topY = Math.max(log.ay, log.by) + log.radius;
      if (topY < minTop || topY > maxTop) continue;
      const abx = log.bx - log.ax;
      const abz = log.bz - log.az;
      const abLen2 = abx * abx + abz * abz;
      const t = abLen2 > 1e-6 ? Math.max(0, Math.min(1, ((px - log.ax) * abx + (pz - log.az) * abz) / abLen2)) : 0;
      const cx = log.ax + abx * t;
      const cz = log.az + abz * t;
      if (Math.hypot(px - cx, pz - cz) < log.radius + 0.72) return true;
    }

    for (const c of this.cylinderColliders) {
      if (c.maxY < minTop || c.maxY > maxTop) continue;
      if (Math.hypot(px - c.x, pz - c.z) < c.radius + 0.85) return true;
    }

    for (const b of this.boxColliders) {
      if (b.maxY < minTop || b.maxY > maxTop) continue;
      if (px >= b.minX - 0.55 && px <= b.maxX + 0.55 && pz >= b.minZ - 0.55 && pz <= b.maxZ + 0.55) {
        return true;
      }
    }
    return false;
  }

  /**
   * Ray/segment intersection against terrain + solid colliders for bullets & rangefinder.
   */
  raycastSegment(
    a: Vec3,
    b: Vec3,
    samples = 6
  ): { point: Vec3; surface: SurfaceType; t: number } | null {
    // Check solid box colliders first (slab test)
    let bestT = 2;
    let bestSurface: SurfaceType = 'stone';

    for (const box of this.boxColliders) {
      const t = segmentAABB(a, b, box);
      if (t !== null && t < bestT) {
        bestT = t;
        bestSurface = box.surface;
      }
    }

    for (const cyl of this.cylinderColliders) {
      const t = segmentCylinder(a, b, cyl);
      if (t !== null && t < bestT) {
        bestT = t;
        bestSurface = cyl.surface;
      }
    }

    for (const log of this.logColliders) {
      const t = segmentLogCapsule(a, b, log);
      if (t !== null && t < bestT) {
        bestT = t;
        bestSurface = log.surface;
      }
    }

    // Check terrain height crossing
    for (let i = 1; i <= samples; i++) {
      const t = i / samples;
      if (t >= bestT) break;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      const pz = a.z + (b.z - a.z) * t;
      const gh = this.getGroundHeight(px, pz);
      if (py <= gh) {
        // Refine crossing by binary search
        let lo = (i - 1) / samples;
        let hi = t;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) * 0.5;
          const mx = a.x + (b.x - a.x) * mid;
          const my = a.y + (b.y - a.y) * mid;
          const mz = a.z + (b.z - a.z) * mid;
          if (my <= this.getGroundHeight(mx, mz)) hi = mid;
          else lo = mid;
        }
        bestT = hi;
        const hx = a.x + (b.x - a.x) * hi;
        const hz = a.z + (b.z - a.z) * hi;
        bestSurface = this.getSurfaceType(hx, hz);
        break;
      }
    }

    if (bestT <= 1) {
      return {
        point: {
          x: a.x + (b.x - a.x) * bestT,
          y: a.y + (b.y - a.y) * bestT,
          z: a.z + (b.z - a.z) * bestT
        },
        surface: bestSurface,
        t: bestT
      };
    }
    return null;
  }

  private buildTerrainMesh(assetLoader: AssetLoader, fogUniforms?: HeightFogUniforms): THREE.Mesh {
    const isRange = this.map.id === 'shooting_range';
    const width = isRange ? 360 : this.map.size;
    const depth = isRange ? 1850 : this.map.size;
    const segW = isRange ? 100 : 200;
    const segD = isRange ? 180 : 200;

    const geo = new THREE.PlaneGeometry(width, depth, segW, segD);
    geo.rotateX(-Math.PI / 2);
    if (isRange) geo.translate(0, 0, -820);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const splat = new Float32Array(pos.count * 4);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this.getGroundHeight(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    // 4-Layer PBR splat weights per vertex:
    //   R = primary biome (meadow/moss/snow/concrete)
    //   G = secondary (dry grass/sand)
    //   B = woodland loam / dirt / rust
    //   A = fractured rock / steep cliffs
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const slope = 1 - norm.getY(i);
      const surface = sampleRawSurfaceType(this.map.id, x, z, y, slope, this.map.waterLevel);
      col.set(surfaceTintHex(surface));
      const macroVar = 0.92 + noise2(x * 0.055, z * 0.055, 777) * 0.16;
      const valleyAO = Math.max(0.76, Math.min(1.0, 0.86 + (y - this.map.waterLevel) * 0.03));
      col.multiplyScalar(macroVar * valleyAO);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;

      const patch = fbm(x * 0.025, z * 0.025, 421, 2);
      const wRock = Math.max(0, Math.min(1, (slope - 0.14) * 3.8));
      const wSec = Math.max(0, Math.min(1, (patch - 0.42) * 2.2)) * (1 - wRock);
      const wDirt = Math.max(0, Math.min(1, (0.45 - patch) * 2.2)) * (1 - wRock);
      const wPrim = Math.max(0, 1 - wRock - wSec - wDirt);
      const sum = wPrim + wSec + wDirt + wRock + 1e-5;
      splat[i * 4] = wPrim / sum;
      splat[i * 4 + 1] = wSec / sum;
      splat[i * 4 + 2] = wDirt / sum;
      splat[i * 4 + 3] = wRock / sum;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));

    // Biome texture quartet (coast_dunes blends meadow & sand without sharp ripple banding!)
    const quartet =
      this.map.id === 'snow_mountains'
        ? ['terrain_snow.png', 'terrain_snow.png', 'terrain_forest.png', 'terrain_rock.png']
        : this.map.id === 'factory_desert'
          ? ['terrain_concrete.png', 'terrain_sand.png', 'terrain_rust.png', 'terrain_rock.png']
          : this.map.id === 'coast_dunes'
            ? ['terrain_sand.png', 'terrain_meadow.png', 'terrain_meadow.png', 'terrain_rock.png']
            : this.map.id === 'destroyed_city'
              ? ['terrain_concrete.png', 'terrain_rubble.png', 'terrain_forest.png', 'terrain_rock.png']
              : this.map.id === 'meadows'
                ? ['terrain_meadow.png', 'terrain_sand.png', 'terrain_forest.png', 'terrain_rock.png']
                : ['terrain_forest.png', 'terrain_meadow.png', 'terrain_mud.png', 'terrain_rock.png'];

    const t0 = assetLoader.getTexture(quartet[0]);
    const t1 = assetLoader.getTexture(quartet[1]);
    const t2 = assetLoader.getTexture(quartet[2]);
    const t3 = assetLoader.getTexture(quartet[3]);
    const nMap = assetLoader.cloneRepeated(quartet[0].replace(/\.png$/, '_n.png'), isRange ? 26 : 36, isRange ? 120 : 36);
    const nRock = assetLoader.getTexture('terrain_rock_n.png');
    const rMap = assetLoader.cloneRepeated(quartet[0].replace(/\.png$/, '_r.png'), isRange ? 26 : 36, isRange ? 120 : 36);

    const mat = new THREE.MeshStandardMaterial({
      map: t0,
      normalMap: nMap,
      normalScale: new THREE.Vector2(this.map.id === 'destroyed_city' ? 0.72 : 1.15, this.map.id === 'destroyed_city' ? 0.72 : 1.15),
      roughnessMap: rMap,
      roughness: this.map.id === 'snow_mountains' ? 0.76 : 0.94,
      metalness: 0.02,
      vertexColors: true
    });

    const tileScale = isRange ? 0.08 : 0.14;
    const wl = this.map.waterLevel;
    const prevCache = `terrain_splat_${this.map.id}`;
    mat.customProgramCacheKey = () => prevCache;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTex0 = { value: t0 };
      shader.uniforms.uTex1 = { value: t1 };
      shader.uniforms.uTex2 = { value: t2 };
      shader.uniforms.uTex3 = { value: t3 };
      shader.uniforms.uNormRock = { value: nRock };
      shader.uniforms.uTileScale = { value: tileScale };
      shader.uniforms.uWaterLevel = { value: wl };
      shader.uniforms.uRainWetness = this.rainWetnessUniform;
      shader.uniforms.uTime = this.timeUniform;

      shader.vertexShader =
        `attribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec3 vTerrainWorld;\nvarying float vTerrainSlope;\n` +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vSplat = aSplat;
          vTerrainSlope = 1.0 - abs(normal.y);
          vec4 twp = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorld = twp.xyz;`
        );

      shader.fragmentShader =
        `uniform sampler2D uTex0;\nuniform sampler2D uTex1;\nuniform sampler2D uTex2;\nuniform sampler2D uTex3;\nuniform float uTileScale;\nuniform float uWaterLevel;\nuniform float uRainWetness;\nuniform float uTime;\nvarying vec4 vSplat;\nvarying vec3 vTerrainWorld;\nvarying float vTerrainSlope;\n
        float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float pNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), f.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }\n` +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `vec2 wuvMacro = vTerrainWorld.xz * uTileScale;
          vec2 wuvMicro = vTerrainWorld.xz * uTileScale * 3.13 + vec2(0.37, 0.71);
          vec3 c0 = mix(texture2D(uTex0, wuvMacro).rgb, texture2D(uTex0, wuvMicro).rgb, 0.35);
          vec3 c1 = mix(texture2D(uTex1, wuvMacro).rgb, texture2D(uTex1, wuvMicro).rgb, 0.35);
          vec3 c2 = mix(texture2D(uTex2, wuvMacro).rgb, texture2D(uTex2, wuvMicro).rgb, 0.35);
          vec3 c3 = mix(texture2D(uTex3, wuvMacro).rgb, texture2D(uTex3, wuvMicro).rgb, 0.35);
          vec3 splatCol = c0 * vSplat.r + c1 * vSplat.g + c2 * vSplat.b + c3 * vSplat.a;
          // Wet darkened shoreline + reflective rainwater puddle basins with animated ripple rings!
          float shoreWet = uWaterLevel > -15.0 ? smoothstep(uWaterLevel + 1.25, uWaterLevel + 0.05, vTerrainWorld.y) : 0.0;
          float puddleN = pNoise(vTerrainWorld.xz * 0.14) * 0.7 + pNoise(vTerrainWorld.xz * 0.36) * 0.3;
          float flatMask = smoothstep(0.14, 0.03, vTerrainSlope);
          float puddleMask = smoothstep(0.54, 0.7, puddleN) * uRainWetness * flatMask;
          float totalWet = max(shoreWet, uRainWetness * 0.42);
          splatCol *= mix(1.0, 0.72, totalWet);
          // Subtle sky reflection + expanding raindrop ripple rings inside puddles
          if (puddleMask > 0.02) {
            vec2 rCell = floor(vTerrainWorld.xz * 1.15);
            vec2 rUv = fract(vTerrainWorld.xz * 1.15) - 0.5;
            float rSeed = pHash(rCell);
            float rPhase = fract(uTime * 0.85 + rSeed);
            float rRing = smoothstep(0.05, 0.0, abs(length(rUv) - rPhase * 0.42)) * (1.0 - rPhase);
            vec3 skyRefl = vec3(0.46, 0.54, 0.62);
            splatCol = mix(splatCol, skyRefl, puddleMask * 0.42) + vec3(0.18, 0.22, 0.26) * rRing * puddleMask;
          }
          diffuseColor.rgb *= splatCol;`
        ).replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetR = uWaterLevel > -15.0 ? smoothstep(uWaterLevel + 1.25, uWaterLevel + 0.05, vTerrainWorld.y) : 0.0;
          float rPudN = pNoise(vTerrainWorld.xz * 0.14) * 0.7 + pNoise(vTerrainWorld.xz * 0.36) * 0.3;
          float rPud = smoothstep(0.54, 0.7, rPudN) * uRainWetness * smoothstep(0.14, 0.03, vTerrainSlope);
          float totalWetR = max(wetR * 0.85, uRainWetness * 0.58);
          roughnessFactor = mix(roughnessFactor, 0.38, totalWetR);
          roughnessFactor = mix(roughnessFactor, 0.04, rPud);`
        );
    };

    if (fogUniforms) {
      injectVolumetricHeightFog(mat, fogUniforms, prevCache);
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain_mesh';
    return mesh;
  }

  /**
   * Renders a crisp top-down tactical map canvas for the M-key 100m grid map.
   */
  renderTopDownCanvas(sizePx = 512): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(sizePx, sizePx);
    const worldSpan = this.map.id === 'shooting_range' ? 1800 : this.map.size;
    const zOffset = this.map.id === 'shooting_range' ? -800 : 0;

    for (let py = 0; py < sizePx; py++) {
      const wz = zOffset + (py / sizePx - 0.5) * worldSpan;
      for (let px = 0; px < sizePx; px++) {
        const wx = (px / sizePx - 0.5) * worldSpan;
        const h = this.getGroundHeight(wx, wz);
        const n = this.getNormal(wx, wz);
        const surface = sampleRawSurfaceType(this.map.id, wx, wz, h, 1 - n.y, this.map.waterLevel);
        const c = new THREE.Color(surfaceTintHex(surface));
        // Hillshade + contour lines every 4m
        const shade = 0.72 + Math.max(-0.25, Math.min(0.45, n.x * 0.65 - n.z * 0.45));
        const contour = Math.abs(((h % 4) + 4) % 4) < 0.16 ? 0.82 : 1.0;
        const idx = (py * sizePx + px) * 4;
        img.data[idx] = Math.round(Math.min(255, c.r * 255 * shade * contour));
        img.data[idx + 1] = Math.round(Math.min(255, c.g * 255 * shade * contour));
        img.data[idx + 2] = Math.round(Math.min(255, c.b * 255 * shade * contour));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw box structures on map
    ctx.fillStyle = 'rgba(215, 208, 190, 0.72)';
    for (const b of this.boxColliders) {
      if (!b.walkableTop) continue;
      const sx = ((b.minX / worldSpan) + 0.5) * sizePx;
      const sy = (((b.minZ - zOffset) / worldSpan) + 0.5) * sizePx;
      const sw = ((b.maxX - b.minX) / worldSpan) * sizePx;
      const sh = ((b.maxZ - b.minZ) / worldSpan) * sizePx;
      ctx.fillRect(sx, sy, Math.max(2, sw), Math.max(2, sh));
    }

    return canvas;
  }
}

function surfaceTintHex(surface: SurfaceType): string {
  switch (surface) {
    case 'meadow_grass':
      return '#a8c27e';
    case 'dry_grass':
      return '#d8cb9a';
    case 'forest_moss':
      return '#8fa874';
    case 'forest_dirt':
      return '#b09a78';
    case 'mud':
      return '#6d5c46';
    case 'wood':
      return '#9c7c58';
    case 'rubble':
      return '#989288';
    case 'stone':
      return '#9ea4a6';
    case 'snow':
      return '#eef3f8';
    case 'sand':
      return '#e0cea6';
    case 'concrete':
      return '#b5b2a8';
    case 'rust':
      return '#a87254';
    case 'water':
      return '#487990';
  }
}

function segmentAABB(a: Vec3, b: Vec3, box: BoxCollider): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  let tmin = 0;
  let tmax = 1;

  for (const [orig, dir, lo, hi] of [
    [a.x, dx, box.minX, box.maxX],
    [a.y, dy, box.minY, box.maxY],
    [a.z, dz, box.minZ, box.maxZ]
  ] as [number, number, number, number][]) {
    if (Math.abs(dir) < 1e-8) {
      if (orig < lo || orig > hi) return null;
    } else {
      let t1 = (lo - orig) / dir;
      let t2 = (hi - orig) / dir;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin >= 0 && tmin <= 1 ? tmin : null;
}

function segmentCylinder(a: Vec3, b: Vec3, c: CylinderCollider): number | null {
  const ox = a.x - c.x;
  const oz = a.z - c.z;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const aa = dx * dx + dz * dz;
  if (aa < 1e-8) return null;
  const bb = 2 * (ox * dx + oz * dz);
  const cc = ox * ox + oz * oz - c.radius * c.radius;
  const disc = bb * bb - 4 * aa * cc;
  if (disc < 0) return null;
  const t = (-bb - Math.sqrt(disc)) / (2 * aa);
  if (t < 0 || t > 1) return null;
  const hy = a.y + (b.y - a.y) * t;
  return hy >= c.minY && hy <= c.maxY ? t : null;
}

/**
 * Segment vs horizontal/angled capsule distance test for solid fallen logs.
 */
function segmentLogCapsule(a: Vec3, b: Vec3, log: LogCollider): number | null {
  const steps = 4;
  const abx = log.bx - log.ax;
  const aby = log.by - log.ay;
  const abz = log.bz - log.az;
  const abLen2 = abx * abx + aby * aby + abz * abz;
  const r2 = log.radius * log.radius;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    const pz = a.z + (b.z - a.z) * t;
    const u =
      abLen2 > 1e-6
        ? Math.max(0, Math.min(1, ((px - log.ax) * abx + (py - log.ay) * aby + (pz - log.az) * abz) / abLen2))
        : 0;
    const cx = log.ax + abx * u;
    const cy = log.ay + aby * u;
    const cz = log.az + abz * u;
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    if (dx * dx + dy * dy + dz * dz <= r2) return t;
  }
  return null;
}
