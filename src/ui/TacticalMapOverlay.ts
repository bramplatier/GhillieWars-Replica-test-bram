import type { MatchManager } from '../modes/MatchManager';

/**
 * Full-screen M-key Tactical 100m Grid Map with:
 *  - High-resolution top-down terrain contour render
 *  - 100m coordinate grid lines (A1–F6)
 *  - Current & Next Battle Royale shrinking circles
 *  - Cyan player facing arrow + CTF flags + Deathmatch UAV red blips
 *  - Click-to-measure distance & bearing tool!
 */
export class TacticalMapOverlay {
  private readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement | null = null;
  private measureTarget: { x: number; z: number } | null = null;
  private visible = false;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop';
    this.el.style.display = 'none';
    container.appendChild(this.el);
  }

  isVisible(): boolean {
    return this.visible;
  }

  toggle(match: MatchManager): void {
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'flex' : 'none';
    if (this.visible) {
      this.measureTarget = null;
      this.buildShell(match);
      this.draw(match);
    }
  }

  hide(): void {
    this.visible = false;
    this.el.style.display = 'none';
  }

  private buildShell(match: MatchManager): void {
    this.el.innerHTML = `
      <div class="modal-box" style="width:min(640px, 92vw);">
        <div class="panel-title">
          <span>${match.mapConfig.name} · 100m Grid Map</span>
          <span class="badge">CLICK TO MEASURE · [M/ESC] CLOSE</span>
        </div>
        <div class="map-canvas-wrap">
          <canvas id="tactical-map-canvas" width="512" height="512"></canvas>
        </div>
        <div id="map-measure-readout" style="margin-top:10px;font-family:var(--mono);font-size:12px;color:var(--khaki);text-align:center;">
          Click any location on the map to measure distance and bearing from your position.
        </div>
      </div>
    `;
    this.canvas = this.el.querySelector('#tactical-map-canvas');
    this.canvas?.addEventListener('click', (e) => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const u = (e.clientX - rect.left) / rect.width;
      const v = (e.clientY - rect.top) / rect.height;
      const span = match.mapConfig.id === 'shooting_range' ? 1800 : match.mapConfig.size;
      const zOff = match.mapConfig.id === 'shooting_range' ? -800 : 0;
      this.measureTarget = {
        x: (u - 0.5) * span,
        z: zOff + (v - 0.5) * span
      };
      this.draw(match);
    });
  }

  draw(match: MatchManager): void {
    if (!this.visible || !this.canvas) return;
    const ctx = this.canvas.getContext('2d')!;
    const S = 512;
    const span = match.mapConfig.id === 'shooting_range' ? 1800 : match.mapConfig.size;
    const zOff = match.mapConfig.id === 'shooting_range' ? -800 : 0;

    const toPx = (wx: number, wz: number) => ({
      x: ((wx / span) + 0.5) * S,
      y: (((wz - zOff) / span) + 0.5) * S
    });

    ctx.drawImage(match.topDownCanvas, 0, 0, S, S);

    // 100m Grid lines + A1..F6 coordinates
    const stepWorld = match.mapConfig.id === 'shooting_range' ? 300 : 100;
    const count = Math.round(span / stepWorld);
    ctx.strokeStyle = 'rgba(234, 231, 220, 0.25)';
    ctx.lineWidth = 1;
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(234, 231, 220, 0.65)';
    for (let i = 0; i <= count; i++) {
      const p = (i / count) * S;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
      if (i < count) {
        ctx.fillText(String.fromCharCode(65 + i), p + 18, 13);
        ctx.fillText(String(i + 1), 4, p + 26);
      }
    }

    // Current & next shrinking Battle Royale zone circles
    if (match.zone.active) {
      const c = toPx(match.zone.centerX, match.zone.centerZ);
      ctx.strokeStyle = 'rgba(217, 78, 52, 0.92)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, (match.zone.currentRadius / span) * S, 0, Math.PI * 2);
      ctx.stroke();

      const nc = toPx(match.zone.nextCenterX, match.zone.nextCenterZ);
      ctx.strokeStyle = 'rgba(234, 231, 220, 0.65)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(nc.x, nc.y, (match.zone.targetRadius / span) * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // UAV Sweep red returns (patch 4.3.11!)
    if (match.uavActive) {
      ctx.fillStyle = '#e04631';
      for (const b of match.uavBlips) {
        const bp = toPx(b.x, b.z);
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player cyan directional arrow
    const pp = toPx(match.player.position.x, match.player.position.z);
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate(match.player.yaw);
    ctx.fillStyle = '#57c4e5';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Measure line & distance readout
    const readout = this.el.querySelector('#map-measure-readout');
    if (this.measureTarget && readout) {
      const mp = toPx(this.measureTarget.x, this.measureTarget.z);
      ctx.strokeStyle = '#c3b27e';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pp.x, pp.y);
      ctx.lineTo(mp.x, mp.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#c3b27e';
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      const dx = this.measureTarget.x - match.player.position.x;
      const dz = this.measureTarget.z - match.player.position.z;
      const dist = Math.round(Math.hypot(dx, dz));
      const brg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
      readout.textContent = `RANGE: ${dist} m · BEARING: ${String(Math.round(brg)).padStart(3, '0')}° · Recommended Zero: ${Math.min(1000, Math.max(100, Math.round(dist / 100) * 100))}m`;
    }
  }

  dispose(): void {
    this.el.remove();
  }
}
