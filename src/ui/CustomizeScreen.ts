import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import {
  ATTACHMENTS_CONFIG,
  CAMO_PRESETS,
  CAMO_ZONES,
  FIELD_GEAR_CONFIG,
  FINISHES_CONFIG,
  RIFLES_CONFIG
} from '../core/ConfigData';
import type { StorageManager } from '../core/StorageManager';
import { GhillieCharacter } from '../entities/GhillieCharacter';
import { makeUniformCamo } from '../physics/Concealment';
import type {
  AttachmentId,
  CamoPresetId,
  CamoZone,
  FieldGearId,
  FinishId,
  RifleId,
  Stance
} from '../types/game';

type StudioTab = 'camo' | 'rifles' | 'attachments' | 'finishes' | 'gear';

/**
 * Interactive 3D Customize Studio (drag to orbit, pose toggle, terrain backdrop preview)
 * matching Ghillie Wars 5.0.3 Customize UI!
 */
export class CustomizeScreen {
  readonly sceneGroup = new THREE.Group();
  private readonly character: GhillieCharacter;
  private readonly platformMesh: THREE.Mesh;
  private readonly el: HTMLDivElement;
  private activeTab: StudioTab = 'camo';
  private activeZone: CamoZone | 'all' = 'all';
  private pose: Stance = 'stand';
  private backdrop: 'forest' | 'meadow' | 'snow' | 'sand' | 'concrete' = 'forest';
  private orbitYaw = 0.5;
  private dragging = false;
  private lastX = 0;

  constructor(
    container: HTMLElement,
    private readonly assetLoader: AssetLoader,
    private readonly storage: StorageManager,
    private readonly onBack: () => void
  ) {
    this.character = new GhillieCharacter(assetLoader, storage.profile.camoLoadout);
    this.sceneGroup.add(this.character.root);

    const pGeo = new THREE.CylinderGeometry(2.6, 2.8, 0.25, 32);
    const pMat = new THREE.MeshStandardMaterial({
      map: assetLoader.cloneRepeated('terrain_forest.png', 2, 2),
      roughness: 0.94
    });
    this.platformMesh = new THREE.Mesh(pGeo, pMat);
    this.platformMesh.position.y = -0.125;
    this.platformMesh.receiveShadow = true;
    this.sceneGroup.add(this.platformMesh);
    this.syncCharacterFromProfile();
    this.sceneGroup.visible = false;

    this.el = document.createElement('div');
    this.el.className = 'studio-overlay';
    this.el.style.display = 'none';
    container.appendChild(this.el);

    window.addEventListener('pointerdown', (e) => {
      if (this.el.style.display === 'grid' && e.clientX < window.innerWidth - 440) {
        this.dragging = true;
        this.lastX = e.clientX;
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.dragging) {
        this.orbitYaw += (e.clientX - this.lastX) * 0.012;
        this.lastX = e.clientX;
      }
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
  }

  open(): void {
    this.sceneGroup.visible = true;
    this.el.style.display = 'grid';
    this.syncCharacterFromProfile();
    this.render();
  }

  close(): void {
    this.sceneGroup.visible = false;
    this.el.style.display = 'none';
  }

  isOpen(): boolean {
    return this.el.style.display === 'grid';
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.isOpen()) return;
    if (!this.dragging) this.orbitYaw += dt * 0.22;
    this.character.root.rotation.y = this.orbitYaw;
    this.character.updateAnimation(dt, this.pose, 0, 0, false, 0, true);
    const camY = this.pose === 'prone' ? 0.95 : this.pose === 'crouch' ? 1.35 : 1.55;
    const camDist = this.pose === 'prone' ? 3.2 : 3.7;
    camera.position.set(0.6, camY, camDist);
    camera.lookAt(0.45, this.pose === 'prone' ? 0.28 : 0.85, 0);
    camera.fov = 48;
    camera.updateProjectionMatrix();
  }

  private syncCharacterFromProfile(): void {
    const p = this.storage.profile;
    this.character.applyCamoLoadout(p.camoLoadout);
    this.character.configureRifle(
      p.selectedRifle,
      p.selectedAttachments,
      p.selectedFinish,
      p.selectedFieldGear.includes('honeycomb_cover')
    );
    const texMap: Record<typeof this.backdrop, string> = {
      forest: 'terrain_forest.png',
      meadow: 'terrain_meadow.png',
      snow: 'terrain_snow.png',
      sand: 'terrain_sand.png',
      concrete: 'terrain_concrete.png'
    };
    const mat = this.platformMesh.material as THREE.MeshStandardMaterial;
    mat.map = this.assetLoader.cloneRepeated(texMap[this.backdrop], 2, 2);
    mat.normalMap = this.assetLoader.cloneRepeated(texMap[this.backdrop].replace(/\.png$/, '_n.png'), 2, 2);
    mat.normalScale.set(1.2, 1.2);
    mat.needsUpdate = true;
  }

  private render(): void {
    const p = this.storage.profile;
    const unlockAll = p.settings.sandboxUnlockAll;

    this.el.innerHTML = `
      <div class="studio-stage-controls">
        <div style="display:flex;gap:10px;align-items:center;">
          <button class="menu-btn" id="st-back" style="width:auto;padding:10px 18px;">← Back</button>
          <div class="badge">DRAG TO ROTATE · LVL ${p.level}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div class="pill-row" style="margin:0;">
            ${(['stand', 'crouch', 'prone'] as Stance[])
              .map((st) => `<button class="pill ${this.pose === st ? 'active' : ''}" data-pose="${st}">${st}</button>`)
              .join('')}
          </div>
          <div class="pill-row" style="margin:0;">
            ${(['forest', 'meadow', 'snow', 'sand', 'concrete'] as const)
              .map((bg) => `<button class="pill ${this.backdrop === bg ? 'active' : ''}" data-bg="${bg}">${bg}</button>`)
              .join('')}
          </div>
        </div>
      </div>
      <div class="studio-drawer">
        <div class="panel-title" style="margin-bottom:4px;"><span>Customize Studio</span></div>
        <div class="pill-row">
          <button class="pill ${this.activeTab === 'camo' ? 'active' : ''}" data-tab="camo">5-Zone Camo</button>
          <button class="pill ${this.activeTab === 'rifles' ? 'active' : ''}" data-tab="rifles">Rifles</button>
          <button class="pill ${this.activeTab === 'attachments' ? 'active' : ''}" data-tab="attachments">Attachments</button>
          <button class="pill ${this.activeTab === 'finishes' ? 'active' : ''}" data-tab="finishes">Finishes</button>
          <button class="pill ${this.activeTab === 'gear' ? 'active' : ''}" data-tab="gear">Field Gear</button>
        </div>
        ${this.renderTabContent(unlockAll)}
      </div>
    `;

    this.el.querySelector('#st-back')?.addEventListener('click', () => {
      this.close();
      this.onBack();
    });
    this.el.querySelectorAll('[data-pose]').forEach((b) =>
      b.addEventListener('click', () => {
        this.pose = b.getAttribute('data-pose') as Stance;
        this.render();
      })
    );
    this.el.querySelectorAll('[data-bg]').forEach((b) =>
      b.addEventListener('click', () => {
        this.backdrop = b.getAttribute('data-bg') as typeof this.backdrop;
        this.syncCharacterFromProfile();
        this.render();
      })
    );
    this.el.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.activeTab = b.getAttribute('data-tab') as StudioTab;
        this.render();
      })
    );
    this.bindTabEvents();
  }

  private renderTabContent(unlockAll: boolean): string {
    const p = this.storage.profile;
    if (this.activeTab === 'camo') {
      return `
        <div class="pill-row">
          <button class="pill ${this.activeZone === 'all' ? 'active' : ''}" data-zone="all">All Zones</button>
          ${CAMO_ZONES.map((z) => `<button class="pill ${this.activeZone === z.id ? 'active' : ''}" data-zone="${z.id}">${z.label}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${CAMO_PRESETS.map((c) => {
            const sel =
              this.activeZone === 'all'
                ? p.camoLoadout.body === c.id && p.camoLoadout.head === c.id
                : p.camoLoadout[this.activeZone] === c.id;
            return `<div class="card ${sel ? 'selected' : ''}" data-camo="${c.id}">
              <div style="display:flex;gap:10px;align-items:center;">
                <div class="swatch" style="background:${c.swatch}"></div>
                <div><h4>${c.name}</h4><p>${c.description}</p></div>
              </div>
            </div>`;
          }).join('')}
        </div>
      `;
    }
    if (this.activeTab === 'rifles') {
      return RIFLES_CONFIG.map((r) => {
        const unlocked = unlockAll || p.level >= r.unlockLevel;
        return `<div class="card ${p.selectedRifle === r.id ? 'selected' : ''}" style="opacity:${unlocked ? 1 : 0.5}" data-rifle="${unlocked ? r.id : ''}">
          <h4>${r.name} <span class="badge">${unlocked ? r.action.toUpperCase() : `LVL ${r.unlockLevel}`}</span></h4>
          <p>${r.description}</p>
          <p style="margin-top:4px;color:var(--khaki);font-family:var(--mono);">VEL ${r.muzzleVelocity} m/s · MAG ${r.magSize} · HEAD ${r.headDamage}</p>
        </div>`;
      }).join('');
    }
    if (this.activeTab === 'attachments') {
      return ATTACHMENTS_CONFIG.map((a) => {
        const unlocked = unlockAll || p.level >= a.unlockLevel;
        const eq = p.selectedAttachments.includes(a.id);
        return `<div class="card ${eq ? 'selected' : ''}" style="opacity:${unlocked ? 1 : 0.5}" data-att="${unlocked ? a.id : ''}">
          <h4>${eq ? '✓ ' : ''}${a.name} <span class="badge">${unlocked ? a.slot : `LVL ${a.unlockLevel}`}</span></h4>
          <p>${a.desc}</p>
        </div>`;
      }).join('');
    }
    if (this.activeTab === 'finishes') {
      return FINISHES_CONFIG.map((f) => {
        const sel = p.selectedFinish === f.id;
        return `<div class="card ${sel ? 'selected' : ''}" data-finish="${f.id}">
          <div style="display:flex;gap:10px;align-items:center;">
            <div class="swatch" style="background:${f.swatch}"></div>
            <div><h4>${f.name}</h4><p>Rifle Finish (Cosmetic)</p></div>
          </div>
        </div>`;
      }).join('');
    }
    return FIELD_GEAR_CONFIG.map((g) => {
      const unlocked = unlockAll || p.level >= g.unlockLevel;
      const eq = p.selectedFieldGear.includes(g.id);
      return `<div class="card ${eq ? 'selected' : ''}" style="opacity:${unlocked ? 1 : 0.5}" data-gear="${unlocked ? g.id : ''}">
        <h4>${eq ? '✓ ' : ''}${g.name} <span class="badge">${unlocked ? g.slot : `LVL ${g.unlockLevel}`}</span></h4>
        <p>${g.desc}</p>
      </div>`;
    }).join('');
  }

  private bindTabEvents(): void {
    const p = this.storage.profile;
    this.el.querySelectorAll('[data-zone]').forEach((b) =>
      b.addEventListener('click', () => {
        this.activeZone = b.getAttribute('data-zone') as CamoZone | 'all';
        this.render();
      })
    );
    this.el.querySelectorAll('[data-camo]').forEach((c) =>
      c.addEventListener('click', () => {
        const cid = c.getAttribute('data-camo') as CamoPresetId;
        p.camoLoadout = this.activeZone === 'all' ? makeUniformCamo(cid) : { ...p.camoLoadout, [this.activeZone]: cid };
        this.storage.save();
        this.syncCharacterFromProfile();
        this.render();
      })
    );
    this.el.querySelectorAll('[data-rifle]').forEach((c) =>
      c.addEventListener('click', () => {
        const rid = c.getAttribute('data-rifle') as RifleId;
        if (!rid) return;
        p.selectedRifle = rid;
        this.storage.save();
        this.syncCharacterFromProfile();
        this.render();
      })
    );
    this.el.querySelectorAll('[data-att]').forEach((c) =>
      c.addEventListener('click', () => {
        const aid = c.getAttribute('data-att') as AttachmentId;
        if (!aid) return;
        if (p.selectedAttachments.includes(aid)) {
          p.selectedAttachments = p.selectedAttachments.filter((x) => x !== aid);
        } else {
          // Barrel slot mutual exclusion (Muzzle Brake vs Suppressor)
          const cfg = ATTACHMENTS_CONFIG.find((x) => x.id === aid);
          if (cfg?.slot === 'barrel') {
            p.selectedAttachments = p.selectedAttachments.filter((x) => x !== 'muzzle_brake' && x !== 'suppressor');
          }
          p.selectedAttachments.push(aid);
        }
        this.storage.save();
        this.syncCharacterFromProfile();
        this.render();
      })
    );
    this.el.querySelectorAll('[data-finish]').forEach((c) =>
      c.addEventListener('click', () => {
        p.selectedFinish = c.getAttribute('data-finish') as FinishId;
        this.storage.save();
        this.syncCharacterFromProfile();
        this.render();
      })
    );
    this.el.querySelectorAll('[data-gear]').forEach((c) =>
      c.addEventListener('click', () => {
        const gid = c.getAttribute('data-gear') as FieldGearId;
        if (!gid) return;
        if (p.selectedFieldGear.includes(gid)) {
          p.selectedFieldGear = p.selectedFieldGear.filter((x) => x !== gid);
        } else {
          p.selectedFieldGear.push(gid);
        }
        this.storage.save();
        this.syncCharacterFromProfile();
        this.render();
      })
    );
  }

  dispose(): void {
    this.el.remove();
  }
}
