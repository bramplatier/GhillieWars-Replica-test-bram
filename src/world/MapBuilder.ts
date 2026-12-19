import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { MapConfig, SurfaceType } from '../types/game';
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
  private waterMesh: THREE.Mesh | null = null;
  private snowParticles: THREE.Points | null = null;
  private waterfallMist: THREE.Points | null = null;
  private birds: THREE.Mesh[] = [];

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly foliage: FoliageSystem,
    private readonly map: MapConfig,
    private readonly assetLoader: AssetLoader,
    discoveredTrinkets: string[]
  ) {
    this.buildWaterPlane();
    this.buildMapLandmarks();
    this.buildTrinkets(discoveredTrinkets);
    if (map.hasSnowfall) this.buildSnowfall();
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
    const tex = this.assetLoader.cloneRepeated(texFile, Math.max(1, w / 4), Math.max(1, h / 4));
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: new THREE.Color(tint),
      roughness: surface === 'rust' ? 0.85 : 0.92,
      metalness: surface === 'rust' ? 0.25 : 0.04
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
      walkableTop
    });
    return mesh;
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
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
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
    const size = this.map.size * 1.4;
    const geo = new THREE.PlaneGeometry(size, size, 32, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: this.map.id === 'coast_dunes' ? '#2c6887' : '#2a4d54',
      roughness: 0.16,
      metalness: 0.45,
      transparent: true,
      opacity: 0.82
    });
    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.position.y = this.map.waterLevel;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  private buildMapLandmarks(): void {
    switch (this.map.id) {
      case 'forest_ravine': {
        this.flagBases[1].set(-110, this.terrain.getGroundHeight(-110, 60), 60);
        this.flagBases[2].set(110, this.terrain.getGroundHeight(110, -60), -60);
        // Jagged slate boulder outcrops (matching Steam Header & Screenshots 0, 3, 5)
        const boulders: [number, number, number][] = [
          [14, -8, 4.2], [19, -11, 2.8], [9, -13, 2.2],
          [-24, 24, 3.6], [-40, 12, 3.1], [-72, 22, 5.5], [-74, 12, 4.8],
          [55, 42, 4.5], [-98, -90, 6.2], [-108, -100, 4.8],
          [88, 96, 5.0], [-130, 82, 4.4], [140, -110, 5.8], [32, -88, 3.8]
        ];
        for (const [bx, bz, br] of boulders) this.addBoulder(bx, bz, br);

        // Wooden watchtower overlooking clearing
        const wy = this.terrain.getGroundHeight(118, -74);
        this.addBox(118, wy + 5.5, -74, 6.5, 0.4, 6.5, 'forest_dirt', 'terrain_rust.png', true, '#856b4d');
        for (const [ox, oz] of [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]]) {
          this.addBox(118 + ox, wy + 2.75, -74 + oz, 0.45, 5.5, 0.45, 'forest_dirt', 'terrain_forest.png', false, '#5e4934');
        }
        this.addLadder(118, -70.4, wy, wy + 5.7, 0, 1);

        // Animated Waterfall sheet + mist (matching Screenshot 1)
        const wfMat = new THREE.MeshBasicMaterial({
          color: '#d4e8f0',
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide
        });
        const wf = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 16), wfMat);
        wf.position.set(-64, 5.4, 18);
        wf.rotation.y = Math.PI / 2;
        this.group.add(wf);
        this.buildWaterfallMist(-62, -1.5, 18);
        break;
      }
      case 'meadows': {
        this.flagBases[1].set(-95, this.terrain.getGroundHeight(-95, 50), 50);
        this.flagBases[2].set(95, this.terrain.getGroundHeight(95, -50), -50);
        // Abandoned barn & stone walls
        const by = this.terrain.getGroundHeight(46, -38);
        this.addBox(46, by + 2.8, -44, 14, 5.6, 0.8, 'rust', 'terrain_rust.png', false, '#7d4d3a');
        this.addBox(39.4, by + 2.8, -38, 0.8, 5.6, 12, 'rust', 'terrain_rust.png', false, '#7d4d3a');
        this.addBox(52.6, by + 2.8, -38, 0.8, 5.6, 12, 'rust', 'terrain_rust.png', false, '#7d4d3a');
        this.addBox(46, by + 5.8, -38, 15, 0.5, 13, 'rust', 'terrain_rust.png', true, '#57463e');
        this.addLadder(46, -31.5, by, by + 6.0, 0, 1);

        // Weathered stone pasture walls across hills
        for (const [wx, wz, ww, wd] of [
          [-125, 66, 26, 1.0], [-42, 18, 22, 1.0], [18, 56, 1.0, 24], [-72, -62, 28, 1.0]
        ]) {
          const wy = this.terrain.getGroundHeight(wx, wz);
          this.addBox(wx, wy + 0.75, wz, ww, 1.5, wd, 'stone', 'terrain_rock.png', true);
        }
        break;
      }
      case 'snow_mountains': {
        this.flagBases[1].set(-85, this.terrain.getGroundHeight(-85, 60), 60);
        this.flagBases[2].set(85, this.terrain.getGroundHeight(85, -60), -60);
        // Two low industrial foothills warehouses (faithful to patch 5.0.4!)
        for (const [wx, wz] of [[-48, 78], [-16, 62]]) {
          const wy = this.terrain.getGroundHeight(wx, wz);
          this.addBox(wx, wy + 2.4, wz - 6, 14, 4.8, 0.6, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx - 6.7, wy + 2.4, wz, 0.6, 4.8, 12, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx + 6.7, wy + 2.4, wz, 0.6, 4.8, 12, 'concrete', 'terrain_concrete.png', false);
          this.addBox(wx, wy + 4.9, wz, 14.4, 0.45, 12.6, 'snow', 'terrain_snow.png', true);
          this.addLadder(wx + 7.2, wz, wy, wy + 5.1, 1, 0);
        }
        // Alpine ridge boulders
        for (const [bx, bz, br] of [
          [112, -108, 6.5], [88, -82, 4.8], [-92, -60, 5.2], [44, 18, 4.0], [-14, -40, 5.0], [140, 55, 6.0]
        ]) {
          this.addBoulder(bx, bz, br, 0.85);
        }
        break;
      }
      case 'factory_desert': {
        this.flagBases[1].set(-68, this.terrain.getGroundHeight(-68, 0), 0);
        this.flagBases[2].set(68, this.terrain.getGroundHeight(68, 0), 0);
        // Central concrete factory complex with rooftop parapets, sandbags, weeds & ladders (matching Screenshot 2!)
        const fy = this.terrain.getGroundHeight(14, -18);
        this.addBox(14, fy + 4.5, -18, 34, 9.0, 26, 'concrete', 'terrain_concrete.png', true);
        // Rooftop parapet rim
        this.addBox(14, fy + 9.45, -30.5, 34, 0.9, 0.8, 'concrete', 'terrain_concrete.png', false);
        this.addBox(14, fy + 9.45, -5.5, 34, 0.9, 0.8, 'concrete', 'terrain_concrete.png', false);
        this.addBox(-2.6, fy + 9.45, -18, 0.8, 0.9, 24.4, 'concrete', 'terrain_concrete.png', false);
        this.addBox(30.6, fy + 9.45, -18, 0.8, 0.9, 24.4, 'concrete', 'terrain_concrete.png', false);
        // Sandbag cover & rooftop overgrown weed patches
        this.addBox(-2.0, fy + 10.1, -18, 1.4, 0.65, 5.2, 'dry_grass', 'terrain_sand.png', false, '#8d8864');
        this.addBox(22, fy + 9.6, -24, 3.2, 1.2, 2.2, 'rust', 'terrain_rust.png', false);
        this.foliage.addRooftopWeedPatch(22, fy + 9.0, -24, 5.2, 42, this.assetLoader);
        this.foliage.addRooftopWeedPatch(4, fy + 9.0, -12, 4.5, 36, this.assetLoader);
        this.addLadder(14, -4.6, fy, fy + 9.1, 0, 1);
        this.addLadder(-3.4, -18, fy, fy + 9.1, -1, 0);

        // Secondary warehouse building
        const w2y = this.terrain.getGroundHeight(-42, 32);
        this.addBox(-42, w2y + 3.4, 32, 24, 6.8, 18, 'concrete', 'terrain_concrete.png', true);
        this.addLadder(-30, 32, w2y, w2y + 6.9, 1, 0);
        this.foliage.addRooftopWeedPatch(-46, w2y + 6.8, 30, 4.0, 28, this.assetLoader);

        // Rusted fuel silos / tanks
        for (const [tx, tz] of [[-78, 48], [-78, 34], [52, 42]]) {
          const ty = this.terrain.getGroundHeight(tx, tz);
          const geo = new THREE.CylinderGeometry(4.2, 4.2, 9.5, 16);
          const mat = new THREE.MeshStandardMaterial({
            map: this.assetLoader.cloneRepeated('terrain_rust.png', 3, 2),
            roughness: 0.85,
            metalness: 0.25
          });
          const silo = new THREE.Mesh(geo, mat);
          silo.position.set(tx, ty + 4.75, tz);
          silo.castShadow = true;
          silo.receiveShadow = true;
          this.group.add(silo);
          this.terrain.cylinderColliders.push({ x: tx, z: tz, radius: 4.3, minY: ty, maxY: ty + 9.6, surface: 'rust' });
        }

        // Rusted vehicle husks for ground cover
        for (const [vx, vz] of [[-12, 42], [42, 28], [96, 62], [-22, -48], [62, -62]]) {
          const vy = this.terrain.getGroundHeight(vx, vz);
          this.addBox(vx, vy + 0.9, vz, 4.4, 1.8, 2.1, 'rust', 'terrain_rust.png', true);
        }

        // Distant industrial smokestacks & pylons (matching Screenshot 2 skyline!)
        const stackMat = new THREE.MeshStandardMaterial({ color: '#5c5854', roughness: 0.9 });
        for (const [sx, sz, sh] of [[-130, -140, 48], [-115, -155, 38], [135, -125, 42]]) {
          const sy = this.terrain.getGroundHeight(sx, sz);
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.5, sh, 10), stackMat);
          stack.position.set(sx, sy + sh / 2, sz);
          this.group.add(stack);
        }
        break;
      }
      case 'coast_dunes': {
        this.flagBases[1].set(-35, this.terrain.getGroundHeight(-35, 85), 85);
        this.flagBases[2].set(55, this.terrain.getGroundHeight(55, -85), -85);
        // Coastal concrete bunkers
        for (const [bx, bz] of [[-62, 24], [-40, -52], [35, 44]]) {
          const by = this.terrain.getGroundHeight(bx, bz);
          this.addBox(bx, by + 1.5, bz, 8, 3.0, 6, 'concrete', 'terrain_concrete.png', true);
        }
        for (const [bx, bz, br] of [[-80, 65, 3.2], [48, -22, 3.8], [95, 58, 4.2]]) {
          this.addBoulder(bx, bz, br, 0.65);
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

    if (this.waterMesh) {
      this.waterMesh.position.y = this.map.waterLevel + Math.sin(elapsedSec * 1.1) * 0.04;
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
