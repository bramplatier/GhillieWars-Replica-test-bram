import * as THREE from 'three';
import { GAME_CONFIG } from '../core/ConfigData';
import type { ZoneStageConfig } from '../types/game';

export class ZoneSystem {
  readonly stages: ZoneStageConfig[];
  centerX = 0;
  centerZ = 0;
  nextCenterX = 0;
  nextCenterZ = 0;
  currentRadius: number;
  startRadius: number;
  targetRadius: number;
  stageIndex = 0;
  shrinking = false;
  timer = 0;
  active = false;
  readonly wallMesh: THREE.Mesh;

  private readonly initialRadius: number;

  constructor(playableRadius: number) {
    this.initialRadius = playableRadius;
    this.currentRadius = playableRadius;
    this.startRadius = playableRadius;
    this.targetRadius = playableRadius;
    this.stages = GAME_CONFIG.matchDefaults.battleRoyale.zoneStages;

    const geo = new THREE.CylinderGeometry(1, 1, 160, 64, 1, true);
    geo.translate(0, 60, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: '#cf4c2d',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.wallMesh = new THREE.Mesh(geo, mat);
    this.wallMesh.visible = false;
  }

  reset(active: boolean, durationScale = 1): void {
    this.active = active;
    this.stageIndex = 0;
    this.shrinking = false;
    this.currentRadius = this.initialRadius;
    this.startRadius = this.initialRadius;
    this.centerX = 0;
    this.centerZ = 0;

    // Pick a varied final-circle anchor inside the map (like patch 4.3.13!)
    const angle = Math.random() * Math.PI * 2;
    const offset = this.initialRadius * 0.22;
    this.nextCenterX = Math.cos(angle) * offset;
    this.nextCenterZ = Math.sin(angle) * offset;
    this.targetRadius = this.initialRadius * this.stages[0].radiusFraction;
    this.timer = this.stages[0].holdSeconds * durationScale;
    this.wallMesh.visible = active;
    this.syncMesh();
  }

  update(dt: number, elapsedSec: number, durationScale = 1): void {
    if (!this.active) return;
    this.timer -= dt;

    if (!this.shrinking) {
      if (this.timer <= 0) {
        const st = this.stages[this.stageIndex];
        this.shrinking = true;
        this.startRadius = this.currentRadius;
        this.timer = st.shrinkSeconds * durationScale;
      }
    } else {
      const st = this.stages[this.stageIndex];
      const dur = Math.max(1, st.shrinkSeconds * durationScale);
      const frac = 1 - Math.max(0, this.timer) / dur;
      this.currentRadius = this.startRadius + (this.targetRadius - this.startRadius) * frac;
      this.centerX += (this.nextCenterX - this.centerX) * Math.min(1, dt * 0.14);
      this.centerZ += (this.nextCenterZ - this.centerZ) * Math.min(1, dt * 0.14);

      if (this.timer <= 0) {
        this.currentRadius = this.targetRadius;
        this.shrinking = false;
        if (this.stageIndex < this.stages.length - 1) {
          this.stageIndex++;
          const next = this.stages[this.stageIndex];
          this.targetRadius = this.initialRadius * next.radiusFraction;
          this.timer = next.holdSeconds * durationScale;
        } else {
          this.timer = 999;
        }
      }
    }

    this.syncMesh();
    const mat = this.wallMesh.material as THREE.MeshBasicMaterial;
    mat.opacity = this.shrinking ? 0.24 + Math.sin(elapsedSec * 4) * 0.05 : 0.14;
  }

  private syncMesh(): void {
    this.wallMesh.position.set(this.centerX, 0, this.centerZ);
    this.wallMesh.scale.set(this.currentRadius, 1, this.currentRadius);
  }

  isInside(x: number, z: number): boolean {
    if (!this.active) return true;
    return Math.hypot(x - this.centerX, z - this.centerZ) <= this.currentRadius;
  }

  distanceToEdge(x: number, z: number): number {
    if (!this.active) return 0;
    return Math.hypot(x - this.centerX, z - this.centerZ) - this.currentRadius;
  }

  getDamagePerSecond(): number {
    if (!this.active) return 0;
    return this.stages[this.stageIndex]?.damagePerSecond ?? 6;
  }
}
