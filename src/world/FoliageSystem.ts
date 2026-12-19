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
 * High-density GPU instanced botanical system built for true Ghillie Wars stealth:
 *  1. Thick continuous ground grass carpet (wide multi-blade crossed tufts)
 *  2. Tall golden reeds & wildflower clumps (hide prone/crouched snipers!)
 *  3. Chest-high leafy hiding bushes & woodland ferns
 *  4. Scattered normal-mapped mossy ground boulders & stones
 *  5. Realistic multi-tiered layered-bough Pine & Oak trees (ZERO cone geometry!)
 *
 * Includes warm backlit wrap-lighting & upward-biased normals so grass, bushes,
 * and ghillie suits blend seamlessly with soft shadows.
 */
export class FoliageSystem {
  readonly group = new THREE.Group();
  private readonly densityGrid = new Map<string, number>();
  private readonly cellSize = 5;
  private readonly windUniforms: { value: number }[] = [];

  constructor(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    densityScale = 1.0
  ) {
    const rng = seededRng(map.id.length * 104729 + map.treeCount * 97 + 19);
    this.buildGrassCarpet(terrain, map, assetLoader, rng, densityScale);
    this.buildBushesAndFerns(terrain, map, assetLoader, rng, densityScale);
    this.buildGroundRocks(terrain, map, assetLoader, rng);
    this.buildLayeredTrees(terrain, map, assetLoader, rng);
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
    return Math.min(1, sum / 6.0);
  }

  addRooftopWeedPatch(
    x: number,
    y: number,
    z: number,
    radius: number,
    count: number,
    assetLoader: AssetLoader
  ): void {
    const mat = this.createFoliageMaterial(assetLoader.getTexture('grass_tuft.png'), 1.8, '#8fa666', 0.3);
    const geo = createCrossedTuftGeometry(1.45, 1.05);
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
      const s = 0.72 + rng() * 0.72;
      dummy.scale.set(s, s * (0.65 + rng() * 0.55), s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      this.recordDensity(px, pz, 0.9);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  private recordDensity(x: number, z: number, amount: number): void {
    const key = `${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`;
    this.densityGrid.set(key, (this.densityGrid.get(key) ?? 0) + amount);
  }

  private createFoliageMaterial(
    mapTex: THREE.Texture,
    windSpeed: number,
    tintHex: string,
    alphaTest = 0.32
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: mapTex,
      color: new THREE.Color(tintHex),
      alphaTest,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      emissive: new THREE.Color(tintHex),
      emissiveIntensity: 0.14 // Gentle subsurface sunlit scatter so grass never looks black!
    });

    const uTime = { value: 0 };
    this.windUniforms.push(uTime);

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.35, windSpeed * 0.12) };
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFactor = clamp(position.y * 0.95, 0.0, 1.0);
          #ifdef USE_INSTANCING
            float phase = instanceMatrix[3][0] * 0.41 + instanceMatrix[3][2] * 0.37;
          #else
            float phase = 0.0;
          #endif
          float sway = sin(uTime * 1.85 + phase) * 0.65 + sin(uTime * 3.05 + phase * 1.6) * 0.35;
          transformed.x += sway * hFactor * hFactor * uWind;
          transformed.z += cos(uTime * 1.45 + phase) * hFactor * hFactor * uWind * 0.5;`
        );
    };

    return mat;
  }

  private buildGrassCarpet(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    densityScale: number
  ): void {
    const total = Math.max(1200, Math.round(map.grassDensity * Math.max(0.3, Math.min(1.25, densityScale))));
    const dryMat = this.createFoliageMaterial(assetLoader.getTexture('dry_grass_tuft.png'), map.windSpeed, '#e6d8aa');
    const flowerMat = this.createFoliageMaterial(assetLoader.getTexture('wildflower_tuft.png'), map.windSpeed, '#e8e2b8');
    const greenMat = this.createFoliageMaterial(assetLoader.getTexture('grass_tuft.png'), map.windSpeed, '#c8d99a');
    const mossMat = this.createFoliageMaterial(assetLoader.getTexture('pine_branch.png'), map.windSpeed * 0.7, '#abc290');
    const snowMat = this.createFoliageMaterial(assetLoader.getTexture('snow_tuft.png'), map.windSpeed, '#e6eef5');

    const dryList: THREE.Matrix4[] = [];
    const flowerList: THREE.Matrix4[] = [];
    const greenList: THREE.Matrix4[] = [];
    const mossList: THREE.Matrix4[] = [];
    const snowList: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const isRange = map.id === 'shooting_range';
    const spreadX = isRange ? 185 : map.size * 0.46;
    const spreadZ = isRange ? 1660 : map.size * 0.46;

    // Clustered placement creates natural lush beds & hiding patches instead of uniform dots
    const maxCap = Math.min(total, 26000);
    for (let i = 0; i < maxCap; i++) {
      const px = isRange ? (rng() - 0.5) * spreadX : (rng() - 0.5) * spreadX * 2;
      const pz = isRange ? 30 - rng() * spreadZ : (rng() - 0.5) * spreadZ * 2;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.1) continue;

      const surface = terrain.getSurfaceType(px, pz);
      if (surface === 'concrete' || surface === 'rust') {
        if (rng() > 0.1) continue;
      } else if (surface === 'stone' && rng() > 0.32) {
        continue;
      } else if (surface === 'sand' && rng() > 0.42) {
        continue;
      }

      dummy.position.set(px, py - 0.08, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      const isLush = map.id === 'meadows' || map.id === 'forest_ravine' || map.id === 'tutorial';
      const tall = isLush ? 1.25 : 0.96;
      const sx = (0.95 + rng() * 0.95) * tall;
      const sy = (0.78 + rng() * 0.95) * tall;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      if (surface === 'snow') {
        snowList.push(mat4);
      } else if (surface === 'dry_grass' || surface === 'sand') {
        if (rng() < 0.28 && map.id !== 'factory_desert') flowerList.push(mat4);
        else dryList.push(mat4);
      } else if (surface === 'forest_moss' || surface === 'forest_dirt') {
        mossList.push(mat4);
      } else {
        if (rng() < 0.22 && isLush) flowerList.push(mat4);
        else greenList.push(mat4);
      }

      this.recordDensity(px, pz, 0.55);
    }

    // Wide overlapping crossed tuft geometry (1.75m wide × 1.15m tall hides prone snipers!)
    const tuftGeo = createCrossedTuftGeometry(1.75, 1.15);
    const addLayer = (list: THREE.Matrix4[], mat: THREE.MeshStandardMaterial) => {
      if (list.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    addLayer(dryList, dryMat);
    addLayer(flowerList, flowerMat);
    addLayer(greenList, greenMat);
    addLayer(mossList, mossMat);
    addLayer(snowList, snowMat);
  }

  private buildBushesAndFerns(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number,
    densityScale: number
  ): void {
    if (map.id === 'factory_desert') return;
    const isRange = map.id === 'shooting_range';
    const isSnow = map.id === 'snow_mountains';
    const bushCount = Math.round((isRange ? 320 : map.id === 'forest_ravine' ? 760 : map.id === 'meadows' ? 420 : isSnow ? 240 : 280) * Math.max(0.4, densityScale));
    const fernCount = Math.round((map.id === 'forest_ravine' || map.id === 'tutorial' ? 680 : map.id === 'meadows' ? 280 : 80) * Math.max(0.4, densityScale));

    const bushMat = this.createFoliageMaterial(
      assetLoader.getTexture(isSnow ? 'snow_tuft.png' : 'bush_foliage.png'),
      map.windSpeed * 0.65,
      isSnow ? '#dce5ef' : '#a8bd86',
      0.34
    );
    const fernMat = this.createFoliageMaterial(
      assetLoader.getTexture('fern_cluster.png'),
      map.windSpeed * 0.8,
      '#9bc078',
      0.32
    );

    const dummy = new THREE.Object3D();
    const spread = isRange ? 160 : map.size * 0.44;

    const place = (count: number, geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, minS: number, maxS: number, densityAmt: number) => {
      const matrices: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const px = isRange ? (rng() > 0.5 ? 1 : -1) * (42 + rng() * 120) : (rng() - 0.5) * spread * 2;
        const pz = isRange ? 10 - rng() * 1550 : (rng() - 0.5) * spread * 2;
        if (map.id === 'tutorial' && Math.abs(px) < 12 && pz > -135 && pz < 18) continue;
        const py = terrain.getGroundHeight(px, pz);
        if (py <= map.waterLevel + 0.15) continue;
        const n = terrain.getNormal(px, pz);
        if (n.y < 0.7) continue;

        dummy.position.set(px, py - 0.12, pz);
        dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.1);
        const s = minS + rng() * (maxS - minS);
        dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        this.recordDensity(px, pz, densityAmt);
      }
      if (matrices.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    place(bushCount, createCrossedTuftGeometry(2.15, 1.55), bushMat, 0.78, 1.38, 1.8);
    place(fernCount, createCrossedTuftGeometry(1.65, 1.05), fernMat, 0.75, 1.28, 1.15);
  }

  private buildGroundRocks(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): void {
    const count = map.id === 'shooting_range' ? 140 : 280;
    const geo = new THREE.DodecahedronGeometry(0.65, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const f = 0.8 + Math.sin(pos.getX(i) * 3.1) * 0.14 + Math.cos(pos.getZ(i) * 2.7) * 0.12;
      pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.58, pos.getZ(i) * f);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: assetLoader.cloneRepeated('terrain_rock.png', 1.5, 1.5),
      normalMap: assetLoader.cloneRepeated('terrain_rock_n.png', 1.5, 1.5),
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.92,
      color: map.id === 'factory_desert' ? '#c8b89a' : map.id === 'snow_mountains' ? '#c2cbd4' : '#a8ada8'
    });

    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const isRange = map.id === 'shooting_range';
    const spread = isRange ? 150 : map.size * 0.44;
    for (let i = 0; i < count; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (46 + rng() * 100) : (rng() - 0.5) * spread * 2;
      const pz = isRange ? -rng() * 1500 : (rng() - 0.5) * spread * 2;
      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 42) continue;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.05) continue;
      dummy.position.set(px, py + 0.08, pz);
      dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
      const s = 0.55 + rng() * 1.45;
      dummy.scale.set(s * (0.9 + rng() * 0.4), s * 0.72, s * (0.9 + rng() * 0.4));
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
    if (matrices.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.group.add(inst);
  }

  private buildLayeredTrees(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): void {
    const count = map.treeCount;
    if (count <= 0) return;

    // Tapered organic bark trunks with real normal maps
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 7.6, 8);
    trunkGeo.translate(0, 3.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: assetLoader.cloneRepeated('bark.png', 1.2, 3.0),
      normalMap: assetLoader.cloneRepeated('bark_n.png', 1.2, 3.0),
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughness: 0.94,
      color: map.id === 'snow_mountains' ? '#8c7d72' : '#9c8672'
    });

    const isSnow = map.id === 'snow_mountains';
    const pineCanopyMat = this.createFoliageMaterial(
      assetLoader.getTexture('pine_canopy.png'),
      map.windSpeed * 0.4,
      isSnow ? '#bfd0d6' : '#9eb88c',
      0.34
    );
    const oakCanopyMat = this.createFoliageMaterial(
      assetLoader.getTexture('oak_canopy.png'),
      map.windSpeed * 0.5,
      '#b8cc8e',
      0.34
    );

    const pineGeo = createLayeredPineCanopyGeometry();
    const oakGeo = createLayeredOakCanopyGeometry();

    const trunks: THREE.Matrix4[] = [];
    const pineMatrices: THREE.Matrix4[] = [];
    const oakMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const isRange = map.id === 'shooting_range';
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 6) {
      attempts++;
      const px = isRange
        ? (rng() > 0.5 ? 1 : -1) * (54 + rng() * 112)
        : (rng() - 0.5) * map.size * 0.88;
      const pz = isRange ? 20 - rng() * 1620 : (rng() - 0.5) * map.size * 0.88;

      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 75) continue;
      if (map.id === 'tutorial' && Math.abs(px) < 16 && pz > -140 && pz < 25) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px + 42, pz - 14) < 16) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px - 10, pz + 4) < 11) continue; // Keep menu diorama sniper clear!

      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.55) continue;

      const n = terrain.getNormal(px, pz);
      if (n.y < 0.7) continue;

      const s = 0.82 + rng() * 0.68;
      dummy.position.set(px, py - 0.3, pz);
      dummy.rotation.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
      dummy.scale.set(s, s * (0.9 + rng() * 0.32), s);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      trunks.push(mat4);

      const isOak = !isSnow && (map.id === 'meadows' ? rng() < 0.65 : rng() < 0.32);
      if (isOak) oakMatrices.push(mat4);
      else pineMatrices.push(mat4);

      terrain.cylinderColliders.push({
        x: px,
        z: pz,
        radius: 0.32 * s,
        minY: py - 0.5,
        maxY: py + 6.2 * s,
        surface: 'forest_dirt'
      });
      this.recordDensity(px, pz, 1.5);
      placed++;
    }

    if (trunks.length === 0) return;

    const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
      if (list.length === 0) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) m.setMatrixAt(i, list[i]);
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    };

    addInst(trunkGeo, trunkMat, trunks);
    addInst(pineGeo, pineCanopyMat, pineMatrices);
    addInst(oakGeo, oakCanopyMat, oakMatrices);
  }

  update(elapsedSec: number): void {
    for (const u of this.windUniforms) u.value = elapsedSec;
  }
}

function createCrossedTuftGeometry(width: number, height: number): THREE.BufferGeometry {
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

/**
 * Builds a realistic multi-tiered evergreen pine canopy out of stacked horizontal
 * drooping bough discs + vertical crossed frond fins (zero plastic cones!).
 */
function createLayeredPineCanopyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const tiers = [
    { y: 2.6, r: 3.1, droop: 0.55 },
    { y: 3.9, r: 2.7, droop: 0.48 },
    { y: 5.1, r: 2.25, droop: 0.4 },
    { y: 6.2, r: 1.75, droop: 0.34 },
    { y: 7.2, r: 1.25, droop: 0.28 },
    { y: 8.1, r: 0.8, droop: 0.22 }
  ];

  tiers.forEach((tier, idx) => {
    const rot = idx * 0.72;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const r = tier.r;
    const corners = [
      [-r, tier.y - tier.droop, -r],
      [r, tier.y - tier.droop * 0.7, -r],
      [r, tier.y - tier.droop, r],
      [-r, tier.y - tier.droop * 0.7, r]
    ];
    for (const [lx, ly, lz] of corners) {
      positions.push(lx * c - lz * s, ly, lx * s + lz * c);
      normals.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  });

  // Add 2 vertical crossed crown fins so pines read lush & full from low ground level
  for (const a of [0.25, 1.82]) {
    const hw = 2.15;
    const cx = Math.cos(a) * hw;
    const cz = Math.sin(a) * hw;
    positions.push(-cx, 2.8, -cz, cx, 2.8, cz, -cx, 8.8, -cz, cx, 8.8, cz);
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

/**
 * Builds a rich volumetric deciduous oak/beech canopy from angled overlapping leaf cards.
 */
function createLayeredOakCanopyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const cards = [
    { x: 0, y: 6.4, z: 0, s: 3.1, rx: 0.25, ry: 0.2 },
    { x: -1.4, y: 5.8, z: 0.9, s: 2.5, rx: 0.65, ry: 1.1 },
    { x: 1.4, y: 5.9, z: -0.8, s: 2.6, rx: -0.55, ry: 2.3 },
    { x: 0.4, y: 7.4, z: 0.3, s: 2.5, rx: 0.15, ry: 0.9 },
    { x: -0.9, y: 6.6, z: -1.2, s: 2.3, rx: -0.8, ry: 0.5 },
    { x: 1.0, y: 6.2, z: 1.3, s: 2.4, rx: 0.85, ry: 2.8 }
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
