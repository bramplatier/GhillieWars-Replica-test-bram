import * as THREE from 'three';
import { GAME_CONFIG, getRifleConfig } from '../core/ConfigData';
import type { AudioManager } from '../core/AudioManager';
import type { InputManager } from '../core/InputManager';
import { computeZeroingPitch } from '../physics/Ballistics';
import { computeConcealment, getEnvironmentVisibilityFactor } from '../physics/Concealment';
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
  TimeOfDay,
  Vec3,
  WeaponBraceState,
  WeatherType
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

export interface PlayerEnvEvent {
  kind: 'step' | 'rustle' | 'twig_snap' | 'trail';
  x: number;
  y: number;
  z: number;
  surface?: SurfaceType;
  volume?: number;
  isProne?: boolean;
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
  braceState: WeaponBraceState = 'none';
  canVault = false;
  inBush = false;
  fastCrawling = false;
  rolling = false;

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
  private lastYaw = 0;
  private smoothedTurnSpeed = 0;
  private rustleCooldown = 0;
  private twigCooldown = 0;
  private snowPrintAccum = 0;
  private prevBraceState: WeaponBraceState = 'none';
  private prevHoldingBreath = false;
  private rollTimer = 0;
  private rollDir = 0;
  private readonly rollDuration = 0.52;
  private vaultTimer = 0;
  private readonly vaultDuration = 0.42;
  private vaultStart = new THREE.Vector3();
  private vaultEnd = new THREE.Vector3();
  private vaultPeakY = 0;
  private onEnvEvent?: (ev: PlayerEnvEvent) => void;

  setEnvEventCallback(cb: (ev: PlayerEnvEvent) => void): void {
    this.onEnvEvent = cb;
  }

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
    this.braceState = 'none';
    this.prevBraceState = 'none';
    this.rollTimer = 0;
    this.vaultTimer = 0;
    this.rolling = false;
    this.lastYaw = yaw;
    this.smoothedTurnSpeed = 0;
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
    controlsLocked: boolean,
    weather: WeatherType = 'clear',
    timeOfDay: TimeOfDay = 'day',
    elapsedSec = 0
  ): FireEvent | null {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    this.shotExposure = Math.max(0, this.shotExposure - dt * 0.42);
    this.recoilOffsetPitch = THREE.MathUtils.lerp(this.recoilOffsetPitch, 0, Math.min(1, dt * 8));
    this.rustleCooldown = Math.max(0, this.rustleCooldown - dt);
    this.twigCooldown = Math.max(0, this.twigCooldown - dt);
    this.fastCrawling = false;

    if (!this.alive) {
      this.character.updateAnimation(dt, this.stance, 0, 0, false, 0, false);
      return null;
    }

    const gp = input.pollGamepad(dt);
    let fireEvent: FireEvent | null = null;
    let rollAngle = 0;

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

      // Stance toggles: C = Crouch, X = Kneel (Low-Crouch), Z / Ctrl = Prone
      if (input.wasPressed('KeyC') || gp.crouchTap) {
        this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
      }
      if (input.wasPressed('KeyX')) {
        this.stance = this.stance === 'kneel' ? 'crouch' : 'kneel';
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
        this.opticMode = this.opticMode === 'scope' ? 'none' : 'scope';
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

      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);

      // Prone Evasion Roll (Q / E while prone)
      if (this.rollTimer <= 0 && this.vaultTimer <= 0 && this.stance === 'prone' && this.stamina >= 16) {
        if (input.wasPressed('KeyQ')) {
          this.rollTimer = this.rollDuration;
          this.rollDir = -1;
          this.stamina = Math.max(0, this.stamina - 16);
          audio.play('vault_cloth', 0.42, 1.12);
        } else if (input.wasPressed('KeyE')) {
          this.rollTimer = this.rollDuration;
          this.rollDir = 1;
          this.stamina = Math.max(0, this.stamina - 16);
          audio.play('vault_cloth', 0.42, 1.12);
        }
      }

      // Obstacle Vaulting / Mantling check (Space near low walls, windowsills, rubble, fallen logs)
      const vaultTarget = !this.onLadder && this.stance !== 'prone' && this.vaultTimer <= 0 && this.rollTimer <= 0
        ? terrain.findVaultableAhead(this.position.x, this.position.y, this.position.z, fx, fz)
        : null;
      this.canVault = !!vaultTarget;
      if (vaultTarget && input.wasPressed('Space') && this.stamina >= 12) {
        this.vaultTimer = this.vaultDuration;
        this.vaultStart.copy(this.position);
        this.vaultEnd.set(vaultTarget.destX, vaultTarget.destY, vaultTarget.destZ);
        this.vaultPeakY = vaultTarget.peakY;
        this.stamina = Math.max(0, this.stamina - 12);
        this.opticMode = 'none';
        audio.play('vault_cloth', 0.65);
      }

      // Active vault arc animation
      if (this.vaultTimer > 0) {
        this.vaultTimer = Math.max(0, this.vaultTimer - dt);
        const t = 1 - this.vaultTimer / this.vaultDuration;
        this.position.x = THREE.MathUtils.lerp(this.vaultStart.x, this.vaultEnd.x, t);
        this.position.z = THREE.MathUtils.lerp(this.vaultStart.z, this.vaultEnd.z, t);
        const baseY = THREE.MathUtils.lerp(this.vaultStart.y, this.vaultEnd.y, t);
        this.position.y = baseY + Math.sin(t * Math.PI) * Math.max(0.45, this.vaultPeakY - baseY);
        this.speed = 4.2;
        this.rolling = false;
      } else if (this.rollTimer > 0) {
        // Active prone evasion roll
        this.rollTimer = Math.max(0, this.rollTimer - dt);
        this.rolling = true;
        const p = 1 - this.rollTimer / this.rollDuration;
        rollAngle = p * Math.PI * 2 * -this.rollDir;
        const rollSpeed = 2.95;
        const nextX = this.position.x + rx * this.rollDir * rollSpeed * dt;
        const nextZ = this.position.z + rz * this.rollDir * rollSpeed * dt;
        const resolved = terrain.resolveHorizontalCollision(nextX, this.position.y, nextZ, 0.36, 0.45);
        this.position.x = resolved.x;
        this.position.z = resolved.z;
        this.position.y = THREE.MathUtils.lerp(
          this.position.y,
          terrain.getHeight(this.position.x, this.position.z, this.position.y),
          Math.min(1, dt * 16)
        );
        this.speed = rollSpeed;
        foliage.recordTrailStamp(this.position.x, this.position.y, this.position.z, 0.92, elapsedSec);
      } else {
        this.rolling = false;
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
            this.position.x -= nearLadder.normalX * 1.1;
            this.position.z -= nearLadder.normalZ * 1.1;
            this.onLadder = false;
          }
        } else {
          const wantsSprint = shiftDown && this.opticMode === 'none' && this.stance === 'stand' && moveLen > 0.2 && this.stamina > 6;
          const wantsFastCrawl = shiftDown && this.opticMode === 'none' && this.stance === 'prone' && moveLen > 0.2 && this.stamina > 4;
          this.fastCrawling = wantsFastCrawl;

          const drainScale = this.fieldGear.includes('trail_pants') ? 0.9 : 1.0;
          const regenScale = this.fieldGear.includes('recovery_rig') ? 1.1 : 1.0;

          if (wantsSprint) {
            this.stamina = Math.max(0, this.stamina - GAME_CONFIG.player.staminaSprintDrain * drainScale * dt);
          } else if (wantsFastCrawl) {
            this.stamina = Math.max(0, this.stamina - GAME_CONFIG.player.staminaSprintDrain * 0.52 * drainScale * dt);
          } else {
            this.stamina = Math.min(this.maxStamina, this.stamina + GAME_CONFIG.player.staminaRegenRate * regenScale * dt);
          }

          let targetSpeed = GAME_CONFIG.player.standSpeed;
          if (wantsSprint) targetSpeed = GAME_CONFIG.player.sprintSpeed;
          else if (this.stance === 'crouch') targetSpeed = GAME_CONFIG.player.crouchSpeed;
          else if (this.stance === 'kneel') targetSpeed = GAME_CONFIG.player.crouchSpeed * 0.82;
          else if (this.stance === 'prone') {
            targetSpeed = wantsFastCrawl ? 2.25 : 1.15;
          }

          // Directional crawl realism (backward & strafe crawl slower)
          if (moveForward < -0.2) targetSpeed *= this.stance === 'prone' ? 0.72 : 0.84;
          else if (Math.abs(moveRight) > 0.5 && Math.abs(moveForward) < 0.2) {
            targetSpeed *= this.stance === 'prone' ? 0.8 : 0.9;
          }

          // Soft bush/bramble drag
          const brush = foliage.sampleBrushInteraction(this.position.x, this.position.y, this.position.z, targetSpeed, this.stance);
          this.inBush = brush.inBush;
          targetSpeed *= brush.dragMultiplier;

          if (this.opticMode !== 'none') targetSpeed *= 0.6;

          const vx = (fx * moveForward + rx * moveRight) * targetSpeed;
          const vz = (fz * moveForward + rz * moveRight) * targetSpeed;
          this.speed = Math.hypot(vx, vz);

          const nextX = this.position.x + vx * dt;
          const nextZ = this.position.z + vz * dt;
          const colHeight =
            this.stance === 'prone' ? 0.45 : this.stance === 'kneel' ? 0.92 : this.stance === 'crouch' ? 1.15 : 1.72;
          const resolved = terrain.resolveHorizontalCollision(nextX, this.position.y, nextZ, 0.36, colHeight);
          this.position.x = resolved.x;
          this.position.z = resolved.z;

          const groundY = terrain.getHeight(this.position.x, this.position.z, this.position.y);
          this.position.y = THREE.MathUtils.lerp(this.position.y, groundY, Math.min(1, dt * 14));

          // Bush rustling & dry twig snapping (audible to enemies & synced online!)
          if (this.speed > 0.4 && brush.inBush && this.rustleCooldown <= 0) {
            this.rustleCooldown = 0.68 + Math.random() * 0.45;
            audio.play('bush_rustle', Math.max(0.14, brush.rustleIntensity * 0.42), 0.92 + Math.random() * 0.18);
            this.onEnvEvent?.({
              kind: 'rustle',
              x: this.position.x,
              y: this.position.y,
              z: this.position.z,
              volume: brush.rustleIntensity
            });
          }
          if (this.speed > 0.8 && brush.twigSnapChance > 0 && this.twigCooldown <= 0) {
            if (Math.random() < brush.twigSnapChance * dt * 2.2) {
              this.twigCooldown = 2.6 + Math.random() * 2.2;
              audio.play('twig_snap', 0.56, 0.9 + Math.random() * 0.22);
              this.onEnvEvent?.({
                kind: 'twig_snap',
                x: this.position.x,
                y: this.position.y,
                z: this.position.z,
                volume: 0.72
              });
            }
          }
        }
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

      // Breath hold while scoped + calm inhale / exhale audio cues
      const shiftHeld = input.isDown('ShiftLeft') || input.isDown('ShiftRight') || gp.sprint;
      this.holdingBreath = this.opticMode === 'scope' && shiftHeld && this.breath > 2;
      if (this.holdingBreath && !this.prevHoldingBreath) {
        audio.play('breath_inhale', 0.34);
      } else if (!this.holdingBreath && this.prevHoldingBreath) {
        audio.play('breath_exhale', 0.3);
      }
      this.prevHoldingBreath = this.holdingBreath;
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

    // Track turning speed for realistic concealment penalty
    const dYaw = Math.abs(((this.yaw - this.lastYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    this.lastYaw = this.yaw;
    this.smoothedTurnSpeed = THREE.MathUtils.lerp(this.smoothedTurnSpeed, dYaw / Math.max(0.008, dt), Math.min(1, dt * 8));

    // Footstep sound cues, grass flattening trail stamps & visible snow footprints!
    const surface = terrain.getSurfaceType(this.position.x, this.position.z, this.position.y);
    if (this.stance === 'prone') {
      foliage.recordTrailStamp(this.position.x, this.position.y, this.position.z, 0.96, elapsedSec);
    } else if (this.speed > 0.6) {
      foliage.recordTrailStamp(this.position.x, this.position.y, this.position.z, this.stance === 'stand' ? 0.62 : 0.78, elapsedSec);
    }

    if (this.speed > 0.35 && !this.onLadder && this.vaultTimer <= 0) {
      this.footstepAccum += this.speed * dt;
      this.snowPrintAccum += this.speed * dt;
      const stride = this.stance === 'prone' ? 0.95 : this.stance === 'kneel' ? 1.25 : this.stance === 'crouch' ? 1.4 : 1.85;
      if (this.snowPrintAccum >= (this.stance === 'prone' ? 0.55 : 0.72)) {
        this.snowPrintAccum = 0;
        foliage.recordSnowPrint(
          this.position.x,
          this.position.y,
          this.position.z,
          this.yaw,
          terrain.getNormal(this.position.x, this.position.z),
          this.stance === 'prone'
        );
      }
      if (this.footstepAccum >= stride) {
        this.footstepAccum = 0;
        const soft = this.fieldGear.includes('soft_step') ? 0.72 : 1.0;
        const quietProne = this.stance === 'prone' && !this.fastCrawling ? 0.38 : this.stance === 'prone' ? 0.78 : 1.0;
        const vol = (this.stance === 'prone' ? 0.2 : this.stance === 'stand' ? 0.32 : 0.24) * soft * quietProne;
        audio.playSurfaceFootstep(surface, vol);
        if (vol > 0.14) {
          this.onEnvEvent?.({
            kind: 'step',
            x: this.position.x,
            y: this.position.y,
            z: this.position.z,
            surface,
            volume: vol,
            isProne: this.stance === 'prone'
          });
        }
      }
    }

    // Automatic Weapon Bracing & Bipod Deployment detection
    const fxAim = -Math.sin(this.yaw);
    const fzAim = -Math.cos(this.yaw);
    const eyeRelY =
      this.stance === 'prone' ? 0.44 : this.stance === 'kneel' ? 0.92 : this.stance === 'crouch' ? 1.14 : 1.58;
    if (this.stance === 'prone' && this.speed < 0.25 && this.attachments.includes('field_bipod') && !this.rolling) {
      this.braceState = 'bipod';
    } else if (
      this.speed < 0.35 &&
      !this.onLadder &&
      terrain.hasBraceSupportAhead(this.position.x, this.position.y, this.position.z, fxAim, fzAim, eyeRelY)
    ) {
      this.braceState = 'braced';
    } else {
      this.braceState = 'none';
    }
    if (this.braceState !== 'none' && this.prevBraceState === 'none') {
      audio.play('bipod_deploy', 0.32);
    }
    this.prevBraceState = this.braceState;

    // Update rifle sway (bipod & cover bracing give massive tactical payoff!)
    this.swayPhase += dt * (this.holdingBreath ? 0.5 : 1.5);
    const rifleCfg = getRifleConfig(this.rifleId);
    let swayMult = rifleCfg.swayMultiplier;
    if (this.braceState === 'bipod') swayMult *= 0.22;
    else if (this.braceState === 'braced') swayMult *= 0.44;
    else if (this.stance === 'prone') swayMult *= 0.38;
    else if (this.stance === 'kneel') swayMult *= 0.58;
    else if (this.stance === 'crouch') swayMult *= 0.68;
    if (this.attachments.includes('stability_grip') && this.stance !== 'prone') swayMult *= 0.84;
    if (this.holdingBreath) swayMult *= 0.12;
    this.swayOffsetX = Math.sin(this.swayPhase * 1.1) * 0.0028 * swayMult;
    this.swayOffsetY = Math.cos(this.swayPhase * 1.65) * 0.0034 * swayMult;

    // Update live concealment calculation with ALL v4 environmental factors wired!
    const foliageDensity = foliage.getFoliageDensityAt(this.position.x, this.position.z);
    const canopyShade = foliage.getShadeFactor(this.position.x, this.position.z);
    const todShade = timeOfDay === 'night' ? 0.88 : timeOfDay === 'dusk' ? 0.56 : timeOfDay === 'overcast' || timeOfDay === 'morning' ? 0.42 : 0.08;
    const shadowFactor = Math.max(canopyShade, todShade);

    // Skyline ridge exposure check (4 terrain samples 12m out)
    const hHere = terrain.getGroundHeight(this.position.x, this.position.z);
    const hAvg =
      (terrain.getGroundHeight(this.position.x + 12, this.position.z) +
        terrain.getGroundHeight(this.position.x - 12, this.position.z) +
        terrain.getGroundHeight(this.position.x, this.position.z + 12) +
        terrain.getGroundHeight(this.position.x, this.position.z - 12)) * 0.25;
    const rawRidge = Math.max(0, Math.min(1, (hHere - hAvg - 0.8) / 3.2));
    const skylineExposure = this.stance === 'prone' ? rawRidge * 0.2 : rawRidge * (1 - foliageDensity * 0.65);

    const weatherVisibility = getEnvironmentVisibilityFactor(weather, timeOfDay);
    this.concealment = computeConcealment({
      loadout: this.camoLoadout,
      surface,
      stance: this.stance,
      speed: this.speed,
      foliageDensity,
      shotExposure: this.shotExposure,
      glareExposure: this.opticMode === 'scope' ? (this.fieldGear.includes('honeycomb_cover') ? 0.35 : 0.85) : 0,
      shadowFactor,
      skylineExposure,
      turnSpeed: this.smoothedTurnSpeed,
      weatherVisibility
    });

    // Update 3D character mesh, terrain-slope alignment & animations
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;
    this.character.alignToSlope(terrain.getNormal(this.position.x, this.position.z), dt);
    const boltProg = this.boltTimer > 0 ? 1 - this.boltTimer / this.boltDuration : 0;
    this.character.updateAnimation(dt, this.stance, this.speed, this.pitch, this.onLadder, boltProg, this.alive, rollAngle);

    // Update Camera (seamless 3rd-person <-> 1st-person optics + subtle prone roll tilt!)
    this.updateCamera(camera, terrain, baseFov, rollAngle);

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
      (this.attachments.includes('muzzle_brake') ? 0.75 : 1.0) *
      (this.braceState === 'bipod' ? 0.65 : this.braceState === 'braced' ? 0.78 : 1.0);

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

  private updateCamera(camera: THREE.PerspectiveCamera, terrain: TerrainSystem, baseFov: number, rollAngle = 0): void {
    const viewYaw = this.yaw + this.freelookYawOffset;
    const viewPitch = THREE.MathUtils.clamp(this.pitch + this.freelookPitchOffset + this.recoilOffsetPitch, -1.25, 1.25);

    if (this.opticMode !== 'none') {
      const eye = this.character.getEyeWorldPosition();
      camera.position.copy(eye);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(viewPitch + this.swayOffsetY, viewYaw + this.swayOffsetX, rollAngle * 0.12);
      const targetFov = baseFov / this.getZoomLevel();
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.35);
      camera.updateProjectionMatrix();
      return;
    }

    // Authentic tactical third-person over-the-shoulder camera
    const shoulderY =
      this.stance === 'prone' ? 0.56 : this.stance === 'kneel' ? 1.06 : this.stance === 'crouch' ? 1.26 : 1.66;
    const dist = this.stance === 'prone' ? 2.45 : this.stance === 'kneel' ? 2.95 : 3.4;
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
