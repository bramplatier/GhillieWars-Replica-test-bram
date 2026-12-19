import * as THREE from 'three';
import { GAME_CONFIG, getRifleConfig } from '../core/ConfigData';
import type { AudioManager } from '../core/AudioManager';
import type { InputManager } from '../core/InputManager';
import { computeZeroingPitch } from '../physics/Ballistics';
import { computeConcealment } from '../physics/Concealment';
import type {
  AttachmentId,
  CamoLoadout,
  ConcealmentBreakdown,
  FieldGearId,
  FinishId,
  OpticMode,
  RifleId,
  Stance,
  SurfaceType,
  TeamId,
  Vec3
} from '../types/game';
import type { FoliageSystem } from '../world/FoliageSystem';
import type { TerrainSystem } from '../world/TerrainSystem';
import { GhillieCharacter } from './GhillieCharacter';

const ZOOM_LEVELS = [4, 8, 12];
const ZERO_STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 1000, 1609];

export interface FireEvent {
  origin: Vec3;
  velocity: Vec3;
  headDamage: number;
  torsoDamage: number;
  limbDamage: number;
  suppressed: boolean;
  hearRadius: number;
}

export class PlayerController {
  readonly character: GhillieCharacter;
  position = new THREE.Vector3();
  yaw = 0; // radians, 0 = looking along -Z
  pitch = 0;
  freelookYawOffset = 0;
  freelookPitchOffset = 0;
  stance: Stance = 'stand';
  health = GAME_CONFIG.player.maxHealth;
  maxHealth = GAME_CONFIG.player.maxHealth;
  stamina = GAME_CONFIG.player.maxStamina;
  maxStamina = GAME_CONFIG.player.maxStamina;
  breath = GAME_CONFIG.player.maxBreath;
  maxBreath = GAME_CONFIG.player.maxBreath;
  holdingBreath = false;
  opticMode: OpticMode = 'none';
  zoomIndex = 0;
  zeroIndex = 0;
  nvgActive = false;
  alive = true;
  team: TeamId = 0;
  speed = 0;
  onLadder = false;
  submergedWarning = false;
  submergedTimer = 0;

  // Rifle state
  rifleId: RifleId = 'm24';
  attachments: AttachmentId[] = [];
  finishId: FinishId = 'standard';
  fieldGear: FieldGearId[] = [];
  camoLoadout: CamoLoadout;
  ammoInMag = 5;
  magSize = 5;
  reserveAmmo = 30;
  reloading = false;
  reloadTimer = 0;
  boltTimer = 0;
  boltDuration = 1.15;
  shotExposure = 0;
  recoilOffsetPitch = 0;
  swayOffsetX = 0;
  swayOffsetY = 0;
  footstepAccum = 0;

  // Rangefinder cache
  rangefinderDistance: number | null = null;
  rangefinderSurface: SurfaceType | null = null;
  rangefinderBearing = 0;
  rangefinderElevDeg = 0;

  concealment: ConcealmentBreakdown;

  private prevWeaponMode: OpticMode = 'none';
  private swayPhase = 0;
  private damageFlash = 0;

  constructor(
    character: GhillieCharacter,
    camoLoadout: CamoLoadout,
    rifleId: RifleId,
    attachments: AttachmentId[],
    finishId: FinishId,
    fieldGear: FieldGearId[]
  ) {
    this.character = character;
    this.camoLoadout = { ...camoLoadout };
    this.applyLoadout(rifleId, attachments, finishId, fieldGear);
    this.concealment = computeConcealment({
      loadout: this.camoLoadout,
      surface: 'dry_grass',
      stance: 'stand',
      speed: 0,
      foliageDensity: 0,
      shotExposure: 0,
      glareExposure: 0
    });
  }

  applyLoadout(
    rifleId: RifleId,
    attachments: AttachmentId[],
    finishId: FinishId,
    fieldGear: FieldGearId[]
  ): void {
    this.rifleId = rifleId;
    this.attachments = [...attachments];
    this.finishId = finishId;
    this.fieldGear = [...fieldGear];
    const r = getRifleConfig(rifleId);
    this.magSize = attachments.includes('ext_mag') ? Math.max(15, r.magSize) : r.magSize;
    this.ammoInMag = this.magSize;
    this.reserveAmmo = r.reserveAmmo;
    this.boltDuration = r.boltTime;
    this.maxStamina = fieldGear.includes('endurance_pants')
      ? Math.round(GAME_CONFIG.player.maxStamina * 1.1)
      : GAME_CONFIG.player.maxStamina;
    this.stamina = Math.min(this.stamina, this.maxStamina);
    this.character.configureRifle(
      rifleId,
      attachments,
      finishId,
      fieldGear.includes('honeycomb_cover')
    );
  }

  setCamo(loadout: CamoLoadout): void {
    this.camoLoadout = { ...loadout };
    this.character.applyCamoLoadout(this.camoLoadout);
  }

  spawnAt(x: number, y: number, z: number, yaw = 0): void {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.freelookYawOffset = 0;
    this.freelookPitchOffset = 0;
    this.stance = 'crouch';
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.breath = this.maxBreath;
    this.alive = true;
    this.opticMode = 'none';
    this.reloading = false;
    this.reloadTimer = 0;
    this.boltTimer = 0;
    this.shotExposure = 0;
    this.damageFlash = 0;
    this.submergedTimer = 0;
    this.onLadder = false;
    const r = getRifleConfig(this.rifleId);
    this.ammoInMag = this.magSize;
    this.reserveAmmo = r.reserveAmmo;
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;
    this.character.root.visible = true;
  }

  getDamageFlash(): number {
    return this.damageFlash;
  }

  takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.health = Math.max(0, this.health - amount);
    this.damageFlash = Math.min(1, this.damageFlash + 0.72);
    if (this.health <= 0) {
      this.alive = false;
      this.opticMode = 'none';
      return true;
    }
    return false;
  }

  getZeroingMeters(): number {
    return ZERO_STEPS[this.zeroIndex] ?? 100;
  }

  getZoomLevel(): number {
    return ZOOM_LEVELS[this.zoomIndex] ?? 4;
  }

  update(
    dt: number,
    input: InputManager,
    terrain: TerrainSystem,
    foliage: FoliageSystem,
    audio: AudioManager,
    camera: THREE.PerspectiveCamera,
    sensitivity: number,
    scopedSensitivity: number,
    baseFov: number,
    canFire: boolean,
    controlsLocked: boolean
  ): FireEvent | null {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    this.shotExposure = Math.max(0, this.shotExposure - dt * 0.42);
    this.recoilOffsetPitch = THREE.MathUtils.lerp(this.recoilOffsetPitch, 0, Math.min(1, dt * 8));

    if (!this.alive) {
      this.character.updateAnimation(dt, this.stance, 0, 0, false, 0, false);
      return null;
    }

    const gp = input.pollGamepad(dt);
    let fireEvent: FireEvent | null = null;

    if (!controlsLocked) {
      // Look rotation (with Alt Freelook!)
      const freelook = input.isDown('AltLeft') || input.isDown('AltRight');
      const md = input.consumeMouseDelta();
      const sensScale = this.opticMode === 'none' ? 0.0024 * sensitivity : (0.0024 * scopedSensitivity) / (this.getZoomLevel() / 4);
      const dx = md.x * sensScale + gp.lookX * dt * 2.2 * (this.opticMode === 'none' ? sensitivity : scopedSensitivity);
      const dy = md.y * sensScale + gp.lookY * dt * 1.8 * (this.opticMode === 'none' ? sensitivity : scopedSensitivity);

      if (freelook) {
        this.freelookYawOffset = THREE.MathUtils.clamp(this.freelookYawOffset - dx, -1.75, 1.75);
        this.freelookPitchOffset = THREE.MathUtils.clamp(this.freelookPitchOffset - dy, -0.75, 0.75);
      } else {
        this.yaw -= dx;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.05, 1.05);
        this.freelookYawOffset = THREE.MathUtils.lerp(this.freelookYawOffset, 0, Math.min(1, dt * 12));
        this.freelookPitchOffset = THREE.MathUtils.lerp(this.freelookPitchOffset, 0, Math.min(1, dt * 12));
      }

      // Stance toggles
      if (input.wasPressed('KeyC') || gp.crouchTap) {
        this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
      }
      if (input.wasPressed('KeyZ') || input.wasPressed('ControlLeft') || gp.proneHold) {
        this.stance = this.stance === 'prone' ? 'stand' : 'prone';
      }

      // Optics toggles: B / 2 for Rangefinder Binoculars, 1 for Rifle, RMB for Scope
      if (input.wasPressed('KeyB') || input.wasPressed('Digit2')) {
        this.opticMode = this.opticMode === 'binoculars' ? 'none' : 'binoculars';
        audio.play('scope_click', 0.45);
      }
      if (input.wasPressed('Digit1')) {
        this.opticMode = 'none';
        audio.play('scope_click', 0.35);
      }
      if (input.wasMousePressed(2)) {
        if (this.opticMode === 'scope') {
          this.opticMode = 'none';
        } else {
          this.opticMode = 'scope';
        }
        audio.play('scope_click', 0.5);
      } else if (gp.ads && this.opticMode !== 'binoculars') {
        this.opticMode = 'scope';
      }

      // Zoom wheel (4x / 8x / 12x)
      const wheel = input.consumeWheelDelta();
      if (wheel !== 0 && this.opticMode !== 'none') {
        this.zoomIndex = THREE.MathUtils.clamp(this.zoomIndex - wheel, 0, ZOOM_LEVELS.length - 1);
        audio.play('scope_click', 0.38, 1.15);
      }

      // Scope zeroing (PageUp / PageDown or [ / ])
      if (input.wasPressed('PageUp') || input.wasPressed('BracketRight')) {
        this.zeroIndex = Math.min(ZERO_STEPS.length - 1, this.zeroIndex + 1);
        audio.play('scope_click', 0.5, 1.25);
      }
      if (input.wasPressed('PageDown') || input.wasPressed('BracketLeft')) {
        this.zeroIndex = Math.max(0, this.zeroIndex - 1);
        audio.play('scope_click', 0.5, 0.85);
      }

      // Night vision toggle (N)
      if (input.wasPressed('KeyN')) {
        this.nvgActive = !this.nvgActive;
        audio.play('scope_click', 0.55, 0.72);
      }

      // Movement vector
      let moveForward = 0;
      let moveRight = 0;
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) moveForward += 1;
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) moveForward -= 1;
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) moveRight += 1;
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) moveRight -= 1;
      moveForward += gp.moveY;
      moveRight += gp.moveX;
      const moveLen = Math.hypot(moveForward, moveRight);
      if (moveLen > 1) {
        moveForward /= moveLen;
        moveRight /= moveLen;
      }

      const shiftDown = input.isDown('ShiftLeft') || input.isDown('ShiftRight') || gp.sprint;

      // Ladder detection
      const nearLadder = terrain.ladders.find(
        (l) =>
          Math.hypot(this.position.x - l.x, this.position.z - l.z) < l.radius &&
          this.position.y >= l.minY - 0.5 &&
          this.position.y <= l.maxY + 0.6
      );
      if (nearLadder && (moveForward > 0.2 || (moveForward < -0.2 && this.position.y > nearLadder.minY + 0.6))) {
        this.onLadder = true;
      } else if (!nearLadder) {
        this.onLadder = false;
      }

      if (this.onLadder && nearLadder) {
        const climbSpeed = shiftDown ? GAME_CONFIG.player.ladderFastSpeed : GAME_CONFIG.player.ladderSpeed;
        this.position.y = THREE.MathUtils.clamp(
          this.position.y + moveForward * climbSpeed * dt,
          nearLadder.minY,
          nearLadder.maxY
        );
        this.speed = Math.abs(moveForward * climbSpeed);
        if (this.position.y >= nearLadder.maxY - 0.05 && moveForward > 0) {
          // Smooth top exit onto rooftop
          this.position.x -= nearLadder.normalX * 1.1;
          this.position.z -= nearLadder.normalZ * 1.1;
          this.onLadder = false;
        }
      } else {
        // Sprinting only while standing & moving forward
        const wantsSprint = shiftDown && this.opticMode === 'none' && this.stance === 'stand' && moveLen > 0.2 && this.stamina > 6;
        const drainScale = this.fieldGear.includes('trail_pants') ? 0.9 : 1.0;
        const regenScale = this.fieldGear.includes('recovery_rig') ? 1.1 : 1.0;

        if (wantsSprint) {
          this.stamina = Math.max(0, this.stamina - GAME_CONFIG.player.staminaSprintDrain * drainScale * dt);
        } else {
          this.stamina = Math.min(this.maxStamina, this.stamina + GAME_CONFIG.player.staminaRegenRate * regenScale * dt);
        }

        let targetSpeed = GAME_CONFIG.player.standSpeed;
        if (wantsSprint) targetSpeed = GAME_CONFIG.player.sprintSpeed;
        else if (this.stance === 'crouch') targetSpeed = GAME_CONFIG.player.crouchSpeed;
        else if (this.stance === 'prone') targetSpeed = GAME_CONFIG.player.proneSpeed;

        // Slight movement slowdown while peering through optics
        if (this.opticMode !== 'none') targetSpeed *= 0.6;

        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        const rx = Math.cos(this.yaw);
        const rz = -Math.sin(this.yaw);

        const vx = (fx * moveForward + rx * moveRight) * targetSpeed;
        const vz = (fz * moveForward + rz * moveRight) * targetSpeed;
        this.speed = Math.hypot(vx, vz);

        const nextX = this.position.x + vx * dt;
        const nextZ = this.position.z + vz * dt;
        const resolved = terrain.resolveHorizontalCollision(
          nextX,
          this.position.y,
          nextZ,
          0.36,
          this.stance === 'prone' ? 0.48 : this.stance === 'crouch' ? 1.15 : 1.7
        );
        this.position.x = resolved.x;
        this.position.z = resolved.z;

        const groundY = terrain.getHeight(this.position.x, this.position.z, this.position.y);
        this.position.y = THREE.MathUtils.lerp(this.position.y, groundY, Math.min(1, dt * 14));
      }

      // Forest water depth & drowning protection (patch 4.3.14!)
      const wDepth = terrain.getWaterDepth(this.position.x, this.position.z);
      if (wDepth > GAME_CONFIG.player.waterProneLimit && this.stance === 'prone') {
        this.stance = 'crouch';
      }
      this.submergedWarning = wDepth > GAME_CONFIG.player.waterWaistDepth;
      if (this.submergedWarning) {
        this.submergedTimer += dt;
        if (this.submergedTimer > 2.0) {
          this.takeDamage(dt * 12);
        }
      } else {
        this.submergedTimer = 0;
      }

      // Breath hold while scoped
      this.holdingBreath = this.opticMode === 'scope' && shiftDown && this.breath > 2;
      if (this.holdingBreath) {
        this.breath = Math.max(0, this.breath - GAME_CONFIG.player.breathDrainRate * dt);
      } else {
        this.breath = Math.min(this.maxBreath, this.breath + GAME_CONFIG.player.breathRegenRate * dt);
      }

      // Reload & bolt cycling
      if (this.boltTimer > 0) this.boltTimer = Math.max(0, this.boltTimer - dt);
      if (this.reloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          const needed = this.magSize - this.ammoInMag;
          const load = Math.min(needed, this.reserveAmmo);
          this.ammoInMag += load;
          this.reserveAmmo -= load;
          this.reloading = false;
          audio.play('bolt_cycle', 0.5, 1.05);
        }
      } else if ((input.wasPressed('KeyR') || gp.reloadPressed) && this.ammoInMag < this.magSize && this.reserveAmmo > 0) {
        const cfg = getRifleConfig(this.rifleId);
        const speedMult = this.fieldGear.includes('quick_hands') ? 0.9 : 1.0;
        this.reloading = true;
        this.reloadTimer = cfg.reloadTime * speedMult;
        audio.play('scope_click', 0.45, 0.78);
      }

      // Firing rifle (never while using binoculars!)
      const wantsFire = input.wasMousePressed(0) || gp.firePressed;
      if (
        wantsFire &&
        canFire &&
        this.opticMode !== 'binoculars' &&
        !this.reloading &&
        this.boltTimer <= 0 &&
        !this.onLadder
      ) {
        if (this.ammoInMag > 0) {
          fireEvent = this.fireShot(audio);
        } else if (this.reserveAmmo > 0) {
          const cfg = getRifleConfig(this.rifleId);
          this.reloading = true;
          this.reloadTimer = cfg.reloadTime;
        }
      }
    } else {
      input.consumeMouseDelta();
      input.consumeWheelDelta();
      this.speed = 0;
    }

    // Footstep sound cues
    const surface = terrain.getSurfaceType(this.position.x, this.position.z, this.position.y);
    if (this.speed > 0.35 && !this.onLadder) {
      this.footstepAccum += this.speed * dt;
      const stride = this.stance === 'prone' ? 0.9 : this.stance === 'crouch' ? 1.4 : 1.85;
      if (this.footstepAccum >= stride) {
        this.footstepAccum = 0;
        const soft = this.fieldGear.includes('soft_step') ? 0.72 : 1.0;
        audio.playFootstep(surface, (this.stance === 'prone' ? 0.14 : 0.28) * soft);
      }
    }

    // Update rifle sway
    this.swayPhase += dt * (this.holdingBreath ? 0.5 : 1.5);
    const rifleCfg = getRifleConfig(this.rifleId);
    let swayMult = rifleCfg.swayMultiplier;
    if (this.stance === 'prone') swayMult *= this.attachments.includes('field_bipod') ? 0.18 : 0.36;
    else if (this.stance === 'crouch') swayMult *= 0.68;
    if (this.attachments.includes('stability_grip') && this.stance !== 'prone') swayMult *= 0.84;
    if (this.holdingBreath) swayMult *= 0.12;
    this.swayOffsetX = Math.sin(this.swayPhase * 1.1) * 0.0028 * swayMult;
    this.swayOffsetY = Math.cos(this.swayPhase * 1.65) * 0.0034 * swayMult;

    // Update live concealment calculation
    const foliageDensity = foliage.getFoliageDensityAt(this.position.x, this.position.z);
    this.concealment = computeConcealment({
      loadout: this.camoLoadout,
      surface,
      stance: this.stance,
      speed: this.speed,
      foliageDensity,
      shotExposure: this.shotExposure,
      glareExposure: this.opticMode === 'scope' ? (this.fieldGear.includes('honeycomb_cover') ? 0.35 : 0.85) : 0
    });

    // Update 3D character mesh, terrain-slope alignment & animations
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;
    this.character.alignToSlope(terrain.getNormal(this.position.x, this.position.z), dt);
    const boltProg = this.boltTimer > 0 ? 1 - this.boltTimer / this.boltDuration : 0;
    this.character.updateAnimation(dt, this.stance, this.speed, this.pitch, this.onLadder, boltProg, this.alive);

    // Update Camera (seamless 3rd-person <-> 1st-person optics!)
    this.updateCamera(camera, terrain, baseFov);

    // Real-time laser rangefinder raycast when using Binoculars
    if (this.opticMode === 'binoculars') {
      const origin = this.character.getEyeWorldPosition();
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const end = origin.clone().addScaledVector(dir, 1750);
      const hit = terrain.raycastSegment(
        { x: origin.x, y: origin.y, z: origin.z },
        { x: end.x, y: end.y, z: end.z },
        42
      );
      if (hit) {
        this.rangefinderDistance = Math.round(origin.distanceTo(new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z)));
        this.rangefinderSurface = hit.surface;
      } else {
        this.rangefinderDistance = null;
        this.rangefinderSurface = null;
      }
      this.rangefinderBearing = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
      this.rangefinderElevDeg = Math.round((this.pitch * 180) / Math.PI);
    }

    // Track optic changes for subtle mesh hiding
    this.character.root.visible = this.opticMode === 'none';
    this.prevWeaponMode = this.opticMode;
    void this.prevWeaponMode;

    return fireEvent;
  }

  private fireShot(audio: AudioManager): FireEvent {
    const cfg = getRifleConfig(this.rifleId);
    const suppressed = !!cfg.integratedSuppressor || this.attachments.includes('suppressor');
    const recoilMult =
      (this.attachments.includes('recoil_buttstock') ? 0.8 : 1.0) *
      (this.attachments.includes('muzzle_brake') ? 0.75 : 1.0);

    this.ammoInMag--;
    this.boltTimer = cfg.boltTime;
    this.shotExposure = suppressed ? 0.35 : 1.0;
    this.recoilOffsetPitch += cfg.recoilPitch * recoilMult;

    this.character.rifle.triggerMuzzleFlash(suppressed);
    audio.play(suppressed ? 'rifle_suppressed' : 'rifle_shot', suppressed ? 0.7 : 0.92);
    if (cfg.action === 'bolt') {
      window.setTimeout(() => audio.play('bolt_cycle', 0.45), 260);
    }

    const eye = this.character.getEyeWorldPosition();
    const zeroPitch = computeZeroingPitch(this.getZeroingMeters(), cfg.muzzleVelocity, GAME_CONFIG.physics.gravity);
    const aimYaw = this.yaw + this.swayOffsetX;
    const aimPitch = this.pitch + this.recoilOffsetPitch * 0.25 + this.swayOffsetY + zeroPitch;

    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(aimPitch, aimYaw, 0, 'YXZ')).normalize();
    return {
      origin: { x: eye.x + dir.x * 0.6, y: eye.y + dir.y * 0.6, z: eye.z + dir.z * 0.6 },
      velocity: {
        x: dir.x * cfg.muzzleVelocity,
        y: dir.y * cfg.muzzleVelocity,
        z: dir.z * cfg.muzzleVelocity
      },
      headDamage: cfg.headDamage,
      torsoDamage: cfg.torsoDamage,
      limbDamage: cfg.limbDamage,
      suppressed,
      hearRadius: suppressed ? GAME_CONFIG.player.suppressedShotHearRadius : GAME_CONFIG.player.shotHearRadius
    };
  }

  private updateCamera(camera: THREE.PerspectiveCamera, terrain: TerrainSystem, baseFov: number): void {
    const viewYaw = this.yaw + this.freelookYawOffset;
    const viewPitch = THREE.MathUtils.clamp(this.pitch + this.freelookPitchOffset + this.recoilOffsetPitch, -1.25, 1.25);

    if (this.opticMode !== 'none') {
      const eye = this.character.getEyeWorldPosition();
      camera.position.copy(eye);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(viewPitch + this.swayOffsetY, viewYaw + this.swayOffsetX, 0);
      const targetFov = baseFov / this.getZoomLevel();
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.35);
      camera.updateProjectionMatrix();
      return;
    }

    // Authentic tactical third-person over-the-shoulder camera
    const shoulderY = this.stance === 'prone' ? 0.56 : this.stance === 'crouch' ? 1.26 : 1.66;
    const dist = this.stance === 'prone' ? 2.45 : 3.4;
    const rightOffset = 0.58;

    const pivot = new THREE.Vector3(this.position.x, this.position.y + shoulderY, this.position.z);
    const rot = new THREE.Euler(viewPitch, viewYaw, 0, 'YXZ');
    const back = new THREE.Vector3(rightOffset, 0.38, dist).applyEuler(rot);
    const desired = pivot.clone().add(back);

    // Terrain pull-in so camera never clips underground or flips near boulders!
    const groundAtCam = terrain.getGroundHeight(desired.x, desired.z) + 0.32;
    if (desired.y < groundAtCam) desired.y = groundAtCam;

    camera.position.copy(desired);
    const lookTarget = pivot.clone().add(new THREE.Vector3(rightOffset * 0.25, 0.05, -18).applyEuler(rot));
    camera.lookAt(lookTarget);
    camera.fov = THREE.MathUtils.lerp(camera.fov, baseFov, 0.28);
    camera.updateProjectionMatrix();
  }
}
