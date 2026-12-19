import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import type { AssetLoader } from '../core/AssetLoader';
import type { MapConfig, SurfaceType, WeatherType } from '../types/game';
import type { FoliageSystem } from './FoliageSystem';
import type { TerrainSystem } from './TerrainSystem';

export interface TrinketPickup {
  id: string;
  name: string;
  hint: string;
  position: THREE.Vector3;
  mesh: THREE.Mesh;
  collected: boolean;
}

export interface RangeTarget {
  distanceMeters: number;
  isMoving: boolean;
  baseX: number;
  baseY: number;
  baseZ: number;
  hitCount: number;
  mesh: THREE.Group;
  hitCenter: THREE.Vector3;
  hitRadius: number;
  phase: number;
}

export class MapBuilder {
  readonly group = new THREE.Group();
  readonly trinkets: TrinketPickup[] = [];
  readonly rangeTargets: RangeTarget[] = [];
  readonly flagBases: Record<1 | 2, THREE.Vector3> = {
    1: new THREE.Vector3(-60, 0, 40),
    2: new THREE.Vector3(60, 0, -40)
  };
  private water: Water | null = null;
  private snowParticles: THREE.Points | null = null;
  private rainLines: THREE.LineSegments | null = null;
  private waterfallMist: THREE.Points | null = null;
  private dustMotes: THREE.Points | null = null;
  private birds: THREE.Mesh[] = [];
  private readonly weather: WeatherType;

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly foliage: FoliageSystem,
    private readonly map: MapConfig,
    private readonly assetLoader: AssetLoader,
    discoveredTrinkets: string[],
    private readonly sunDirection = new THREE.Vector3(0.55, 0.62, 0.45),
    weather: WeatherType = 'clear'
  ) {
    this.weather = weather;
    this.buildWaterPlane();
    this.buildMapLandmarks();
    this.buildTrinkets(discoveredTrinkets);
    if (map.hasSnowfall || weather === 'snow') this.buildSnowfall();
    else if (weather === 'rain' || weather === 'heavy_rain') this.buildRainStreaks(weather === 'heavy_rain');
    else this.buildSunlitMotes();
    if (map.id === 'meadows' || map.id === 'forest_ravine' || map.id === 'coast_dunes') {
      this.buildAmbientBirds();
    }
  }

  private addBox(
    x: number,
    yCenter: number,
    z: number,
    w: number,
    h: number,
    d: number,
    surface: SurfaceType,
    texFile: string,
    walkableTop = true,
    tint = '#ffffff'
  ): THREE.Mesh {
    const repX = Math.max(1, w / 4);
    const repY = Math.max(1, h / 4);
    const tex = this.assetLoader.cloneRepeated(texFile, repX, repY);
    const nTex = this.assetLoader.cloneRepeated(texFile.replace(/\.png$/, '_n.png'), repX, repY);
    const rTex = this.assetLoader.cloneRepeated(texFile.replace(/\.png$/, '_r.png'), repX, repY);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: nTex,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: rTex,
      color: new THREE.Color(tint),
      roughness: surface === 'rust' ? 0.82 : 0.9,
      metalness: surface === 'rust' ? 0.28 : 0.04
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, yCenter, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

        this.terrain.boxColliders.push({
          minX: x - w / 2,
          maxX: x + w / 2,
          minY: yCenter - h / 2,
          maxY: yCenter + h / 2,
          minZ: z - d / 2,
          maxZ: z + d / 2,
          surface,
          walkableTop,
          vaultable: h <= 1.45
        });
        return mesh;
      }

  /**
   * Builds an enterable ruined or woodland building wall with real doorway/window openings
   * at crouch/kneel bracing height so snipers can fire from deep interior shadows!
   */
  private addWindowWallX(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thick: number,
    surface: SurfaceType,
    texFile: string,
    tint = '#d0cbc2'
  ): void {
    // Left pier, right pier, low windowsill (braceable + vaultable!), and top lintel
    const gapW = Math.min(2.8, length * 0.34);
    const pierW = (length - gapW) * 0.5;
    this.addBox(cx - (gapW + pierW) * 0.5, baseY + height * 0.5, cz, pierW, height, thick, surface, texFile, false, tint);
    this.addBox(cx + (gapW + pierW) * 0.5, baseY + height * 0.5, cz, pierW, height, thick, surface, texFile, false, tint);
    this.addBox(cx, baseY + 0.52, cz, gapW, 1.04, thick, surface, texFile, true, tint);
    this.addBox(cx, baseY + height - 0.35, cz, gapW, 0.7, thick, surface, texFile, false, tint);
  }

  private addDoorWallX(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thick: number,
    surface: SurfaceType,
    texFile: string,
    tint = '#d0cbc2'
  ): void {
    const doorW = Math.min(2.4, length * 0.28);
    const pierW = (length - doorW) * 0.5;
    this.addBox(cx - (doorW + pierW) * 0.5, baseY + height * 0.5, cz, pierW, height, thick, surface, texFile, false, tint);
    this.addBox(cx + (doorW + pierW) * 0.5, baseY + height * 0.5, cz, pierW, height, thick, surface, texFile, false, tint);
    if (height > 2.6) {
      this.addBox(cx, baseY + height - 0.45, cz, doorW, 0.9, thick, surface, texFile, false, tint);
    }
  }

  private addBoulder(x: number, z: number, radius: number, squashY = 0.72): void {
    const y = this.terrain.getGroundHeight(x, z);
    const geo = new THREE.DodecahedronGeometry(radius, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const n = 0.84 + Math.sin(pos.getX(i) * 2.1 + x) * 0.1 + Math.cos(pos.getZ(i) * 1.9 + z) * 0.09;
      pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n * squashY, pos.getZ(i) * n);
    }
    geo.computeVertexNormals();
    const tex = this.assetLoader.cloneRepeated('terrain_rock.png', 2, 2);
    const nTex = this.assetLoader.cloneRepeated('terrain_rock_n.png', 2, 2);
    const rTex = this.assetLoader.cloneRepeated('terrain_rock_r.png', 2, 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: nTex,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: rTex,
      roughness: 0.88
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + radius * 0.22 * squashY, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    this.terrain.cylinderColliders.push({
      x,
      z,
      radius: radius * 0.85,
      minY: y - 1,
      maxY: y + radius * squashY * 1.15,
      surface: 'stone'
    });
  }

  private addLadder(x: number, z: number, minY: number, maxY: number, normalX: number, normalZ: number): void {
    const h = maxY - minY;
    const mat = new THREE.MeshStandardMaterial({ color: '#453e37', roughness: 0.8, metalness: 0.45 });
    const railGeo = new THREE.BoxGeometry(0.08, h, 0.08);
    const rungGeo = new THREE.BoxGeometry(0.56, 0.06, 0.06);
    const g = new THREE.Group();
    const l = new THREE.Mesh(railGeo, mat);
    l.position.set(-0.28, h / 2, 0);
    const r = new THREE.Mesh(railGeo, mat);
    r.position.set(0.28, h / 2, 0);
    g.add(l, r);
    const rungs = Math.max(4, Math.floor(h / 0.45));
    for (let i = 1; i < rungs; i++) {
      const rung = new THREE.Mesh(rungGeo, mat);
      rung.position.set(0, (i / rungs) * h, 0);
      g.add(rung);
    }
    g.position.set(x, minY, z);
    g.rotation.y = Math.atan2(normalX, normalZ);
    this.group.add(g);

    this.terrain.ladders.push({ x, z, minY, maxY, normalX, normalZ, radius: 1.3 });
  }

  private buildWaterPlane(): void {
    if (this.map.waterLevel < -15) return;
    const size = this.map.size * 1.65;
    const geo = new THREE.PlaneGeometry(size, size);
    const waterNormals = this.assetLoader.getTexture('water_normals.png');
    waterNormals.wrapS = THREE.RepeatWrapping;
    waterNormals.wrapT = THREE.RepeatWrapping;

    this.water = new Water(geo, {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals,
      sunDirection: this.sunDirection.clone().normalize(),
      sunColor: 0xffe9be,
      waterColor: this.map.id === 'coast_dunes' ? 0x0e4460 : 0x163840,
      distortionScale: this.map.id === 'coast_dunes' ? 1.8 : 1.2,
      fog: true
    });
    this.water.receiveShadow = false;
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = this.map.waterLevel;
    this.group.add(this.water);
  }

  private buildMapLandmarks(): void {
    switch (this.map.id) {
      case 'forest_ravine': {
        this.flagBases[1].set(-68, this.terrain.getGroundHeight(-68, 42), 42);
        this.flagBases[2].set(68, this.terrain.getGroundHeight(68, -42), -42);
        const boulders: [number, number, number][] = [
          [13, -7, 3.8], [18, -10, 2.5], [8, -11, 2.1],
          [-18, 18, 3.2], [-30, 8, 2.8], [-54, 18, 4.9], [-56, 10, 4.4],
          [42, 30, 4.2], [-72, -60, 5.4], [-80, -68, 4.2],
          [58, 66, 4.5], [-86, 58, 4.0], [82, -74, 4.8], [26, -58, 3.6]
        ];
        for (const [bx, bz, br] of boulders) this.addBoulder(bx, bz, br);

        const wy = this.terrain.getGroundHeight(68, -52);
        this.addBox(68, wy + 5.2, -52, 6.2, 0.4, 6.2, 'wood', 'terrain_wood.png', true, '#b09674');
        for (const [ox, oz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
          this.addBox(68 + ox, wy + 2.6, -52 + oz, 0.42, 5.2, 0.42, 'wood', 'terrain_wood.png', false, '#8a6f4e');
        }
        this.addLadder(68, -48.6, wy, wy + 5.4, 0, 1);

        // Enterable weathered wooden ranger cabin beside clearing
        const cy = this.terrain.getGroundHeight(14, -36);
        this.addBox(14, cy + 0.15, -36, 9.2, 0.3, 7.6, 'wood', 'terrain_wood.png', true, '#a48a6a');
        this.addDoorWallX(14, cy + 0.3, -32.4, 9.2, 3.2, 0.42, 'wood', 'terrain_wood.png', '#9a7d5c');
        this.addWindowWallX(14, cy + 0.3, -39.6, 9.2, 3.2, 0.42, 'wood', 'terrain_wood.png', '#9a7d5c');
        this.addBox(9.6, cy + 1.9, -36, 0.42, 3.2, 7.2, 'wood', 'terrain_wood.png', false, '#8b6e4d');
        this.addBox(18.4, cy + 1.9, -36, 0.42, 3.2, 7.2, 'wood', 'terrain_wood.png', false, '#8b6e4d');
        this.addBox(14, cy + 3.65, -36, 10.2, 0.36, 8.6, 'wood', 'terrain_wood.png', true, '#6d5840');
        this.addLadder(18.9, -36, cy, cy + 3.85, 1, 0);

        const wfMat = new THREE.MeshBasicMaterial({
          color: '#dceef5',
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide
        });
        const wf = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 14), wfMat);
        wf.position.set(-48, 4.6, 14);
        wf.rotation.y = Math.PI / 2;
        this.group.add(wf);
        this.buildWaterfallMist(-46, -1.5, 14);
        break;
      }
      case 'meadows': {
        this.flagBases[1].set(-68, this.terrain.getGroundHeight(-68, 38), 38);
        this.flagBases[2].set(68, this.terrain.getGroundHeight(68, -38), -38);
        const by = this.terrain.getGroundHeight(38, -32);
        this.addBox(38, by + 2.8, -38, 14, 5.6, 0.8, 'rust', 'terrain_rust.png', false, '#8d5b44');
        this.addBox(31.4, by + 2.8, -32, 0.8, 5.6, 12, 'rust', 'terrain_rust.png', false, '#8d5b44');
        this.addBox(44.6, by + 2.8, -32, 0.8, 5.6, 12, 'rust', 'terrain_rust.png', false, '#8d5b44');
        this.addBox(38, by + 5.8, -32, 15, 0.5, 13, 'rust', 'terrain_rust.png', true, '#69544a');
        this.addLadder(38, -25.5, by, by + 6.0, 0, 1);

        for (const [wx, wz, ww, wd] of [
          [-76, 48, 22, 1.0], [-32, 14, 18, 1.0], [16, 42, 1.0, 20], [-52, -46, 22, 1.0]
        ]) {
          const wy = this.terrain.getGroundHeight(wx, wz);
          this.addBox(wx, wy + 0.75, wz, ww, 1.5, wd, 'stone', 'terrain_rock.png', true);
        }
        break;
      }
      case 'snow_mountains': {
        this.flagBases[1].set(-64, this.terrain.getGroundHeight(-64, 42), 42);
        this.flagBases[2].set(64, this.terrain.getGroundHeight(64, -42), -42);
        for (const [wx, wz] of [[-38, 54], [-10, 40]]) {
          const wy = this.terrain.getGroundHeight(wx, wz);
          this.addBox(wx, wy + 2.4, wz - 6, 13, 4.8, 0.6, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx - 6.2, wy + 2.4, wz, 0.6, 4.8, 12, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx + 6.2, wy + 2.4, wz, 0.6, 4.8, 12, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx, wy + 4.9, wz, 13.4, 0.45, 12.6, 'snow', 'terrain_snow.png', true);
          this.addLadder(wx + 6.7, wz, wy, wy + 5.1, 1, 0);
        }
        for (const [bx, bz, br] of [
          [72, -68, 5.4], [58, -50, 4.2], [-64, -42, 4.6], [34, 14, 3.8], [-12, -28, 4.4], [86, 38, 5.0]
        ]) {
          this.addBoulder(bx, bz, br, 0.82);
        }
        break;
      }
      case 'factory_desert': {
        this.flagBases[1].set(-54, this.terrain.getGroundHeight(-54, 0), 0);
        this.flagBases[2].set(54, this.terrain.getGroundHeight(54, 0), 0);
        const fy = this.terrain.getGroundHeight(12, -16);
        this.addBox(12, fy + 4.5, -16, 30, 9.0, 24, 'concrete', 'terrain_concrete.png', true);
        this.addBox(12, fy + 9.45, -27.6, 30, 0.9, 0.8, 'concrete', 'terrain_concrete.png', false);
        this.addBox(12, fy + 9.45, -4.4, 30, 0.9, 0.8, 'concrete', 'terrain_concrete.png', false);
        this.addBox(-2.6, fy + 9.45, -16, 0.8, 0.9, 22.4, 'concrete', 'terrain_concrete.png', false);
        this.addBox(26.6, fy + 9.45, -16, 0.8, 0.9, 22.4, 'concrete', 'terrain_concrete.png', false);
        this.addBox(-2.0, fy + 10.1, -16, 1.4, 0.65, 5.2, 'dry_grass', 'terrain_sand.png', false, '#9c956d');
        this.addBox(20, fy + 9.6, -20, 3.2, 1.2, 2.2, 'rust', 'terrain_rust.png', false);
        this.foliage.addRooftopWeedPatch(20, fy + 9.0, -20, 5.2, 48, this.assetLoader);
        this.foliage.addRooftopWeedPatch(3, fy + 9.0, -11, 4.5, 42, this.assetLoader);
        this.addLadder(12, -3.6, fy, fy + 9.1, 0, 1);
        this.addLadder(-3.4, -16, fy, fy + 9.1, -1, 0);

        const w2y = this.terrain.getGroundHeight(-38, 24);
        this.addBox(-38, w2y + 3.4, 24, 22, 6.8, 16, 'concrete', 'terrain_concrete.png', true);
        this.addLadder(-27, 24, w2y, w2y + 6.9, 1, 0);
        this.foliage.addRooftopWeedPatch(-42, w2y + 6.8, 22, 4.0, 34, this.assetLoader);

        for (const [tx, tz] of [[-58, 40], [-58, 26], [42, 34]]) {
          const ty = this.terrain.getGroundHeight(tx, tz);
          const geo = new THREE.CylinderGeometry(4.0, 4.0, 9.2, 18);
          const mat = new THREE.MeshStandardMaterial({
            map: this.assetLoader.cloneRepeated('terrain_rust.png', 3, 2),
            normalMap: this.assetLoader.cloneRepeated('terrain_rust_n.png', 3, 2),
            normalScale: new THREE.Vector2(1.4, 1.4),
            roughness: 0.84,
            metalness: 0.28
          });
          const silo = new THREE.Mesh(geo, mat);
          silo.position.set(tx, ty + 4.6, tz);
          silo.castShadow = true;
          silo.receiveShadow = true;
          this.group.add(silo);
          this.terrain.cylinderColliders.push({ x: tx, z: tz, radius: 4.1, minY: ty, maxY: ty + 9.4, surface: 'rust' });
        }

        for (const [vx, vz] of [[-12, 32], [36, 22], [74, 46], [-18, -38], [48, -48]]) {
          const vy = this.terrain.getGroundHeight(vx, vz);
          this.addBox(vx, vy + 0.9, vz, 4.4, 1.8, 2.1, 'rust', 'terrain_rust.png', true);
        }

        const stackMat = new THREE.MeshStandardMaterial({
          map: this.assetLoader.cloneRepeated('terrain_concrete.png', 2, 6),
          normalMap: this.assetLoader.cloneRepeated('terrain_concrete_n.png', 2, 6),
          roughness: 0.9
        });
        for (const [sx, sz, sh] of [[-86, -86, 44], [-74, -96, 36], [88, -82, 40]]) {
          const sy = this.terrain.getGroundHeight(sx, sz);
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, sh, 12), stackMat);
          stack.position.set(sx, sy + sh / 2, sz);
          this.group.add(stack);
        }
        break;
      }
      case 'coast_dunes': {
        this.flagBases[1].set(-28, this.terrain.getGroundHeight(-28, 62), 62);
        this.flagBases[2].set(44, this.terrain.getGroundHeight(44, -62), -62);
        for (const [bx, bz] of [[-46, 22], [-30, -38], [28, 34]]) {
          const by = this.terrain.getGroundHeight(bx, bz);
          this.addBox(bx, by + 1.5, bz, 8, 3.0, 6, 'concrete', 'terrain_concrete.png', true);
        }
        for (const [bx, bz, br] of [[-52, 50, 3.2], [38, -18, 3.8], [72, 42, 4.2]]) {
          this.addBoulder(bx, bz, br, 0.65);
        }
        break;
      }
      case 'destroyed_city': {
        this.flagBases[1].set(-54, this.terrain.getGroundHeight(-54, 40), 40);
        this.flagBases[2].set(54, this.terrain.getGroundHeight(54, -40), -40);

        // 1. Central Ruined Hotel / Clocktower (2-story enterable shell, sniper windows & roof perch!)
        const hy = this.terrain.getGroundHeight(0, -24);
        this.addBox(0, hy + 0.16, -24, 18, 0.32, 14, 'rubble', 'terrain_rubble.png', true, '#bab4a8');
        this.addDoorWallX(0, hy + 0.32, -17.2, 18, 4.0, 0.55, 'concrete', 'terrain_concrete.png', '#a8a399');
        this.addWindowWallX(0, hy + 0.32, -30.8, 18, 4.0, 0.55, 'concrete', 'terrain_concrete.png', '#a8a399');
        this.addBox(-8.7, hy + 2.32, -24, 0.55, 4.0, 13.6, 'concrete', 'terrain_concrete.png', false, '#9c968c');
        this.addBox(8.7, hy + 2.32, -24, 0.55, 4.0, 13.6, 'concrete', 'terrain_concrete.png', false, '#9c968c');
        // 2nd floor / rooftop slab + broken corner parapet sniper perches
        this.addBox(0, hy + 4.42, -24, 18.6, 0.42, 14.6, 'concrete', 'terrain_concrete.png', true, '#8c877d');
        this.addWindowWallX(-4.2, hy + 4.62, -17.0, 9.6, 2.2, 0.48, 'rubble', 'terrain_rubble.png', '#9f988c');
        this.addBox(5.2, hy + 5.15, -17.0, 8.2, 1.05, 0.48, 'rubble', 'terrain_rubble.png', true, '#948d82');
        this.addBox(-8.8, hy + 5.2, -24, 0.5, 1.15, 14, 'rubble', 'terrain_rubble.png', true, '#948d82');
        this.addLadder(9.4, -24, hy, hy + 4.6, 1, 0);
        this.foliage.addRooftopWeedPatch(-4, hy + 4.62, -26, 3.8, 28, this.assetLoader);

        // 2. East Apartment Block (enterable ground floor + sniper window sightlines overlooking avenue)
        const ey = this.terrain.getGroundHeight(42, 20);
        this.addBox(42, ey + 0.16, 20, 16, 0.32, 12, 'concrete', 'terrain_concrete.png', true, '#aba69a');
        this.addWindowWallX(42, ey + 0.32, 14.2, 16, 3.8, 0.52, 'concrete', 'terrain_concrete.png', '#a0998d');
        this.addDoorWallX(42, ey + 0.32, 25.8, 16, 3.8, 0.52, 'concrete', 'terrain_concrete.png', '#a0998d');
        this.addBox(34.3, ey + 2.22, 20, 0.52, 3.8, 11.4, 'concrete', 'terrain_concrete.png', false, '#968f84');
        this.addBox(49.7, ey + 2.22, 20, 0.52, 3.8, 11.4, 'concrete', 'terrain_concrete.png', false, '#968f84');
        this.addBox(42, ey + 4.28, 20, 16.6, 0.4, 12.6, 'rubble', 'terrain_rubble.png', true, '#878177');
        this.addBox(34.3, ey + 4.98, 20, 0.5, 1.0, 12, 'rubble', 'terrain_rubble.png', true, '#948e84');
        this.addLadder(50.4, 20, ey, ey + 4.48, 1, 0);

        // 3. West Ruined Corner Store (enterable shell + broken interior partition)
        const wy = this.terrain.getGroundHeight(-42, 22);
        this.addBox(-42, wy + 0.16, 22, 14, 0.32, 12, 'concrete', 'terrain_concrete.png', true, '#a49f94');
        this.addDoorWallX(-42, wy + 0.32, 16.2, 14, 3.6, 0.5, 'concrete', 'terrain_concrete.png', '#9a9388');
        this.addWindowWallX(-42, wy + 0.32, 27.8, 14, 3.6, 0.5, 'concrete', 'terrain_concrete.png', '#9a9388');
        this.addBox(-48.7, wy + 2.12, 22, 0.5, 3.6, 11.4, 'concrete', 'terrain_concrete.png', false, '#8d877d');
        this.addBox(-35.3, wy + 2.12, 22, 0.5, 3.6, 11.4, 'concrete', 'terrain_concrete.png', false, '#8d877d');
        this.addBox(-42, wy + 4.08, 22, 14.4, 0.38, 12.4, 'rubble', 'terrain_rubble.png', true, '#7e786f');
        this.addLadder(-49.3, 22, wy, wy + 4.28, -1, 0);
        this.foliage.addRooftopWeedPatch(-42, wy + 4.28, 22, 3.2, 24, this.assetLoader);

        // 4. Low vaultable rubble barricades & burned vehicles breaking central avenue sightlines!
        for (const [rx, rz, rw, rh, rd, surf, tex] of [
          [0, 6, 6.2, 1.05, 1.2, 'rubble', 'terrain_rubble.png'],
          [-18, -4, 1.2, 1.0, 5.8, 'rubble', 'terrain_rubble.png'],
          [20, -2, 5.4, 1.08, 1.2, 'rubble', 'terrain_rubble.png'],
          [12, 34, 4.6, 1.22, 2.1, 'rust', 'terrain_rust.png'],
          [-24, 44, 4.5, 1.22, 2.1, 'rust', 'terrain_rust.png'],
          [-64, -18, 6.0, 1.12, 1.2, 'concrete', 'terrain_concrete.png'],
          [68, -22, 5.8, 1.08, 1.2, 'rubble', 'terrain_rubble.png']
        ] as [number, number, number, number, number, SurfaceType, string][]) {
          const py = this.terrain.getGroundHeight(rx, rz);
          this.addBox(rx, py + rh * 0.5, rz, rw, rh, rd, surf, tex, true);
        }

        // Broken concrete plaza pillars & overgrown rubble mounds
        for (const [bx, bz, br] of [
          [-28, -56, 3.4], [32, -62, 3.8], [-74, 48, 3.5], [76, 52, 3.9], [14, 62, 3.0]
        ]) {
          this.addBoulder(bx, bz, br, 0.68);
        }
        break;
      }
      case 'tutorial': {
        // Wooden marker posts and boulders defining tutorial clearing
        const b1 = [-18, -32, 2.8] as const;
        this.addBoulder(b1[0], b1[1], b1[2]);
        this.addBoulder(22, -45, 3.4);
        // Target stand at 220m (placed dynamically by MatchManager or here)
        const ty = this.terrain.getGroundHeight(0, -125);
        this.addBox(0, ty + 1.1, -125, 1.4, 2.2, 0.3, 'rust', 'terrain_rust.png', false, '#d9534f');
        break;
      }
      case 'shooting_range': {
        // Firing bench at z = 0
        const fy = this.terrain.getGroundHeight(0, 0);
        this.addBox(0, fy + 0.45, -1.6, 5.5, 0.9, 1.1, 'concrete', 'terrain_concrete.png', true);
        // 11 authentic Ghillie Wars Clean Sweep targets: 100m..1000m + 1 Mile (1609m)!
        const distances = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1609];
        distances.forEach((dist, idx) => {
          const tx = ((idx % 3) - 1) * 14;
          const tz = -dist;
          const ty = this.terrain.getGroundHeight(tx, tz);
          const group = new THREE.Group();
          const pole = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 2.6, 0.18),
            new THREE.MeshStandardMaterial({ color: '#3b3733' })
          );
          pole.position.y = 1.3;
          group.add(pole);

          const scale = dist >= 1000 ? 1.55 : dist >= 600 ? 1.25 : 1.0;
          const plateMat = new THREE.MeshStandardMaterial({
            color: dist === 1609 ? '#d9a441' : '#e0e0dc',
            roughness: 0.45,
            metalness: 0.35
          });
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.9 * scale, 1.35 * scale, 0.14), plateMat);
          plate.position.y = 1.75;
          group.add(plate);

          const bullseye = new THREE.Mesh(
            new THREE.CircleGeometry(0.28 * scale, 16),
            new THREE.MeshBasicMaterial({ color: '#cf3829' })
          );
          bullseye.position.set(0, 1.85, 0.08);
          group.add(bullseye);

          // Range distance sign banner
          const signTex = makeLabelTexture(dist === 1609 ? '1 MILE' : `${dist}m`);
          const sign = new THREE.Mesh(
            new THREE.PlaneGeometry(3.2 * scale, 1.0 * scale),
            new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
          );
          sign.position.set(0, 3.25 + scale * 0.4, 0.05);
          group.add(sign);

          group.position.set(tx, ty, tz);
          this.group.add(group);

          this.rangeTargets.push({
            distanceMeters: dist,
            isMoving: dist === 100 || dist === 300 || dist === 500,
            baseX: tx,
            baseY: ty + 1.75,
            baseZ: tz,
            hitCount: 0,
            mesh: group,
            hitCenter: new THREE.Vector3(tx, ty + 1.75, tz),
            hitRadius: 0.78 * scale,
            phase: idx * 0.9
          });
        });
        break;
      }
    }
  }

  private buildTrinkets(discoveredIds: string[]): void {
    const geo = new THREE.OctahedronGeometry(0.32, 0);
    for (const def of this.map.trinkets) {
      const y = this.terrain.getHeight(def.x, def.z, 50) + 0.55;
      const collected = discoveredIds.includes(def.id);
      const mat = new THREE.MeshStandardMaterial({
        color: '#e5b84c',
        emissive: '#8f6916',
        emissiveIntensity: 0.45,
        metalness: 0.75,
        roughness: 0.25
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(def.x, y, def.z);
      mesh.visible = !collected;
      this.group.add(mesh);
      this.trinkets.push({
        id: def.id,
        name: def.name,
        hint: def.hint,
        position: new THREE.Vector3(def.x, y, def.z),
        mesh,
        collected
      });
    }
  }

  private buildSunlitMotes(): void {
    const count = 280;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = 0.6 + Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: this.map.id === 'factory_desert' ? '#e6d8b5' : '#fff6cf',
      size: this.map.id === 'factory_desert' ? 0.22 : 0.16,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.dustMotes = new THREE.Points(geo, mat);
    this.group.add(this.dustMotes);
  }

  private buildRainStreaks(heavy: boolean): void {
    const count = heavy ? 1150 : 620;
    const verts = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 90;
      const y = Math.random() * 44;
      const z = (Math.random() - 0.5) * 90;
      const len = heavy ? 2.15 : 1.55;
      verts[i * 6] = x;
      verts[i * 6 + 1] = y;
      verts[i * 6 + 2] = z;
      verts[i * 6 + 3] = x + 0.16;
      verts[i * 6 + 4] = y - len;
      verts[i * 6 + 5] = z + 0.08;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: heavy ? '#b8ccd8' : '#cfe0ea',
      transparent: true,
      opacity: heavy ? 0.52 : 0.36
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.group.add(this.rainLines);
  }

  private buildSnowfall(): void {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 140;
      positions[i * 3 + 1] = Math.random() * 55;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#f2f6fa',
      size: 0.26,
      transparent: true,
      opacity: 0.78
    });
    this.snowParticles = new THREE.Points(geo, mat);
    this.group.add(this.snowParticles);
  }

  private buildWaterfallMist(x: number, y: number, z: number): void {
    const count = 120;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = x + (Math.random() - 0.5) * 9;
      positions[i * 3 + 1] = y + Math.random() * 6;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#d9ecef',
      size: 1.6,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    });
    this.waterfallMist = new THREE.Points(geo, mat);
    this.group.add(this.waterfallMist);
  }

  private buildAmbientBirds(): void {
    const birdGeo = new THREE.ConeGeometry(0.18, 0.8, 3);
    birdGeo.rotateZ(Math.PI / 2);
    const birdMat = new THREE.MeshBasicMaterial({ color: '#2b2d2a' });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(birdGeo, birdMat);
      m.position.set((Math.random() - 0.5) * 180, 32 + Math.random() * 24, (Math.random() - 0.5) * 180);
      this.group.add(m);
      this.birds.push(m);
    }
  }

  update(dt: number, elapsedSec: number, playerPos: THREE.Vector3): void {
    // Animate trinkets
    for (const t of this.trinkets) {
      if (t.collected) continue;
      t.mesh.rotation.y += dt * 1.8;
      t.mesh.position.y = t.position.y + Math.sin(elapsedSec * 2.5) * 0.12;
    }

    // Animate moving shooting range targets
    for (const tgt of this.rangeTargets) {
      if (!tgt.isMoving) continue;
      const offsetX = Math.sin(elapsedSec * 0.85 + tgt.phase) * 6.5;
      tgt.mesh.position.x = tgt.baseX + offsetX;
      tgt.hitCenter.set(tgt.baseX + offsetX, tgt.baseY, tgt.baseZ);
    }

    // Snowfall follows player smoothly
    if (this.snowParticles) {
      this.snowParticles.position.set(playerPos.x, Math.max(0, playerPos.y - 10), playerPos.z);
      const pos = this.snowParticles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * 3.8;
        let x = pos.getX(i) + dt * 1.6;
        if (y < 0) y += 55;
        if (x > 70) x -= 140;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    if (this.rainLines) {
      this.rainLines.position.set(playerPos.x, Math.max(0, playerPos.y - 6), playerPos.z);
      const pos = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const fallSpeed = this.weather === 'heavy_rain' ? 32 : 24;
      const len = this.weather === 'heavy_rain' ? 2.15 : 1.55;
      for (let i = 0; i < pos.count; i += 2) {
        let y = pos.getY(i) - dt * fallSpeed;
        let x = pos.getX(i) + dt * 2.8;
        const z = pos.getZ(i);
        if (y < 0) y += 44;
        if (x > 45) x -= 90;
        pos.setXYZ(i, x, y, z);
        pos.setXYZ(i + 1, x + 0.16, y - len, z + 0.08);
      }
      pos.needsUpdate = true;
    }

    if (this.dustMotes) {
      this.dustMotes.position.set(playerPos.x, Math.max(0, playerPos.y - 2), playerPos.z);
      this.dustMotes.rotation.y += dt * 0.03;
    }

    if (this.waterfallMist) {
      this.waterfallMist.rotation.y += dt * 0.08;
    }

    // Ambient soaring birds
    this.birds.forEach((b, i) => {
      const a = elapsedSec * (0.09 + (i % 3) * 0.025) + i * 0.7;
      const r = 65 + (i % 4) * 28;
      b.position.x = Math.cos(a) * r;
      b.position.z = Math.sin(a) * r;
      b.rotation.y = -a;
    });

    if (this.water) {
      this.water.material.uniforms['time'].value += dt * 0.55;
    }
  }
}

function makeLabelTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(22, 26, 20, 0.88)';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#c3b27e';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 72);
  ctx.fillStyle = '#eae7dc';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
