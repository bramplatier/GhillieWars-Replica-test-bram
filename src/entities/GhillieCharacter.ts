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
  Stance,
  Vec3
} from '../types/game';
import { RifleModel } from './RifleModel';

/**
 * Multi-Layer Articulated Ghillie Sniper Character:
 *  - Articulated upper/lower arms (elbow bends) & upper/lower legs (knee bends)
 *  - Asymmetric draped sniper hood + shoulder mantle breaking the human silhouette
 *  - HYBRID 3D ghillie construction: real 3D curved jute/grass strands (matching ground blades!)
 *    + layered multi-species alpha-cutout foliage tufts with 4-tone organic color variation
 *  - Realistic alternating elbow/knee low prone crawl, subtle idle breathing & terrain-slope hugging
 *  - Boot soles kept visible beneath short ankle foliage
 *  - Directional Scope Glare sprite visible ONLY when ADS toward observer
 */
export class GhillieCharacter {
  readonly root = new THREE.Group();
  readonly slopeGroup = new THREE.Group();
  readonly bodyPivot = new THREE.Group();
  readonly rifle: RifleModel;

  private readonly torso = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftForearm = new THREE.Group();
  private readonly rightForearm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftShin = new THREE.Group();
  private readonly rightShin = new THREE.Group();
  private readonly rifleMount = new THREE.Group();

  private readonly zoneBaseMeshes: Record<CamoZone, THREE.Mesh[]> = {
    head: [],
    body: [],
    hands: [],
    legs: [],
    feet: []
  };
  private readonly headTuftGroup = new THREE.Group();
  private readonly bodyTuftGroup = new THREE.Group();
  private readonly leftHandTuft = new THREE.Group();
  private readonly rightHandTuft = new THREE.Group();
  private readonly leftLegTuft = new THREE.Group();
  private readonly rightLegTuft = new THREE.Group();
  private readonly leftFootTuft = new THREE.Group();
  private readonly rightFootTuft = new THREE.Group();

  private readonly glareSprite: THREE.Sprite;
  private stanceBlend = 0;
  private walkCycle = 0;
  private breathClock = 0;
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

  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();

  constructor(private readonly assetLoader: AssetLoader, loadout: CamoLoadout) {
    this.rifle = new RifleModel(assetLoader);
    this.root.add(this.slopeGroup);
    this.slopeGroup.add(this.bodyPivot);

    const baseMat = () => new THREE.MeshStandardMaterial({ color: '#8f966a', roughness: 0.92, metalness: 0.0 });

    // Torso + asymmetric draped ghillie shoulder mantle breaking head/shoulder T-silhouette
    const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.34, 6, 12), baseMat());
    torsoMesh.position.y = 0.28;
    torsoMesh.scale.set(1.18, 1.0, 0.8);
    torsoMesh.castShadow = true;

    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), baseMat());
    mantle.position.set(0, 0.45, 0.03);
    mantle.scale.set(1.25, 0.52, 0.98);
    mantle.castShadow = true;

    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 4, 8), baseMat());
    pack.position.set(-0.02, 0.34, 0.18);
    pack.rotation.z = 0.15;
    pack.castShadow = true;

    this.torso.add(torsoMesh, mantle, pack, this.bodyTuftGroup);
    this.zoneBaseMeshes.body.push(torsoMesh, mantle, pack);

    // Rounded head + draped viper hood veil
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), baseMat());
    headMesh.position.y = 0.14;
    const hoodMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), baseMat());
    hoodMesh.position.set(0, 0.13, 0.04);
    hoodMesh.scale.set(1.06, 1.04, 1.18);
    const veilMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.24, 10), baseMat());
    veilMesh.position.set(0, -0.01, 0.07);
    veilMesh.rotation.x = 0.2;
    this.headGroup.add(headMesh, hoodMesh, veilMesh, this.headTuftGroup);
    this.headGroup.position.set(0, 0.58, 0);
    this.zoneBaseMeshes.head.push(headMesh, hoodMesh, veilMesh);
    this.torso.add(this.headGroup);

    // Articulated upper arms + forearms (elbow bends!)
    const upperArmGeo = new THREE.CapsuleGeometry(0.062, 0.2, 4, 8);
    const forearmGeo = new THREE.CapsuleGeometry(0.052, 0.2, 4, 8);
    const lUp = new THREE.Mesh(upperArmGeo, baseMat());
    lUp.position.y = -0.14;
    const lFore = new THREE.Mesh(forearmGeo, baseMat());
    lFore.position.y = -0.13;
    this.leftForearm.position.set(0, -0.26, 0);
    this.leftForearm.add(lFore, this.leftHandTuft);
    this.leftArm.position.set(-0.27, 0.46, 0);
    this.leftArm.add(lUp, this.leftForearm);

    const rUp = new THREE.Mesh(upperArmGeo, baseMat());
    rUp.position.y = -0.14;
    const rFore = new THREE.Mesh(forearmGeo, baseMat());
    rFore.position.y = -0.13;
    this.rightForearm.position.set(0, -0.26, 0);
    this.rightForearm.add(rFore, this.rightHandTuft);
    this.rightArm.position.set(0.27, 0.46, 0);
    this.rightArm.add(rUp, this.rightForearm);
    this.zoneBaseMeshes.hands.push(lUp, lFore, rUp, rFore);
    this.torso.add(this.leftArm, this.rightArm);

    // Rifle mount positioned slightly clear so barrel & coated glass lens read crisply
    this.rifleMount.position.set(0.22, 0.42, -0.28);
    this.rifleMount.add(this.rifle.group);
    this.torso.add(this.rifleMount);

    // Articulated thighs + shins + boots (knee bends!)
    const thighGeo = new THREE.CapsuleGeometry(0.088, 0.28, 5, 10);
    const shinGeo = new THREE.CapsuleGeometry(0.072, 0.28, 5, 10);
    const bootGeo = new THREE.CapsuleGeometry(0.065, 0.14, 4, 8);
    bootGeo.rotateX(Math.PI / 2);
    const soleMat = new THREE.MeshStandardMaterial({ color: '#383630', roughness: 0.92 });

    const lThigh = new THREE.Mesh(thighGeo, baseMat());
    lThigh.position.y = -0.2;
    const lShin = new THREE.Mesh(shinGeo, baseMat());
    lShin.position.y = -0.19;
    const lBoot = new THREE.Mesh(bootGeo, baseMat());
    lBoot.position.set(0, -0.37, -0.05);
    const lSole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.028, 10), soleMat);
    lSole.scale.set(0.95, 1, 1.8);
    lSole.position.set(0, -0.425, -0.05);
    this.leftShin.position.set(0, -0.41, 0);
    this.leftShin.add(lShin, lBoot, lSole, this.leftFootTuft);
    this.leftLeg.position.set(-0.125, 0.86, 0);
    this.leftLeg.add(lThigh, this.leftShin, this.leftLegTuft);

    const rThigh = new THREE.Mesh(thighGeo, baseMat());
    rThigh.position.y = -0.2;
    const rShin = new THREE.Mesh(shinGeo, baseMat());
    rShin.position.y = -0.19;
    const rBoot = new THREE.Mesh(bootGeo, baseMat());
    rBoot.position.set(0, -0.37, -0.05);
    const rSole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.028, 10), soleMat);
    rSole.scale.set(0.95, 1, 1.8);
    rSole.position.set(0, -0.425, -0.05);
    this.rightShin.position.set(0, -0.41, 0);
    this.rightShin.add(rShin, rBoot, rSole, this.rightFootTuft);
    this.rightLeg.position.set(0.125, 0.86, 0);
    this.rightLeg.add(rThigh, this.rightShin, this.rightLegTuft);

    this.zoneBaseMeshes.legs.push(lThigh, lShin, rThigh, rShin);
    this.zoneBaseMeshes.feet.push(lBoot, rBoot);

    this.torso.position.set(0, 0.86, 0);
    this.bodyPivot.add(this.torso, this.leftLeg, this.rightLeg);

    // Scope glare sprite (only visible when aiming toward observer!)
    const glareTex = createGlareTexture();
    const glareMat = new THREE.SpriteMaterial({
      map: glareTex,
      color: '#fff8dc',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.glareSprite = new THREE.Sprite(glareMat);
    this.glareSprite.scale.set(0.68, 0.68, 1);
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
    const wrapColor = new THREE.Color(preset.primaryColor).lerp(new THREE.Color(preset.accentColor), 0.38).getStyle();
    this.rifle.build(
      rifleId,
      attachments,
      finishId,
      hasHoneycombCover,
      preset.tuftTexture,
      wrapColor
    );
  }

  applyCamoLoadout(loadout: CamoLoadout): void {
    this.lastBodyCamo = loadout.body;
    const zones: CamoZone[] = ['head', 'body', 'hands', 'legs', 'feet'];
    for (const z of zones) this.applyZoneCamo(z, loadout[z]);
    const preset = getCamoPreset(loadout.body);
    const wrapColor = new THREE.Color(preset.primaryColor).lerp(new THREE.Color(preset.accentColor), 0.38).getStyle();
    this.rifle.build(
      this.lastRifleArgs.rifleId,
      this.lastRifleArgs.attachments,
      this.lastRifleArgs.finishId,
      this.hasHoneycomb,
      preset.tuftTexture,
      wrapColor
    );
  }

  private applyZoneCamo(zone: CamoZone, presetId: CamoLoadout[CamoZone]): void {
    const preset = getCamoPreset(presetId);
    const surfTex = this.assetLoader.cloneRepeated(preset.surfaceTexture, 1.5, 1.5);
    const nTex = this.assetLoader.cloneRepeated(preset.surfaceTexture.replace(/\.png$/, '_n.png'), 1.5, 1.5);
    const rTex = this.assetLoader.cloneRepeated(preset.surfaceTexture.replace(/\.png$/, '_r.png'), 1.5, 1.5);
    const tuftTex = this.assetLoader.getTexture(preset.tuftTexture);

    for (const mesh of this.zoneBaseMeshes[zone]) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map = surfTex;
      mat.normalMap = nTex;
      mat.normalScale.set(1.1, 1.1);
      mat.roughnessMap = rTex;
      mat.color.set(preset.primaryColor).lerp(new THREE.Color('#ffffff'), 0.12);
      mat.roughness = 0.94;
      mat.needsUpdate = true;
    }

    // 4-tone natural color variation matching real burlap, jute & foliage!
    const palette = [
      new THREE.Color(preset.primaryColor),
      new THREE.Color(preset.secondaryColor),
      new THREE.Color(preset.accentColor),
      new THREE.Color(preset.primaryColor).lerp(new THREE.Color(preset.accentColor), 0.5)
    ];

    // True color-matched ghillie foliage cards (eliminates pale grey-white outer strips!)
    const cardTint =
      preset.id === 'forest_dirt'
        ? new THREE.Color('#9a7d5c')
        : preset.id === 'mud_bark'
          ? new THREE.Color('#a48e74')
          : preset.id === 'bramble_brush'
            ? new THREE.Color('#b6c49a')
            : preset.id === 'autumn_leaves'
              ? new THREE.Color('#d8b88c')
              : preset.id === 'urban_rubble'
                ? new THREE.Color('#c8c2ba')
                : preset.id === 'rust'
                  ? new THREE.Color('#b46b46')
                  : preset.id === 'stone'
                    ? new THREE.Color('#969ca0')
                    : preset.id === 'concrete'
                      ? new THREE.Color('#b8b4aa')
                      : preset.id === 'sand'
                        ? new THREE.Color('#d8c49e')
                        : preset.style === 'ghillie'
                          ? new THREE.Color('#e8e4d8')
                          : new THREE.Color(preset.primaryColor).lerp(new THREE.Color('#ffffff'), 0.25);

    const alphaMat = new THREE.MeshStandardMaterial({
      map: tuftTex,
      color: cardTint,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.9,
      emissive: new THREE.Color(preset.accentColor),
      emissiveIntensity: 0.14
    });

    const strandMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.84,
      side: THREE.DoubleSide
    });
    const strandGeo = createGhillieStrandGeometry();

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) g.remove(g.children[0]);
    };

    const populateZone = (
      parent: THREE.Group,
      cardCount: number,
      strandCount: number,
      rx: number,
      ry: number,
      rz: number,
      cy: number,
      cardSize: number,
      seedOffset: number
    ) => {
      // Layer 1: Alpha-cutout foliage/leaf cards breaking up silhouette
      for (let i = 0; i < cardCount; i++) {
        const a = (i / cardCount) * Math.PI * 2 + seedOffset * 1.37;
        const elev = ((i * 7 + seedOffset) % 5) / 5 - 0.5;
        const card = new THREE.Mesh(new THREE.PlaneGeometry(cardSize, cardSize * 0.94), alphaMat);
        card.position.set(Math.cos(a) * rx, cy + elev * ry, Math.sin(a) * rz);
        card.rotation.set(-0.6 + (i % 4) * 0.36, a + Math.PI * 0.5, (i % 2 === 0 ? 1 : -1) * 0.32);
        parent.add(card);
      }
      // Layer 2: Real 3D curved jute/grass/twig strands matching 3D ground grass blades!
      if (strandCount > 0) {
        const inst = new THREE.InstancedMesh(strandGeo, strandMat, strandCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < strandCount; i++) {
          const a = (i * 2.39996 + seedOffset) % (Math.PI * 2);
          const elev = ((i * 13 + seedOffset) % 10) / 10 - 0.5;
          dummy.position.set(Math.cos(a) * (rx * 0.98), cy + elev * ry, Math.sin(a) * (rz * 0.98));
          dummy.rotation.set(0.35 + (i % 5) * 0.16, a, (i % 3 - 1) * 0.28);
          const s = 0.72 + ((i * 17) % 10) * 0.065;
          dummy.scale.set(s, s * 1.12, s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          inst.setColorAt(i, palette[i % palette.length]);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        parent.add(inst);
      }
    };

    const ghillie = preset.style === 'ghillie';
    if (zone === 'head') {
      clearGroup(this.headTuftGroup);
      populateZone(this.headTuftGroup, ghillie ? 18 : 8, ghillie ? 38 : 14, 0.18, 0.25, 0.18, 0.15, ghillie ? 0.52 : 0.34, 1);
    } else if (zone === 'body') {
      clearGroup(this.bodyTuftGroup);
      populateZone(this.bodyTuftGroup, ghillie ? 28 : 12, ghillie ? 72 : 24, 0.26, 0.48, 0.2, 0.34, ghillie ? 0.64 : 0.42, 3);
    } else if (zone === 'hands') {
      clearGroup(this.leftHandTuft);
      clearGroup(this.rightHandTuft);
      populateZone(this.leftHandTuft, ghillie ? 6 : 3, ghillie ? 16 : 6, 0.065, 0.18, 0.065, -0.08, ghillie ? 0.38 : 0.26, 5);
      populateZone(this.rightHandTuft, ghillie ? 6 : 3, ghillie ? 16 : 6, 0.065, 0.18, 0.065, -0.08, ghillie ? 0.38 : 0.26, 7);
    } else if (zone === 'legs') {
      clearGroup(this.leftLegTuft);
      clearGroup(this.rightLegTuft);
      populateZone(this.leftLegTuft, ghillie ? 9 : 5, ghillie ? 24 : 8, 0.09, 0.32, 0.09, -0.22, ghillie ? 0.46 : 0.34, 9);
      populateZone(this.rightLegTuft, ghillie ? 9 : 5, ghillie ? 24 : 8, 0.09, 0.32, 0.09, -0.22, ghillie ? 0.46 : 0.34, 11);
    } else if (zone === 'feet') {
      clearGroup(this.leftFootTuft);
      clearGroup(this.rightFootTuft);
      populateZone(this.leftFootTuft, 5, 10, 0.08, 0.08, 0.09, -0.26, 0.28, 13);
      populateZone(this.rightFootTuft, 5, 10, 0.08, 0.08, 0.09, -0.26, 0.28, 17);
    }
  }

  alignToSlope(normal: Vec3, dt: number): void {
    const yaw = this.root.rotation.y;
    const localUp = new THREE.Vector3(normal.x, normal.y, normal.z).normalize();
    const invYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    localUp.applyQuaternion(invYaw);

    const targetTiltX = this.currentStance === 'prone' ? THREE.MathUtils.clamp(localUp.z * 0.9, -0.45, 0.45) : 0;
    const targetTiltZ = this.currentStance === 'prone' ? THREE.MathUtils.clamp(-localUp.x * 0.9, -0.45, 0.45) : 0;
    this.slopeGroup.rotation.x = THREE.MathUtils.lerp(this.slopeGroup.rotation.x, targetTiltX, Math.min(1, dt * 8));
    this.slopeGroup.rotation.z = THREE.MathUtils.lerp(this.slopeGroup.rotation.z, targetTiltZ, Math.min(1, dt * 8));
  }

  updateAnimation(
    dt: number,
    stance: Stance,
    moveSpeed: number,
    pitchRad: number,
    onLadder: boolean,
    boltProgress: number,
    alive: boolean,
    rollAngleRad = 0
  ): void {
    this.currentStance = stance;
    this.isAlive = alive;
    this.breathClock += dt * 1.45;
    this.rifle.update(dt, boltProgress);

    const targetBlend = stance === 'prone' ? 2 : stance === 'kneel' ? 1.38 : stance === 'crouch' ? 1 : 0;
    this.stanceBlend += (targetBlend - this.stanceBlend) * Math.min(1, dt * 9.0);

    if (!alive) {
      this.deadTilt = Math.min(1, this.deadTilt + dt * 3.5);
      this.bodyPivot.rotation.x = this.deadTilt * (-Math.PI * 0.48);
      this.bodyPivot.rotation.z = 0;
      this.bodyPivot.position.y = Math.max(0.14, 0.22 - this.deadTilt * 0.08);
      return;
    } else {
      this.deadTilt = 0;
    }

    if (moveSpeed > 0.2) {
      const rate = stance === 'prone' ? 4.4 : stance === 'kneel' ? 5.6 : stance === 'crouch' ? 6.6 : 9.0;
      this.walkCycle += dt * rate * Math.min(1.5, moveSpeed / 2.2);
    }
    const swing = Math.min(1, moveSpeed / 2.0) * Math.sin(this.walkCycle);
    const breath = Math.sin(this.breathClock) * 0.012;

    const crouchT = Math.min(1, this.stanceBlend);
    const kneelT = Math.max(0, Math.min(0.42, this.stanceBlend - 1)) / 0.42 * (stance === 'kneel' ? 1 : 0);
    const proneT = stance === 'kneel' ? 0 : Math.max(0, this.stanceBlend - 1);

    this.bodyPivot.rotation.x = proneT * (-Math.PI * 0.48) - kneelT * 0.08;
    this.bodyPivot.rotation.z = rollAngleRad;
    this.bodyPivot.position.y = -crouchT * 0.34 - kneelT * 0.16 + proneT * 0.56 + breath;
    this.bodyPivot.position.z = proneT * 0.56;

    this.headGroup.rotation.x = proneT * (Math.PI * 0.42) + THREE.MathUtils.clamp(pitchRad * 0.5, -0.5, 0.5);

    if (onLadder) {
      this.rifleMount.position.set(0, 0.34, 0.22);
      this.rifleMount.rotation.set(Math.PI * 0.48, 0.3, 0);
      this.leftArm.rotation.x = -2.2 + swing * 0.5;
      this.rightArm.rotation.x = -2.2 - swing * 0.5;
      this.leftForearm.rotation.x = -0.35;
      this.rightForearm.rotation.x = -0.35;
    } else {
      this.rifleMount.position.set(0.22, 0.42, -0.28);
      this.rifleMount.rotation.set(proneT * (Math.PI * 0.45) + pitchRad * 0.45, 0, 0);
      // Articulated elbow bend + low prone crawl!
      const boltArmLift = boltProgress > 0 && boltProgress < 1 ? Math.sin(boltProgress * Math.PI) * 0.45 : 0;
      this.leftArm.rotation.x = -0.62 + proneT * 0.95 + (proneT > 0.5 ? swing * 0.28 : 0);
      this.leftForearm.rotation.x = -0.55 - proneT * 0.25;
      this.rightArm.rotation.x = -0.55 + proneT * 0.88 - boltArmLift - (proneT > 0.5 ? swing * 0.28 : 0);
      this.rightForearm.rotation.x = -0.58 + boltArmLift * 0.5;
    }

    // Articulated knee bends for crouch, walk & low prone crawl!
    const legAmp = onLadder ? 0.5 : proneT > 0.5 ? 0.18 : 0.48;
    this.leftLeg.rotation.x = swing * legAmp - crouchT * 0.55 + proneT * 0.52;
    this.rightLeg.rotation.x = -swing * legAmp - crouchT * 0.42 + proneT * 0.52;
    this.leftShin.rotation.x = crouchT * 0.82 - proneT * 0.65 + Math.max(0, -swing) * 0.42;
    this.rightShin.rotation.x = crouchT * 0.72 - proneT * 0.65 + Math.max(0, swing) * 0.42;
  }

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
      (this.glareSprite.material as THREE.SpriteMaterial).opacity = intensity * 0.88;
      const dist = observerPos.distanceTo(this.tmpA);
      const scale = Math.max(0.45, Math.min(2.6, 0.4 + dist * 0.0075));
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
    if (this.currentStance === 'kneel') {
      return [
        { part: 'head', center: { x: p.x, y: p.y + 0.92, z: p.z }, radius: 0.24 },
        { part: 'torso', center: { x: p.x, y: p.y + 0.58, z: p.z }, radius: 0.34 },
        { part: 'limb', center: { x: p.x, y: p.y + 0.26, z: p.z }, radius: 0.3 }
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
    if (this.currentStance === 'kneel') {
      return out.set(this.root.position.x, this.root.position.y + 0.92, this.root.position.z);
    }
    if (this.currentStance === 'crouch') {
      return out.set(this.root.position.x, this.root.position.y + 1.14, this.root.position.z);
    }
    return out.set(this.root.position.x, this.root.position.y + 1.58, this.root.position.z);
  }
}

function createGhillieStrandGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    -0.022, 0.0, 0.0,
    0.022, 0.0, 0.0,
    -0.015, 0.14, 0.04,
    0.015, 0.14, 0.04,
    0.0, 0.28, 0.11
  ]);
  const normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createGlareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 244, 1)');
  grad.addColorStop(0.2, 'rgba(255, 242, 200, 0.88)');
  grad.addColorStop(0.5, 'rgba(255, 232, 168, 0.28)');
  grad.addColorStop(1, 'rgba(255, 224, 148, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,252,232,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 64); ctx.lineTo(120, 64);
  ctx.moveTo(64, 14); ctx.lineTo(64, 114);
  ctx.stroke();
  return new THREE.CanvasTexture(c);
}
