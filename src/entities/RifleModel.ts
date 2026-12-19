import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { getFinishConfig, getRifleConfig } from '../core/ConfigData';
import type { AttachmentId, FinishId, RifleId } from '../types/game';

/**
 * High-Detail PBR Tactical Sniper Rifle Builder:
 *  - Sculpted tactical stock with ergonomic cheek riser & recoil pad
 *  - Fluted heavy barrel, receiver, Picatinny rail, dual scope rings
 *  - Elevation & windage adjustment turrets
 *  - Reflective coated optical glass objective lens (driven by PMREM scene.environment IBL!)
 *  - Dynamic attachments (Foliage Wrap matching body camo, Suppressor, Muzzle Brake, Bipod, Mag, Honeycomb Cover)
 *  - Animated bolt handle + spinning brass shell casing ejection particle
 */
export class RifleModel {
  readonly group = new THREE.Group();
  readonly muzzleAnchor = new THREE.Object3D();
  readonly scopeGlareAnchor = new THREE.Object3D();
  readonly muzzleFlashLight = new THREE.PointLight('#ffcb7a', 0, 14);
  private readonly muzzleFlashMesh: THREE.Mesh;
  private boltHandle: THREE.Mesh | null = null;
  private flashTimer = 0;
  private readonly casings: { mesh: THREE.Mesh; vel: THREE.Vector3; rot: THREE.Vector3; life: number }[] = [];

  constructor(private readonly assetLoader: AssetLoader) {
    const flashGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffdf92',
      transparent: true,
      opacity: 0.92
    });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.visible = false;
    this.build('m24', ['foliage_wrap'], 'standard', false);
  }

  build(
    rifleId: RifleId,
    attachments: AttachmentId[],
    finishId: FinishId,
    hasHoneycombCover: boolean,
    wrapTuftTexture = 'dry_grass_tuft.png',
    wrapTint = '#b8ae84'
  ): void {
    while (this.group.children.length > 0) this.group.remove(this.group.children[0]);

    const cfg = getRifleConfig(rifleId);
    const finish = getFinishConfig(finishId);
    const stockColor = finishId === 'standard' ? cfg.stockColor : finish.color;

    const stockMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stockColor),
      roughness: finishId === 'champion_gold' ? 0.28 : 0.68,
      metalness: finishId === 'champion_gold' ? 0.85 : finishId === 'electric_blue' ? 0.3 : 0.12
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.metalColor),
      roughness: 0.34,
      metalness: 0.82
    });
    const rubberMat = new THREE.MeshStandardMaterial({ color: '#1b1d1b', roughness: 0.94, metalness: 0.04 });
    // Coated optical glass lens (catches real sky reflection via PMREM IBL!)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#203b4a',
      roughness: 0.04,
      metalness: 0.15,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04
    });

    const barrelLen = cfg.length * 0.56;
    const stockLen = cfg.length * 0.44;

    // Sculpted tactical forend + chassis
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.072, stockLen * 0.92), stockMat);
    forend.position.set(0, -0.018, stockLen * 0.12);
    forend.castShadow = true;
    this.group.add(forend);

    // Buttstock + adjustable cheek riser + rubber recoil pad
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.118, 0.24), stockMat);
    butt.position.set(0, -0.032, stockLen * 0.72);
    butt.castShadow = true;
    this.group.add(butt);

    const cheek = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.14, 10), rubberMat);
    cheek.rotation.x = Math.PI / 2;
    cheek.position.set(0, 0.028, stockLen * 0.68);
    this.group.add(cheek);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.125, 0.022), rubberMat);
    pad.position.set(0, -0.032, stockLen * 0.72 + 0.128);
    this.group.add(pad);

    // Receiver + Picatinny top rail
    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.24, 12), metalMat);
    receiver.rotation.x = Math.PI / 2;
    receiver.position.set(0, 0.03, 0.02);
    this.group.add(receiver);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.22), metalMat);
    rail.position.set(0, 0.058, 0.02);
    this.group.add(rail);

    // Ergonomic pistol grip
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.075, 4, 8), rubberMat);
    grip.position.set(0, -0.082, 0.16);
    grip.rotation.x = 0.28;
    this.group.add(grip);

    // Magazine
    const extMag = attachments.includes('ext_mag') || rifleId === 'vss';
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.038, extMag ? 0.14 : 0.068, rifleId === 'vss' ? 0.082 : 0.072),
      metalMat
    );
    mag.position.set(0, extMag ? -0.075 : -0.044, -0.02);
    this.group.add(mag);

    // Heavy fluted barrel
    const barrelR = cfg.integratedSuppressor ? 0.025 : 0.015;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(barrelR * 0.86, barrelR, barrelLen, 12),
      metalMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.036, -barrelLen * 0.5 - 0.08);
    barrel.castShadow = true;
    this.group.add(barrel);

    // Animated bolt handle + round knob
    this.boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.072, 6), metalMat);
    this.boltHandle.rotation.z = Math.PI / 2;
    this.boltHandle.position.set(0.04, 0.036, 0.06);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), rubberMat);
    knob.position.set(0.036, 0, 0);
    this.boltHandle.add(knob);
    this.group.add(this.boltHandle);

    // Scope tube + dual rings + elevation/windage turrets + reflective glass lens
    const scopeLen = rifleId === 'vss' ? 0.24 : 0.32;
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, scopeLen, 14), metalMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.095, 0.01);
    this.group.add(scopeTube);

    const objBell = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.021, 0.095, 16), metalMat);
    objBell.rotation.x = Math.PI / 2;
    objBell.position.set(0, 0.095, -scopeLen * 0.5 + 0.025);
    this.group.add(objBell);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), glassMat);
    lens.position.set(0, 0.095, -scopeLen * 0.5 - 0.024);
    lens.rotation.y = Math.PI;
    this.group.add(lens);

    // Dual scope rings
    for (const rz of [-0.055, 0.075]) {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.046, 0.022), metalMat);
      ring.position.set(0, 0.078, rz);
      this.group.add(ring);
    }

    // Turrets (elevation top + windage right)
    const elevTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 12), metalMat);
    elevTurret.position.set(0, 0.122, 0.01);
    const windTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.026, 12), metalMat);
    windTurret.rotation.z = Math.PI / 2;
    windTurret.position.set(0.028, 0.095, 0.01);
    this.group.add(elevTurret, windTurret);

    if (hasHoneycombCover) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.028, 14), rubberMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(0, 0.095, -scopeLen * 0.5 - 0.03);
      this.group.add(cap);
    }

    this.scopeGlareAnchor.position.set(0, 0.095, -scopeLen * 0.5 - 0.04);
    this.group.add(this.scopeGlareAnchor);

    // Barrel attachments
    let muzzleZ = -barrelLen - 0.08;
    if (attachments.includes('suppressor') && !cfg.integratedSuppressor) {
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14), metalMat);
      sup.rotation.x = Math.PI / 2;
      sup.position.set(0, 0.036, muzzleZ - 0.11);
      this.group.add(sup);
      muzzleZ -= 0.22;
    } else if (attachments.includes('muzzle_brake')) {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.036, 0.075), metalMat);
      brake.position.set(0, 0.036, muzzleZ - 0.03);
      this.group.add(brake);
      muzzleZ -= 0.065;
    }

    // Deployable bipod legs
    if (attachments.includes('field_bipod')) {
      const legGeo = new THREE.CylinderGeometry(0.008, 0.006, 0.26, 8);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, metalMat);
        leg.position.set(side * 0.045, -0.1, -barrelLen * 0.62);
        leg.rotation.z = side * 0.28;
        leg.rotation.x = 0.2;
        this.group.add(leg);
      }
    }

    // Dynamic camo-matched Foliage Wrap strips around barrel & optic
    if (attachments.includes('foliage_wrap')) {
      const wrapTex = this.assetLoader.getTexture(wrapTuftTexture);
      const wrapMat = new THREE.MeshStandardMaterial({
        map: wrapTex,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
        color: new THREE.Color(wrapTint),
        roughness: 0.94
      });
      for (let i = 0; i < 9; i++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.2), wrapMat);
        card.position.set((i % 2 === 0 ? 1 : -1) * 0.014, 0.072, -0.05 - i * 0.075);
        card.rotation.set(0.35 + (i % 3) * 0.2, (i * 1.15) % Math.PI, 0.25);
        this.group.add(card);
      }
    }

    this.muzzleAnchor.position.set(0, 0.036, muzzleZ - 0.02);
    this.muzzleFlashMesh.position.copy(this.muzzleAnchor.position);
    this.muzzleFlashLight.position.copy(this.muzzleAnchor.position);
    this.group.add(this.muzzleAnchor, this.muzzleFlashMesh, this.muzzleFlashLight);
  }

  triggerMuzzleFlash(suppressed: boolean): void {
    this.flashTimer = suppressed ? 0.04 : 0.095;
    this.muzzleFlashMesh.visible = !suppressed;
    this.muzzleFlashMesh.scale.setScalar(0.85 + Math.random() * 0.55);
    this.muzzleFlashLight.intensity = suppressed ? 0.45 : 5.2;

    // Eject spinning brass casing
    const casing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.042, 6),
      new THREE.MeshStandardMaterial({ color: '#d4a644', metalness: 0.9, roughness: 0.25 })
    );
    casing.position.set(0.055, 0.045, 0.04);
    this.group.add(casing);
    this.casings.push({
      mesh: casing,
      vel: new THREE.Vector3(1.1 + Math.random() * 0.4, 1.35 + Math.random() * 0.35, 0.2 + (Math.random() - 0.5) * 0.3),
      rot: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14),
      life: 0.75
    });
  }

  update(dt: number, boltProgress: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
        this.muzzleFlashLight.intensity = 0;
      }
    }
    if (this.boltHandle) {
      if (boltProgress > 0 && boltProgress < 1) {
        this.boltHandle.rotation.x = Math.sin(boltProgress * Math.PI) * 0.85;
        this.boltHandle.position.z = 0.06 + Math.sin(boltProgress * Math.PI) * 0.09;
      } else {
        this.boltHandle.rotation.x = 0;
        this.boltHandle.position.z = 0.06;
      }
    }

    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rot.x * dt;
      c.mesh.rotation.y += c.rot.y * dt;
      if (c.life <= 0) {
        this.group.remove(c.mesh);
        this.casings.splice(i, 1);
      }
    }
  }
}
