import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { getCamoPreset } from '../core/ConfigData';
import type {
  AttachmentId,
  CamoLoadout,
  CamoZone,
  FinishId,
  HitboxSphere,
  RifleId,
  Stance
} from '../types/game';
import { RifleModel } from './RifleModel';

/**
 * Articulated 3D Ghillie Suit Sniper Character with:
 *  - Independent 5-zone camouflage (head, body, hands, legs, feet)
 *  - Layered radial starburst foliage alpha cards matching Steam Screenshots 0–5
 *  - Surface-print PBR base textures (snow, sand, stone, rust, concrete)
 *  - Boot soles kept visible beneath short ankle foliage (patch 5.0.0)
 *  - Smooth procedural Stand / Crouch / Prone Crawl / Ladder / Elimination poses
 *  - Realistic directional Scope Glare sprite visible ONLY when ADS toward observer
 *  - Accurate world-space Head / Torso / Limb hitboxes
 */
export class GhillieCharacter {
  readonly root = new THREE.Group();
  readonly bodyPivot = new THREE.Group();
  readonly rifle: RifleModel;

  private readonly torso = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftFoot = new THREE.Group();
  private readonly rightFoot = new THREE.Group();
  private readonly rifleMount = new THREE.Group();

  private readonly zoneBaseMeshes: Record<CamoZone, THREE.Mesh[]> = {
    head: [],
    body: [],
    hands: [],
    legs: [],
    feet: []
  };
  private readonly zoneTuftGroups: Record<CamoZone, THREE.Group> = {
    head: new THREE.Group(),
    body: new THREE.Group(),
    hands: new THREE.Group(),
    legs: new THREE.Group(),
    feet: new THREE.Group()
  };
  private readonly leftHandTuft = new THREE.Group();
  private readonly rightHandTuft = new THREE.Group();
  private readonly leftLegTuft = new THREE.Group();
  private readonly rightLegTuft = new THREE.Group();
  private readonly leftFootTuft = new THREE.Group();
  private readonly rightFootTuft = new THREE.Group();

  private readonly glareSprite: THREE.Sprite;
  private stanceBlend = 0; // 0 = stand, 1 = crouch, 2 = prone
  private walkCycle = 0;
  private deadTilt = 0;
  private currentStance: Stance = 'stand';
  private isAlive = true;
  private hasHoneycomb = false;
  private lastRifleArgs: { rifleId: RifleId; attachments: AttachmentId[]; finishId: FinishId } = {
    rifleId: 'm24',
    attachments: ['foliage_wrap'],
    finishId: 'standard'
  };
  private lastBodyCamo: CamoLoadout['body'] = 'dry_grass';

  // Reusable temp vectors
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();

  constructor(private readonly assetLoader: AssetLoader, loadout: CamoLoadout) {
    this.rifle = new RifleModel(assetLoader);
    this.root.add(this.bodyPivot);

    // Base humanoid anatomy
    const baseMat = () => new THREE.MeshStandardMaterial({ color: '#6b6f50', roughness: 0.92 });

    // Torso
    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.25), baseMat());
    torsoMesh.position.y = 0.28;
    torsoMesh.castShadow = true;
    this.torso.add(torsoMesh);
    this.torso.add(this.zoneTuftGroups.body);
    this.zoneBaseMeshes.body.push(torsoMesh);

    // Head + ghillie hood
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), baseMat());
    headMesh.position.y = 0.14;
    headMesh.castShadow = true;
    const hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.28), baseMat());
    hoodMesh.position.set(0, 0.12, 0.03);
    hoodMesh.castShadow = true;
    this.headGroup.add(headMesh, hoodMesh, this.zoneTuftGroups.head);
    this.headGroup.position.set(0, 0.58, 0);
    this.zoneBaseMeshes.head.push(headMesh, hoodMesh);
    this.torso.add(this.headGroup);

    // Arms / Hands holding rifle
    const armGeo = new THREE.BoxGeometry(0.115, 0.54, 0.115);
    const lArmMesh = new THREE.Mesh(armGeo, baseMat());
    lArmMesh.position.set(0, -0.22, 0);
    lArmMesh.castShadow = true;
    const rArmMesh = new THREE.Mesh(armGeo, baseMat());
    rArmMesh.position.set(0, -0.22, 0);
    rArmMesh.castShadow = true;

    this.leftArm.add(lArmMesh, this.leftHandTuft);
    this.rightArm.add(rArmMesh, this.rightHandTuft);
    this.leftArm.position.set(-0.27, 0.48, 0);
    this.rightArm.position.set(0.27, 0.48, 0);
    this.zoneBaseMeshes.hands.push(lArmMesh, rArmMesh);
    this.torso.add(this.leftArm, this.rightArm);

    // Rifle mount attached to torso right shoulder
    this.rifleMount.position.set(0.19, 0.42, -0.18);
    this.rifleMount.add(this.rifle.group);
    this.torso.add(this.rifleMount);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.145, 0.72, 0.155);
    const lLegMesh = new THREE.Mesh(legGeo, baseMat());
    lLegMesh.position.y = -0.36;
    lLegMesh.castShadow = true;
    const rLegMesh = new THREE.Mesh(legGeo, baseMat());
    rLegMesh.position.y = -0.36;
    rLegMesh.castShadow = true;
    this.leftLeg.add(lLegMesh, this.leftLegTuft);
    this.rightLeg.add(rLegMesh, this.rightLegTuft);
    this.leftLeg.position.set(-0.125, 0.86, 0);
    this.rightLeg.position.set(0.125, 0.86, 0);
    this.zoneBaseMeshes.legs.push(lLegMesh, rLegMesh);

    // Feet with visible dark boot soles (patch 5.0.0!)
    const bootGeo = new THREE.BoxGeometry(0.13, 0.11, 0.25);
    const soleMat = new THREE.MeshStandardMaterial({ color: '#1b1c1b', roughness: 0.96 });
    const lBoot = new THREE.Mesh(bootGeo, baseMat());
    lBoot.position.set(0, -0.78, -0.05);
    const lSole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.032, 0.26), soleMat);
    lSole.position.set(0, -0.84, -0.05);
    const rBoot = new THREE.Mesh(bootGeo, baseMat());
    rBoot.position.set(0, -0.78, -0.05);
    const rSole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.032, 0.26), soleMat);
    rSole.position.set(0, -0.84, -0.05);
    this.leftFoot.add(lBoot, lSole);
    this.rightFoot.add(rBoot, rSole);
    this.leftLeg.add(this.leftFoot, this.leftFootTuft);
    this.rightLeg.add(this.rightFoot, this.rightFootTuft);
    this.zoneBaseMeshes.feet.push(lBoot, rBoot);

    this.torso.position.set(0, 0.86, 0);
    this.bodyPivot.add(this.torso, this.leftLeg, this.rightLeg);

    // Scope glare billboard sprite (only visible when enemy aims toward player!)
    const glareTex = createGlareTexture();
    const glareMat = new THREE.SpriteMaterial({
      map: glareTex,
      color: '#fff6d6',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.glareSprite = new THREE.Sprite(glareMat);
    this.glareSprite.scale.set(0.62, 0.62, 1);
    this.glareSprite.visible = false;
    this.rifle.scopeGlareAnchor.add(this.glareSprite);

    this.applyCamoLoadout(loadout);
  }

  configureRifle(
    rifleId: RifleId,
    attachments: AttachmentId[],
    finishId: FinishId,
    hasHoneycombCover: boolean
  ): void {
    this.hasHoneycomb = hasHoneycombCover;
    this.lastRifleArgs = { rifleId, attachments: [...attachments], finishId };
    const preset = getCamoPreset(this.lastBodyCamo);
    this.rifle.build(
      rifleId,
      attachments,
      finishId,
      hasHoneycombCover,
      preset.tuftTexture,
      preset.style === 'ghillie' ? '#ffffff' : preset.accentColor
    );
  }

  applyCamoLoadout(loadout: CamoLoadout): void {
    this.lastBodyCamo = loadout.body;
    const zones: CamoZone[] = ['head', 'body', 'hands', 'legs', 'feet'];
    for (const z of zones) {
      this.applyZoneCamo(z, loadout[z]);
    }
    // Keep rifle foliage wrap matched to body camouflage!
    const preset = getCamoPreset(loadout.body);
    this.rifle.build(
      this.lastRifleArgs.rifleId,
      this.lastRifleArgs.attachments,
      this.lastRifleArgs.finishId,
      this.hasHoneycomb,
      preset.tuftTexture,
      preset.style === 'ghillie' ? '#ffffff' : preset.accentColor
    );
  }

  private applyZoneCamo(zone: CamoZone, presetId: CamoLoadout[CamoZone]): void {
    const preset = getCamoPreset(presetId);
    const surfTex = this.assetLoader.cloneRepeated(preset.surfaceTexture, 1.5, 1.5);
    const tuftTex = this.assetLoader.getTexture(preset.tuftTexture);

    // Update base mesh with authentic surface-print texture + muted tint
    for (const mesh of this.zoneBaseMeshes[zone]) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map = surfTex;
      mat.color.set(preset.primaryColor);
      mat.roughness = 0.94;
      mat.needsUpdate = true;
    }

    // Rebuild lush radial starburst foliage cards for this zone
    const tuftMat = new THREE.MeshStandardMaterial({
      map: tuftTex,
      color: new THREE.Color(preset.style === 'ghillie' ? '#ffffff' : preset.accentColor),
      alphaTest: 0.3,
      side: THREE.DoubleSide,
      roughness: 0.92
    });

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) g.remove(g.children[0]);
    };

    const addStarbursts = (
      parent: THREE.Group,
      count: number,
      rx: number,
      ry: number,
      rz: number,
      cy: number,
      cardSize: number,
      seedOffset: number
    ) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + seedOffset * 1.3;
        const elev = ((i * 7 + seedOffset) % 5) / 5 - 0.5;
        const px = Math.cos(a) * rx;
        const pz = Math.sin(a) * rz;
        const py = cy + elev * ry;
        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(cardSize, cardSize * 0.95),
          tuftMat
        );
        card.position.set(px, py, pz);
        card.rotation.set(
          -0.45 + (i % 3) * 0.35,
          a + Math.PI * 0.5,
          ((i % 2 === 0 ? 1 : -1) * 0.25)
        );
        parent.add(card);
      }
    };

    if (zone === 'head') {
      clearGroup(this.zoneTuftGroups.head);
      const sz = preset.style === 'ghillie' ? 0.44 : 0.28;
      addStarbursts(this.zoneTuftGroups.head, preset.style === 'ghillie' ? 14 : 6, 0.16, 0.24, 0.16, 0.18, sz, 1);
    } else if (zone === 'body') {
      clearGroup(this.zoneTuftGroups.body);
      const sz = preset.style === 'ghillie' ? 0.54 : 0.34;
      addStarbursts(this.zoneTuftGroups.body, preset.style === 'ghillie' ? 24 : 10, 0.24, 0.46, 0.16, 0.34, sz, 3);
    } else if (zone === 'hands') {
      clearGroup(this.leftHandTuft);
      clearGroup(this.rightHandTuft);
      addStarbursts(this.leftHandTuft, 4, 0.08, 0.28, 0.08, -0.18, 0.3, 5);
      addStarbursts(this.rightHandTuft, 4, 0.08, 0.28, 0.08, -0.18, 0.3, 7);
    } else if (zone === 'legs') {
      clearGroup(this.leftLegTuft);
      clearGroup(this.rightLegTuft);
      addStarbursts(this.leftLegTuft, 6, 0.09, 0.42, 0.09, -0.28, 0.36, 9);
      addStarbursts(this.rightLegTuft, 6, 0.09, 0.42, 0.09, -0.28, 0.36, 11);
    } else if (zone === 'feet') {
      clearGroup(this.leftFootTuft);
      clearGroup(this.rightFootTuft);
      // Short ankle foliage keeping dark boot soles clearly visible
      addStarbursts(this.leftFootTuft, 4, 0.08, 0.08, 0.1, -0.66, 0.24, 13);
      addStarbursts(this.rightFootTuft, 4, 0.08, 0.08, 0.1, -0.66, 0.24, 17);
    }
  }

  updateAnimation(
    dt: number,
    stance: Stance,
    moveSpeed: number,
    pitchRad: number,
    onLadder: boolean,
    boltProgress: number,
    alive: boolean
  ): void {
    this.currentStance = stance;
    this.isAlive = alive;
    this.rifle.update(dt, boltProgress);

    const targetBlend = stance === 'prone' ? 2 : stance === 'crouch' ? 1 : 0;
    this.stanceBlend += (targetBlend - this.stanceBlend) * Math.min(1, dt * 8.5);

    if (!alive) {
      this.deadTilt = Math.min(1, this.deadTilt + dt * 3.5);
      this.bodyPivot.rotation.x = this.deadTilt * (-Math.PI * 0.48);
      this.bodyPivot.position.y = Math.max(0.14, 0.22 - this.deadTilt * 0.08);
      return;
    } else {
      this.deadTilt = 0;
    }

    // Walk / crawl phase
    if (moveSpeed > 0.2) {
      const rate = stance === 'prone' ? 4.2 : stance === 'crouch' ? 6.5 : 8.8;
      this.walkCycle += dt * rate * Math.min(1.5, moveSpeed / 2.2);
    }
    const swing = Math.min(1, moveSpeed / 2.0) * Math.sin(this.walkCycle);

    // Interpolate pose between Stand (0), Crouch (1), and Prone (2)
    const crouchT = Math.min(1, this.stanceBlend);
    const proneT = Math.max(0, this.stanceBlend - 1);

    // Body pitch & height (keep prone sniper cleanly ON TOP of ground/snow/rooftop!)
    this.bodyPivot.rotation.x = proneT * (-Math.PI * 0.48);
    this.bodyPivot.position.y = -crouchT * 0.34 + proneT * 0.56;
    // Wait: when crouched (1) AND prone (2), crouchT=1 and proneT=1, so -0.34 + 0.56 = +0.22m!
    this.bodyPivot.position.z = proneT * 0.56;

    // Head looks forward in prone so sniper isn't staring at dirt
    this.headGroup.rotation.x = proneT * (Math.PI * 0.42) + THREE.MathUtils.clamp(pitchRad * 0.5, -0.5, 0.5);

    // Arms aim rifle forward (or stowed on back while climbing ladders!)
    if (onLadder) {
      this.rifleMount.position.set(0, 0.34, 0.2);
      this.rifleMount.rotation.set(Math.PI * 0.48, 0.3, 0);
      this.leftArm.rotation.x = -2.2 + swing * 0.5;
      this.rightArm.rotation.x = -2.2 - swing * 0.5;
    } else {
      this.rifleMount.position.set(0.18, 0.42, -0.18);
      this.rifleMount.rotation.set(proneT * (Math.PI * 0.45) + pitchRad * 0.45, 0, 0);
      this.leftArm.rotation.x = -0.75 + proneT * 1.1;
      this.leftArm.rotation.z = 0.25;
      this.rightArm.rotation.x = -0.68 + proneT * 1.0;
      this.rightArm.rotation.z = -0.15;
    }

    // Leg strides
    const legAmp = onLadder ? 0.55 : proneT > 0.5 ? 0.16 : 0.48;
    this.leftLeg.rotation.x = swing * legAmp - crouchT * 0.45 + proneT * 0.42;
    this.rightLeg.rotation.x = -swing * legAmp - crouchT * 0.32 + proneT * 0.42;
    this.leftLeg.position.y = 0.86;
    this.rightLeg.position.y = 0.86;
  }

  /**
   * Shows realistic subtle directional scope glare ONLY when this sniper is ADS
   * and facing toward the observer camera (narrowed by Honeycomb Scope Cover!).
   */
  updateScopeGlare(observerPos: THREE.Vector3, isAiming: boolean): number {
    if (!isAiming || !this.isAlive) {
      this.glareSprite.visible = false;
      return 0;
    }
    this.root.updateMatrixWorld(true);
    this.rifle.scopeGlareAnchor.getWorldPosition(this.tmpA);
    this.tmpB.set(0, 0, -1).applyQuaternion(this.root.quaternion).normalize();
    this.tmpC.subVectors(observerPos, this.tmpA).normalize();
    const align = this.tmpB.dot(this.tmpC);
    const minAlign = this.hasHoneycomb ? 0.96 : 0.84;
    if (align > minAlign) {
      const intensity = Math.min(1, (align - minAlign) / (1 - minAlign));
      this.glareSprite.visible = true;
      (this.glareSprite.material as THREE.SpriteMaterial).opacity = intensity * 0.78;
      // Slight scale boost at long range so eagle-eyed snipers can spot glints
      const dist = observerPos.distanceTo(this.tmpA);
      const scale = Math.max(0.45, Math.min(2.6, 0.4 + dist * 0.0065));
      this.glareSprite.scale.set(scale, scale, 1);
      return intensity;
    }
    this.glareSprite.visible = false;
    return 0;
  }

  getHitboxes(): HitboxSphere[] {
    const p = this.root.position;
    const yaw = this.root.rotation.y;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);

    if (this.currentStance === 'prone') {
      return [
        { part: 'head', center: { x: p.x + fx * 0.55, y: p.y + 0.34, z: p.z + fz * 0.55 }, radius: 0.24 },
        { part: 'torso', center: { x: p.x + fx * 0.05, y: p.y + 0.26, z: p.z + fz * 0.05 }, radius: 0.36 },
        { part: 'limb', center: { x: p.x - fx * 0.55, y: p.y + 0.22, z: p.z - fz * 0.55 }, radius: 0.32 }
      ];
    }
    if (this.currentStance === 'crouch') {
      return [
        { part: 'head', center: { x: p.x, y: p.y + 1.12, z: p.z }, radius: 0.24 },
        { part: 'torso', center: { x: p.x, y: p.y + 0.72, z: p.z }, radius: 0.34 },
        { part: 'limb', center: { x: p.x, y: p.y + 0.32, z: p.z }, radius: 0.3 }
      ];
    }
    return [
      { part: 'head', center: { x: p.x, y: p.y + 1.56, z: p.z }, radius: 0.24 },
      { part: 'torso', center: { x: p.x, y: p.y + 1.12, z: p.z }, radius: 0.34 },
      { part: 'limb', center: { x: p.x, y: p.y + 0.52, z: p.z }, radius: 0.32 }
    ];
  }

  getEyeWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    const yaw = this.root.rotation.y;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (this.currentStance === 'prone') {
      return out.set(this.root.position.x + fx * 0.5, this.root.position.y + 0.44, this.root.position.z + fz * 0.5);
    }
    if (this.currentStance === 'crouch') {
      return out.set(this.root.position.x, this.root.position.y + 1.14, this.root.position.z);
    }
    return out.set(this.root.position.x, this.root.position.y + 1.58, this.root.position.z);
  }
}

function createGlareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  grad.addColorStop(0.2, 'rgba(255, 240, 195, 0.85)');
  grad.addColorStop(0.5, 'rgba(255, 228, 160, 0.22)');
  grad.addColorStop(1, 'rgba(255, 220, 140, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  // Subtle star rays
  ctx.strokeStyle = 'rgba(255,250,225,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 64); ctx.lineTo(120, 64);
  ctx.moveTo(64, 14); ctx.lineTo(64, 114);
  ctx.stroke();
  return new THREE.CanvasTexture(c);
}
