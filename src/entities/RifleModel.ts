import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { getFinishConfig, getRifleConfig } from '../core/ConfigData';
import type { AttachmentId, FinishId, RifleId } from '../types/game';

/**
 * Detailed 3D sniper rifle builder supporting all 4 authentic Ghillie Wars rifles
 * (M24, M40A3, VZ54, VSS), dynamic finishes, attachments (Foliage Wrap, Suppressor,
 * Muzzle Brake, Bipod, Extended Mag, Honeycomb Scope Cover), animated bolt handle,
 * and muzzle flash / scope glare anchor positions.
 */
export class RifleModel {
  readonly group = new THREE.Group();
  readonly muzzleAnchor = new THREE.Object3D();
  readonly scopeGlareAnchor = new THREE.Object3D();
  readonly muzzleFlashLight = new THREE.PointLight('#ffbd69', 0, 12);
  private readonly muzzleFlashMesh: THREE.Mesh;
  private boltHandle: THREE.Mesh | null = null;
  private flashTimer = 0;

  constructor(private readonly assetLoader: AssetLoader) {
    const flashGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffd98a',
      transparent: true,
      opacity: 0.9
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
    wrapTint = '#a99e70'
  ): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }

    const cfg = getRifleConfig(rifleId);
    const finish = getFinishConfig(finishId);
    const stockColor = finishId === 'standard' ? cfg.stockColor : finish.color;
    const stockMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stockColor),
      roughness: finishId === 'champion_gold' ? 0.32 : 0.72,
      metalness: finishId === 'champion_gold' ? 0.78 : finishId === 'electric_blue' ? 0.25 : 0.08
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.metalColor),
      roughness: 0.42,
      metalness: 0.72
    });

    const barrelLen = cfg.length * 0.56;
    const stockLen = cfg.length * 0.42;

    // Stock & forend extending along -Z (forward)
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.092, stockLen), stockMat);
    stock.position.set(0, -0.02, stockLen * 0.26);
    stock.castShadow = true;
    this.group.add(stock);

    // Buttstock rear cheekpiece
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.135, 0.24), stockMat);
    butt.position.set(0, -0.038, stockLen * 0.78);
    butt.castShadow = true;
    this.group.add(butt);

    // Receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.24), metalMat);
    receiver.position.set(0, 0.028, 0.02);
    this.group.add(receiver);

    // Pistol grip
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.11, 0.06), stockMat);
    grip.position.set(0, -0.085, 0.18);
    grip.rotation.x = 0.28;
    this.group.add(grip);

    // Magazine
    const extMag = attachments.includes('ext_mag') || rifleId === 'vss';
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, extMag ? 0.14 : 0.07, rifleId === 'vss' ? 0.085 : 0.075),
      metalMat
    );
    mag.position.set(0, extMag ? -0.075 : -0.045, -0.02);
    this.group.add(mag);

    // Heavy barrel
    const barrelRadius = cfg.integratedSuppressor ? 0.024 : 0.015;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(barrelRadius * 0.88, barrelRadius, barrelLen, 10),
      metalMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.036, -barrelLen * 0.5 - 0.08);
    barrel.castShadow = true;
    this.group.add(barrel);

    // Animated bolt handle
    this.boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), metalMat);
    this.boltHandle.rotation.z = Math.PI / 2;
    this.boltHandle.position.set(0.042, 0.035, 0.07);
    this.group.add(this.boltHandle);

    // Scope rings + optic tube
    const scopeLen = rifleId === 'vss' ? 0.24 : 0.31;
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.021, scopeLen, 12), metalMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.094, 0.01);
    this.group.add(scope);

    // Honeycomb scope cover mesh cap
    if (hasHoneycombCover) {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.027, 0.027, 0.032, 12),
        new THREE.MeshStandardMaterial({ color: '#1b1d1b', roughness: 0.9 })
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.set(0, 0.094, -scopeLen * 0.5 - 0.005);
      this.group.add(cap);
    }

    // Scope glare anchor at front lens
    this.scopeGlareAnchor.position.set(0, 0.094, -scopeLen * 0.5 - 0.025);
    this.group.add(this.scopeGlareAnchor);

    // Barrel attachments
    let muzzleZ = -barrelLen - 0.08;
    if (attachments.includes('suppressor') && !cfg.integratedSuppressor) {
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 12), metalMat);
      sup.rotation.x = Math.PI / 2;
      sup.position.set(0, 0.036, muzzleZ - 0.1);
      this.group.add(sup);
      muzzleZ -= 0.21;
    } else if (attachments.includes('muzzle_brake')) {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.075), metalMat);
      brake.position.set(0, 0.036, muzzleZ - 0.03);
      this.group.add(brake);
      muzzleZ -= 0.065;
    }

    // Field Bipod legs
    if (attachments.includes('field_bipod')) {
      const legGeo = new THREE.CylinderGeometry(0.008, 0.006, 0.24, 6);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, metalMat);
        leg.position.set(side * 0.04, -0.09, -barrelLen * 0.62);
        leg.rotation.z = side * 0.28;
        leg.rotation.x = 0.2;
        this.group.add(leg);
      }
    }

    // Cosmetic Foliage Wrap ghillie strips around barrel & scope!
    if (attachments.includes('foliage_wrap')) {
      const wrapTex = this.assetLoader.getTexture(wrapTuftTexture);
      const wrapMat = new THREE.MeshStandardMaterial({
        map: wrapTex,
        alphaTest: 0.32,
        side: THREE.DoubleSide,
        color: new THREE.Color(wrapTint),
        roughness: 0.95
      });
      for (let i = 0; i < 6; i++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), wrapMat);
        card.position.set((i % 2 === 0 ? 1 : -1) * 0.015, 0.065, -0.08 - i * 0.09);
        card.rotation.set(0.4, (i * 1.1) % Math.PI, 0.3);
        this.group.add(card);
      }
    }

    this.muzzleAnchor.position.set(0, 0.036, muzzleZ - 0.02);
    this.muzzleFlashMesh.position.copy(this.muzzleAnchor.position);
    this.muzzleFlashLight.position.copy(this.muzzleAnchor.position);
    this.group.add(this.muzzleAnchor);
    this.group.add(this.muzzleFlashMesh);
    this.group.add(this.muzzleFlashLight);
  }

  triggerMuzzleFlash(suppressed: boolean): void {
    this.flashTimer = suppressed ? 0.04 : 0.09;
    this.muzzleFlashMesh.visible = !suppressed;
    this.muzzleFlashMesh.scale.setScalar(0.8 + Math.random() * 0.6);
    this.muzzleFlashLight.intensity = suppressed ? 0.4 : 4.5;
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
      // Smooth bolt lift -> pull -> push -> lock animation
      if (boltProgress > 0 && boltProgress < 1) {
        const lift = Math.sin(boltProgress * Math.PI) * 0.8;
        const pull = Math.sin(boltProgress * Math.PI) * 0.085;
        this.boltHandle.rotation.x = lift;
        this.boltHandle.position.z = 0.07 + pull;
      } else {
        this.boltHandle.rotation.x = 0;
        this.boltHandle.position.z = 0.07;
      }
    }
  }
}
