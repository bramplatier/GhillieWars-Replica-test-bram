import { CAMO_PRESETS, CAMO_ZONES } from '../core/ConfigData';
import { getBestCamoForSurface, makeUniformCamo } from '../physics/Concealment';
import type { CamoLoadout, CamoPresetId, CamoZone, SurfaceType } from '../types/game';

/**
 * Instant mid-match Quick Camo switcher (TAB or G) displaying underfoot surface,
 * live concealment %, 1-click "Match Surroundings" button, full-suit presets,
 * and per-zone (Head/Body/Hands/Legs/Feet) swatches.
 */
export class QuickCamoOverlay {
  private readonly el: HTMLDivElement;
  private visible = false;
  private activeZone: CamoZone | 'all' = 'all';

  constructor(
    container: HTMLElement,
    private readonly onApply: (loadout: CamoLoadout) => void,
    private readonly onClose: () => void
  ) {
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop';
    this.el.style.display = 'none';
    container.appendChild(this.el);
  }

  isVisible(): boolean {
    return this.visible;
  }

  open(loadout: CamoLoadout, underfootSurface: SurfaceType, concealPct: number): void {
    this.visible = true;
    this.el.style.display = 'flex';
    this.render(loadout, underfootSurface, concealPct);
  }

  close(): void {
    this.visible = false;
    this.el.style.display = 'none';
    this.onClose();
  }

  private render(loadout: CamoLoadout, surface: SurfaceType, concealPct: number): void {
    const recommended = getBestCamoForSurface(surface);
    this.el.innerHTML = `
      <div class="modal-box">
        <div class="panel-title">
          <span>Quick Camouflage</span>
          <span class="badge">UNDERFOOT: ${surface.replace('_', ' ').toUpperCase()} · ${concealPct}% MATCH</span>
        </div>
        <div style="display:flex;gap:10px;margin-bottom:14px;">
          <button class="menu-btn primary" id="qc-match-btn" style="width:auto;padding:10px 16px;">
            Match Surroundings (${recommended.replace('_', ' ')})
          </button>
          <button class="menu-btn" id="qc-close-btn" style="width:auto;padding:10px 16px;">Done [TAB]</button>
        </div>
        <div class="pill-row">
          <button class="pill ${this.activeZone === 'all' ? 'active' : ''}" data-zone="all">All Zones</button>
          ${CAMO_ZONES.map((z) => `<button class="pill ${this.activeZone === z.id ? 'active' : ''}" data-zone="${z.id}">${z.label}</button>`).join('')}
        </div>
        <div class="grid-3">
          ${CAMO_PRESETS.map((p) => {
            const selected =
              this.activeZone === 'all'
                ? loadout.body === p.id && loadout.head === p.id
                : loadout[this.activeZone] === p.id;
            return `
              <div class="card ${selected ? 'selected' : ''}" data-preset="${p.id}">
                <div style="display:flex;gap:10px;align-items:center;margin-bottom:4px;">
                  <div class="swatch" style="background:${p.swatch}"></div>
                  <h4>${p.name}</h4>
                </div>
                <p>${p.affinities[surface] >= 0.8 ? '★ Optimal match' : `Match: ${Math.round(p.affinities[surface] * 100)}%`}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    this.el.querySelector('#qc-match-btn')?.addEventListener('click', () => {
      const next = makeUniformCamo(recommended);
      this.onApply(next);
      this.render(next, surface, Math.max(concealPct, 88));
    });
    this.el.querySelector('#qc-close-btn')?.addEventListener('click', () => this.close());
    this.el.querySelectorAll('[data-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeZone = btn.getAttribute('data-zone') as CamoZone | 'all';
        this.render(loadout, surface, concealPct);
      });
    });
    this.el.querySelectorAll('[data-preset]').forEach((card) => {
      card.addEventListener('click', () => {
        const pid = card.getAttribute('data-preset') as CamoPresetId;
        const next: CamoLoadout =
          this.activeZone === 'all'
            ? makeUniformCamo(pid)
            : { ...loadout, [this.activeZone]: pid };
        this.onApply(next);
        this.render(next, surface, concealPct);
      });
    });
  }

  dispose(): void {
    this.el.remove();
  }
}
