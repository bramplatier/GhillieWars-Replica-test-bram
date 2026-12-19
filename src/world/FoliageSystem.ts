import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { HeightFogUniforms } from '../core/Engine';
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
 * Next-Gen GPU Instanced Botanical System:
 *  1. True 3D Curved Grass Blade Clumps (zero blurry alpha quads up close!)
 *     with root-to-tip AO, per-instance biome tones, rolling wind gusts & REAL-TIME sniper parting!
 *  2. Wildflower & tall reed tufts (hiding prone/crouched snipers cleanly)
 *  3. 3D Arched Woodland Ferns & Chest-High Multi-Card Leafy Shrubs
 *  4. Fallen mossy logs & high-detail granite/slate ground rocks
 *  5. True 3D Branching Trees (tapered flared trunk + angled 3D limbs + volumetric sprig canopies!)
 */
export class FoliageSystem {
  readonly group = new THREE.Group();
  private readonly densityGrid = new Map<string, number>();
  private readonly cellSize = 5;
  private readonly windUniforms: { value: number }[] = [];
  private readonly sniperPosUniform = { value: new THREE.Vector3(9999, 0, 9999) };

  constructor(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    densityScale = 1.0,
    private readonly fogUniforms?: HeightFogUniforms
  ) {
    const rng = seededRng(map.id.length * 104729 + map.treeCount * 97 + 42);
    this.build3DGrassBlades(terrain, map, rng, densityScale);
    this.buildWildflowerReeds(terrain, map, assetLoader, rng, densityScale);
    this.buildBushesAndFerns(terrain, map, assetLoader, rng, densityScale);
    this.buildGroundRocksAndLogs(terrain, map, assetLoader, rng);
    this.buildBranching3DTrees(terrain, map, assetLoader, rng);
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

  setSniperPosition(x: number, y: number, z: number): void {
    this.sniperPosUniform.value.set(x, y, z);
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

  /**
   * True 3D curved grass blade clumps (6 tapered arched blades per clump).
   * Renders crisp geometry up close with rolling wind gusts & real-time sniper parting!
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
      map.id === 'shooting_range' ? 10000 :
      map.id === 'snow_mountains' ? 10000 :
      7500;
    const targetCount = Math.round(baseCount * scale);

    const geo = create3DGrassClumpGeometry();
    const uTime = { value: 0 };
    this.windUniforms.push(uTime);

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true, // Root-to-tip AO!
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    const fogU = this.fogUniforms;
    const sniperU = this.sniperPosUniform;
    mat.customProgramCacheKey = () => `grass3d_${map.id}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.35, map.windSpeed * 0.14) };
      shader.uniforms.uSniperPos = sniperU;
      if (fogU) {
        shader.uniforms.uFogHeight = fogU.uFogHeight;
        shader.uniforms.uFogFalloff = fogU.uFogFalloff;
        shader.uniforms.uFogStrength = fogU.uFogStrength;
        shader.uniforms.uSunDir = fogU.uSunDir;
        shader.uniforms.uSunScatter = fogU.uSunScatter;
      }

      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform vec3 uSniperPos;\nvarying vec3 vBladeWorld;\n` +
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
          transformed.x += gust * hFac * hFac * uWind;
          transformed.z += gust * hFac * hFac * uWind * 0.48;
          // Real-time sniper grass parting when crawling/walking through foliage!
          vec2 toGrass = instW.xz - uSniperPos.xz;
          float dSnip = length(toGrass);
          if (dSnip < 1.35 && dSnip > 0.01) {
            float push = (1.0 - dSnip / 1.35) * hFac * 0.42;
            vec2 dir = toGrass / dSnip;
            transformed.x += dir.x * push;
            transformed.z += dir.y * push;
            transformed.y -= push * 0.45;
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
            `#ifdef USE_FOG
              float vfDist = length(cameraPosition - vBladeWorld);
              float vfH = clamp(exp(-(vBladeWorld.y - uFogHeight) * uFogFalloff), 0.0, 1.0);
              float vfMist = (1.0 - exp(-vfDist * fogDensity * 1.12)) * vfH * uFogStrength;
              vec3 vfDir = normalize(vBladeWorld - cameraPosition);
              float vfSun = pow(max(dot(vfDir, normalize(uSunDir)), 0.0), 5.0);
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
      if ((surface === 'concrete' || surface === 'rust') && rng() > 0.08) continue;
      if (surface === 'stone' && rng() > 0.25) continue;
      if (surface === 'sand' && rng() > 0.36) continue;

      dummy.position.set(px, py - 0.05, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      const isLush = map.id === 'meadows' || map.id === 'forest_ravine' || map.id === 'tutorial';
      const sXZ = (0.85 + rng() * 0.72) * (isLush ? 1.18 : 0.95);
      const sY = (0.78 + rng() * 0.85) * (isLush ? 1.24 : 0.92);
      dummy.scale.set(sXZ, sY, sXZ);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      // Authentic biome color palette variation
      const v = rng();
      if (surface === 'snow') {
        c.setRGB(0.66 + v * 0.16, 0.72 + v * 0.14, 0.78 + v * 0.12);
      } else if (surface === 'dry_grass' || surface === 'sand') {
        c.setRGB(0.50 + v * 0.16, 0.44 + v * 0.14, 0.22 + v * 0.08);
      } else if (surface === 'forest_moss' || surface === 'forest_dirt') {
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
   * Tall wildflower & golden reed tufts (hides prone/crouched snipers cleanly).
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
      (map.id === 'meadows' ? 2800 : map.id === 'forest_ravine' ? 2200 : map.id === 'tutorial' ? 1600 : 1200) *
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

    const flowerMats: THREE.Matrix4[] = [];
    const reedMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const isRange = map.id === 'shooting_range';
    const spreadX = isRange ? 155 : map.size * 0.45;
    const spreadZ = isRange ? 1580 : map.size * 0.45;

    for (let i = 0; i < count; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (24 + rng() * 120) : (rng() - 0.5) * spreadX * 2;
      const pz = isRange ? 15 - rng() * spreadZ : (rng() - 0.5) * spreadZ * 2;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.14) continue;
      const surf = terrain.getSurfaceType(px, pz);
      if (surf === 'stone' || surf === 'concrete') continue;

      dummy.position.set(px, py - 0.08, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      const s = 0.92 + rng() * 0.65;
      dummy.scale.set(s, s * (0.85 + rng() * 0.5), s);
      dummy.updateMatrix();
      if (rng() < 0.48) flowerMats.push(dummy.matrix.clone());
      else reedMats.push(dummy.matrix.clone());
      this.recordDensity(px, pz, 0.75);
    }

    const geo = createCrossedTuftGeometry(1.55, 1.25);
    if (flowerMats.length > 0) {
      const m = new THREE.InstancedMesh(geo, flowerMat, flowerMats.length);
      flowerMats.forEach((mat4, i) => m.setMatrixAt(i, mat4));
      m.instanceMatrix.needsUpdate = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    if (reedMats.length > 0) {
      const m = new THREE.InstancedMesh(geo, reedMat, reedMats.length);
      reedMats.forEach((mat4, i) => m.setMatrixAt(i, mat4));
      m.instanceMatrix.needsUpdate = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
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
    const bushCount = Math.round(
      (isRange ? 260 : map.id === 'forest_ravine' ? 920 : map.id === 'meadows' ? 480 : 320) *
      Math.max(0.4, densityScale)
    );
    const fernCount = Math.round(
      (map.id === 'forest_ravine' || map.id === 'tutorial' ? 760 : map.id === 'meadows' ? 280 : 60) *
      Math.max(0.4, densityScale)
    );

    const bushMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture(isSnow ? 'snow_tuft.png' : 'bush_foliage.png'),
      map.windSpeed * 0.65,
      isSnow ? '#dce5ef' : '#a8bd86',
      0.34,
      `bush_${map.id}`
    );
    const fernMat = this.createAlphaFoliageMaterial(
      assetLoader.getTexture('fern_cluster.png'),
      map.windSpeed * 0.8,
      '#9ec27a',
      0.32,
      `fern_${map.id}`
    );

    const dummy = new THREE.Object3D();
    const spread = isRange ? 155 : map.size * 0.44;
    const place = (count: number, geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, minS: number, maxS: number, dAmt: number) => {
      const matrices: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const px = isRange ? (rng() > 0.5 ? 1 : -1) * (42 + rng() * 115) : (rng() - 0.5) * spread * 2;
        const pz = isRange ? 10 - rng() * 1550 : (rng() - 0.5) * spread * 2;
        if (map.id === 'tutorial' && Math.abs(px) < 12 && pz > -135 && pz < 18) continue;
        const py = terrain.getGroundHeight(px, pz);
        if (py <= map.waterLevel + 0.16) continue;
        if (terrain.getNormal(px, pz).y < 0.72) continue;

        dummy.position.set(px, py - 0.1, pz);
        dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.09);
        const s = minS + rng() * (maxS - minS);
        dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        this.recordDensity(px, pz, dAmt);
      }
      if (matrices.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
      matrices.forEach((m4, i) => inst.setMatrixAt(i, m4));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    };

    place(bushCount, createCrossedTuftGeometry(2.15, 1.55), bushMat, 0.78, 1.38, 1.9);
    place(fernCount, createCrossedTuftGeometry(1.7, 1.08), fernMat, 0.76, 1.28, 1.2);
  }

  private buildGroundRocksAndLogs(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): void {
    const isRange = map.id === 'shooting_range';
    const rockCount = isRange ? 150 : 320;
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
      map: assetLoader.cloneRepeated('terrain_rock.png', 1.8, 1.8),
      normalMap: assetLoader.cloneRepeated('terrain_rock_n.png', 1.8, 1.8),
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: assetLoader.cloneRepeated('terrain_rock_r.png', 1.8, 1.8),
      roughness: 0.86,
      color: map.id === 'factory_desert' ? '#c8b89a' : map.id === 'snow_mountains' ? '#c6cfd8' : '#b2b6b0'
    });

    const dummy = new THREE.Object3D();
    const rockMats: THREE.Matrix4[] = [];
    const spread = isRange ? 150 : map.size * 0.45;
    for (let i = 0; i < rockCount; i++) {
      const px = isRange ? (rng() > 0.5 ? 1 : -1) * (46 + rng() * 100) : (rng() - 0.5) * spread * 2;
      const pz = isRange ? -rng() * 1500 : (rng() - 0.5) * spread * 2;
      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 42) continue;
      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.05) continue;
      dummy.position.set(px, py + 0.05, pz);
      dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
      const s = 0.5 + rng() * 1.45;
      dummy.scale.set(s * (0.9 + rng() * 0.45), s * 0.72, s * (0.9 + rng() * 0.45));
      dummy.updateMatrix();
      rockMats.push(dummy.matrix.clone());
    }
    if (rockMats.length > 0) {
      const inst = new THREE.InstancedMesh(rockGeo, rockMat, rockMats.length);
      rockMats.forEach((m4, i) => inst.setMatrixAt(i, m4));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    // Fallen mossy logs for organic woodland prone cover!
    if (map.id === 'forest_ravine' || map.id === 'snow_mountains') {
      const logGeo = new THREE.CylinderGeometry(0.28, 0.36, 4.6, 8);
      logGeo.rotateZ(Math.PI / 2);
      const logMat = new THREE.MeshStandardMaterial({
        map: assetLoader.cloneRepeated('bark.png', 2, 1.5),
        normalMap: assetLoader.cloneRepeated('bark_n.png', 2, 1.5),
        roughnessMap: assetLoader.cloneRepeated('bark_r.png', 2, 1.5),
        roughness: 0.92
      });
      const logMats: THREE.Matrix4[] = [];
      for (let i = 0; i < 36; i++) {
        const px = (rng() - 0.5) * map.size * 0.78;
        const pz = (rng() - 0.5) * map.size * 0.78;
        const py = terrain.getGroundHeight(px, pz);
        if (py <= map.waterLevel + 0.35) continue;
        dummy.position.set(px, py + 0.16, pz);
        dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.12);
        const s = 0.8 + rng() * 0.7;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        logMats.push(dummy.matrix.clone());
      }
      if (logMats.length > 0) {
        const inst = new THREE.InstancedMesh(logGeo, logMat, logMats.length);
        logMats.forEach((m4, i) => inst.setMatrixAt(i, m4));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        this.group.add(inst);
      }
    }
  }

  /**
   * True 3D branching trees: flared root trunk + angled 3D limbs + volumetric
   * 3D-angled sprig clusters (no cone trees, no flat horizontal pancakes!).
   */
  private buildBranching3DTrees(
    terrain: TerrainSystem,
    map: MapConfig,
    assetLoader: AssetLoader,
    rng: () => number
  ): void {
    const count = map.treeCount;
    if (count <= 0) return;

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

      if (map.id === 'factory_desert' && Math.hypot(px, pz) < 80) continue;
      if (map.id === 'tutorial' && Math.abs(px) < 16 && pz > -140 && pz < 25) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px + 42, pz - 14) < 16) continue;
      if (map.id === 'forest_ravine' && Math.hypot(px - 10, pz + 4) < 11) continue;

      const py = terrain.getGroundHeight(px, pz);
      if (py <= map.waterLevel + 0.55) continue;
      if (terrain.getNormal(px, pz).y < 0.7) continue;

      const s = 0.88 + rng() * 0.72;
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
        surface: 'forest_dirt'
      });
      this.recordDensity(px, pz, 1.6);
      placed++;
    }

    if (trunks.length === 0) return;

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

    mat.customProgramCacheKey = () => `alpha_foliage_${cacheKey}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = { value: Math.max(0.3, windSpeed * 0.12) };
      if (fogU) {
        shader.uniforms.uFogHeight = fogU.uFogHeight;
        shader.uniforms.uFogFalloff = fogU.uFogFalloff;
        shader.uniforms.uFogStrength = fogU.uFogStrength;
        shader.uniforms.uSunDir = fogU.uSunDir;
        shader.uniforms.uSunScatter = fogU.uSunScatter;
      }

      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nvarying vec3 vFolWorld;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFactor = clamp(position.y * 0.55, 0.0, 1.0);
          #ifdef USE_INSTANCING
            float phase = instanceMatrix[3][0] * 0.41 + instanceMatrix[3][2] * 0.37;
          #else
            float phase = 0.0;
          #endif
          float sway = sin(uTime * 1.7 + phase) * 0.65 + sin(uTime * 2.9 + phase * 1.6) * 0.35;
          transformed.x += sway * hFactor * hFactor * uWind;
          transformed.z += cos(uTime * 1.35 + phase) * hFactor * hFactor * uWind * 0.5;`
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
            `#ifdef USE_FOG
              float vfDist = length(cameraPosition - vFolWorld);
              float vfH = clamp(exp(-(vFolWorld.y - uFogHeight) * uFogFalloff), 0.0, 1.0);
              float vfMist = (1.0 - exp(-vfDist * fogDensity * 1.12)) * vfH * uFogStrength;
              vec3 vfDir = normalize(vFolWorld - cameraPosition);
              float vfSun = pow(max(dot(vfDir, normalize(uSunDir)), 0.0), 5.0);
              vec3 vfCol = mix(fogColor, uSunScatter, vfSun * 0.5);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, vfCol, clamp(vfMist, 0.0, 0.9));
            #endif`
          );
      }
    };

    return mat;
  }

  update(elapsedSec: number): void {
    for (const u of this.windUniforms) u.value = elapsedSec;
  }
}

/**
 * Generates 6 curved, tapered 3D grass blades radiating from a root cluster
 * with vertex-color root-to-tip ambient occlusion (dark roots, sunlit tips!).
 */
function create3DGrassClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const blades = 7;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (b % 2) * 0.3;
    const rad = 0.08 + (b % 3) * 0.16;
    const ox = Math.cos(a) * rad;
    const oz = Math.sin(a) * rad;
    const dirX = Math.cos(a + 0.25);
    const dirZ = Math.sin(a + 0.25);
    const sideX = -dirZ;
    const sideZ = dirX;
    const height = 0.62 + (b % 3) * 0.18;
    const width = 0.095;
    const lean = 0.22 + (b % 2) * 0.14;

    // 3 vertical segments -> curved blade tapering to crisp tip
    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = height * t;
      const bend = lean * t * t;
      const hw = width * 0.5 * (1 - t * 0.88);
      const ao = 0.36 + t * 0.72; // Deep grounded root AO -> sunlit blade tip!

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

    // Triangles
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

/**
 * Builds a merged 3D woody tree skeleton with flared root base and 6 angled limbs.
 */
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

  // Flared root buttress + main tapered trunk
  const base = new THREE.CylinderGeometry(0.28, 0.48, 2.2, 8);
  base.translate(0, 1.1, 0);
  pushCyl(base);

  const main = new THREE.CylinderGeometry(0.11, 0.28, 6.2, 8);
  main.translate(0, 5.1, 0);
  pushCyl(main);

  // 6 angled structural limbs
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

  // Merge buffers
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

/**
 * Volumetric angled spruce-pine boughs wrapping naturally around 3D limbs (no flat discs!).
 */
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
