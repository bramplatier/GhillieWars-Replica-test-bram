import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { MapConfig } from '../types/game';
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

/**
 * High-density GPU instanced foliage & tree system with vertex-shader wind sway,
 * crossed alpha-cutout grass/reed tufts, solid tree-trunk colliders, and O(1)
 * spatial density queries for authentic Ghillie Wars stealth concealment.
 */
export class FoliageSystem {
  readonly group = new THREE.Group();
  private readonly densityGrid = new Map<string, number>();
  private readonly cellSize = 6;
  private readonly windUniforms: { value: number }[] = [];

  constructor(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    densityScale = 1.0
  ) {
    const rng = seededRng(map.id.length * 104729 + map.treeCount * 97);
    this.buildGrassLayers(terrain, map, assetLoader, rng, densityScale);
    this.buildTrees(terrain, map, rng);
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

  addRooftopWeedPatch(x: number, y: number, z: number, radius: number, count: number, assetLoader: AssetLoader): void {
    const mat = this.createGrassMaterial(assetLoader.getTexture('grass_tuft.png'), 1.8, '#667a42');
    const geo = createCrossedTuftGeometry(0.9, 0.72);
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const rng = seededRng(Math.round(x * 13 + z * 71));
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * radius;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      dummy.position.set(px, y, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.65 + rng() * 0.75;
      dummy.scale.set(s, s * (0.7 + rng() * 0.55), s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      this.recordDensity(px, pz, 0.8);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  private recordDensity(x: number, z: number, amount: number): void {
    const key = `${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`;
    this.densityGrid.set(key, (this.densityGrid.get(key) ?? 0) + amount);
  }

  private createGrassMaterial(
    mapTex: THREE.Texture,
    windSpeed: number,
    tintHex: string
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: mapTex,
      color: new THREE.Color(tintHex),
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0
    });

    const uTime = { value: 0 };
    this.windUniforms.push(uTime);

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.4, windSpeed * 0.14) };
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFactor = clamp(position.y * 1.15, 0.0, 1.0);
          #ifdef USE_INSTANCING
            float phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.41;
          #else
            float phase = 0.0;
          #endif
          float sway = sin(uTime * 1.9 + phase) * 0.65 + sin(uTime * 3.1 + phase * 1.7) * 0.35;
          transformed.x += sway * hFactor * hFactor * uWind;
          transformed.z += cos(uTime * 1.5 + phase) * hFactor * hFactor * uWind * 0.5;`
        );
    };

    return mat;
  }

  private buildGrassLayers(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    densityScale: number
  ): void {
    const total = Math.max(600, Math.round(map.grassDensity * Math.max(0.25, Math.min(1.4, densityScale))));
    const dryMat = this.createGrassMaterial(assetLoader.getTexture('dry_grass_tuft.png'), map.windSpeed, '#d5c89e');
    const greenMat = this.createGrassMaterial(assetLoader.getTexture('grass_tuft.png'), map.windSpeed, '#b9c98f');
    const mossMat = this.createGrassMaterial(assetLoader.getTexture('pine_branch.png'), map.windSpeed * 0.7, '#99b084');
    const snowMat = this.createGrassMaterial(assetLoader.getTexture('snow_tuft.png'), map.windSpeed, '#dce5ee');

    const dryList: THREE.Matrix4[] = [];
    const greenList: THREE.Matrix4[] = [];
    const mossList: THREE.Matrix4[] = [];
    const snowList: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const isRange = map.id === 'shooting_range';
    const spreadX = isRange ? 180 : map.size * 0.43;
    const spreadZ = isRange ? 1660 : map.size * 0.43;

    for (let i = 0; i < total; i++) {
      const px = isRange ? (rng() - 0.5) * spreadX : (rng() - 0.5) * spreadX * 2;
      const pz = isRange ? 30 - rng() * spreadZ : (rng() - 0.5) * spreadZ * 2;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.15) continue;

      const surface = terrain.getSurfaceType(px, pz);
      if (surface === 'concrete' || surface === 'rust') {
        if (rng() > 0.12) continue;
      }
      if (surface === 'stone' && rng() > 0.25) continue;
      if (surface === 'sand' && rng() > 0.35) continue;

      dummy.position.set(px, py - 0.04, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      const tall = map.id === 'meadows' ? 1.15 : map.id === 'forest_ravine' ? 1.08 : 0.85;
      const sx = (0.78 + rng() * 0.85) * tall;
      const sy = (0.68 + rng() * 0.92) * tall;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      if (surface === 'snow') {
        snowList.push(mat4);
      } else if (surface === 'dry_grass' || surface === 'sand') {
        dryList.push(mat4);
      } else if (surface === 'forest_moss' || surface === 'forest_dirt') {
        mossList.push(mat4);
      } else {
        greenList.push(mat4);
      }

      this.recordDensity(px, pz, 0.52);
    }

    const tuftGeo = createCrossedTuftGeometry(1.15, 0.95);
    const addLayer = (list: THREE.Matrix4[], mat: THREE.MeshStandardMaterial) => {
      if (list.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    addLayer(dryList, dryMat);
    addLayer(greenList, greenMat);
    addLayer(mossList, mossMat);
    addLayer(snowList, snowMat);
  }

  private buildTrees(terrain: TerrainSystem, map: MapConfig, rng: () => number): void {
    const count = map.treeCount;
    if (count <= 0) return;

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 5.2, 6);
    trunkGeo.translate(0, 2.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: map.id === 'snow_mountains' ? '#4a3d33' : '#4a3a2a',
      roughness: 0.95
    });

    const pineGeo = new THREE.ConeGeometry(2.6, 7.6, 7);
    pineGeo.translate(0, 6.2, 0);
    const pineMat = new THREE.MeshStandardMaterial({
      color: map.id === 'snow_mountains' ? '#3d524c' : map.id === 'forest_ravine' ? '#2c4427' : '#3a5730',
      roughness: 0.9
    });

    const pineTopGeo = new THREE.ConeGeometry(1.85, 5.4, 7);
    pineTopGeo.translate(0, 9.2, 0);

    const snowCapGeo = new THREE.ConeGeometry(2.2, 3.2, 7);
    snowCapGeo.translate(0, 10.1, 0);
    const snowCapMat = new THREE.MeshStandardMaterial({ color: '#dfe8f0', roughness: 0.85 });

    const trunks: THREE.Matrix4[] = [];
    const crowns1: THREE.Matrix4[] = [];
    const crowns2: THREE.Matrix4[] = [];
    const snowCaps: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const isRange = map.id === 'shooting_range';
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 5) {
      attempts++;
      const px = isRange
        ? (rng() > 0.5 ? 1 : -1) * (58 + rng() * 110)
        : (rng() - 0.5) * map.size * 0.82;
      const pz = isRange ? 20 - rng() * 1620 : (rng() - 0.5) * map.size * 0.82;

      // Keep central factory yard / tutorial firing line clear
      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 95) continue;
      if (map.id === 'tutorial' && Math.abs(px) < 18 && pz > -160 && pz < 35) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px + 55, pz - 18) < 22) continue;

      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.6) continue;

      const n = terrain.getNormal(px, pz);
      if (n.y < 0.72) continue;

      const s = 0.82 + rng() * 0.75;
      dummy.position.set(px, py - 0.25, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.04);
      dummy.scale.set(s, s * (0.9 + rng() * 0.35), s);
      dummy.updateMatrix();
      trunks.push(dummy.matrix.clone());
      crowns1.push(dummy.matrix.clone());
      crowns2.push(dummy.matrix.clone());
      if (map.id === 'snow_mountains') snowCaps.push(dummy.matrix.clone());

      // Solid trunk collider (blocks movement AND bullets, faithful to patch 5.0.5!)
      terrain.cylinderColliders.push({
        x: px,
        z: pz,
        radius: 0.34 * s,
        minY: py - 0.5,
        maxY: py + 5.2 * s,
        surface: 'forest_dirt'
      });
      this.recordDensity(px, pz, 1.3);
      placed++;
    }

    if (trunks.length === 0) return;

    const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) m.setMatrixAt(i, list[i]);
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
    };

    addInst(trunkGeo, trunkMat, trunks, true);
    addInst(pineGeo, pineMat, crowns1, true);
    addInst(pineTopGeo, pineMat, crowns2, true);
    if (snowCaps.length > 0) addInst(snowCapGeo, snowCapMat, snowCaps, false);
  }

  update(elapsedSec: number): void {
    for (const u of this.windUniforms) {
      u.value = elapsedSec;
    }
  }
}

function createCrossedTuftGeometry(width: number, height: number): THREE.BufferGeometry {
  // Two intersecting vertical planes rotated 60° + slight tilt for rich 3D volume from every angle
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];

  let vOffset = 0;
  for (const a of angles) {
    const hw = width * 0.5;
    const cx = Math.cos(a) * hw;
    const cz = Math.sin(a) * hw;
    positions.push(-cx, 0, -cz, cx, 0, cz, -cx, height, -cz, cx, height, cz);
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    // Upward-biased normals so ground grass blends smoothly with sun shading
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset + 1, vOffset + 3, vOffset + 2);
    vOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
