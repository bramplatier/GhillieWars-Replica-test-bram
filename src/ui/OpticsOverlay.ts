import { predictDropMeters } from '../physics/Ballistics';
import { getRifleConfig } from '../core/ConfigData';
import type { HudSnapshot, ReticleStyle } from '../types/game';

/**
 * Full-resolution Canvas2D Optical Renderer for:
 *  - Sniper Scope (mil-dot / BDC / NVG illuminated reticle, calibrated bullet-drop ticks,
 *    zeroing distance, zoom readout, wind vector, breath-hold indicator & outer scope housing)
 *  - Rangefinder Binoculars (dual overlapping ocular mask, laser box, exact meter range,
 *    compass bearing, elevation angle, Ground Camo Match Advisor & NO GLARE badge)
 *  - Night Vision (green phosphor scanlines & soft vignette when active)
 */
export class OpticsOverlay {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  private resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  render(snap: HudSnapshot, reticleStyle: ReticleStyle): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // Night Vision phosphor wash (even outside scope!)
    if (snap.nvgActive) {
      ctx.save();
      ctx.fillStyle = 'rgba(20, 120, 48, 0.22)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0, 20, 8, 0.14)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, Math.max(w, h) * 0.65);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,12,4,0.68)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (snap.opticMode === 'scope') {
      this.drawScope(snap, reticleStyle, w, h);
    } else if (snap.opticMode === 'binoculars') {
      this.drawBinoculars(snap, w, h);
    }
  }

  private drawScope(snap: HudSnapshot, style: ReticleStyle, w: number, h: number): void {
    const ctx = this.ctx;
    const cx = w / 2 + Math.max(-18, Math.min(18, snap.swayOffsetX * 3200));
    const cy = h / 2 + Math.max(-18, Math.min(18, snap.swayOffsetY * 3200));
    const radius = Math.min(w, h) * 0.44;

    // Outer matte black scope housing with subtle eye-box shadow parallax
    ctx.save();
    ctx.fillStyle = 'rgba(3, 5, 3, 0.99)';
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fill();

    // Soft internal edge vignette + subtle glass cyan anti-reflective rim
    const vig = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.88, 'rgba(0,12,14,0.22)');
    vig.addColorStop(1, 'rgba(0,0,0,0.76)');
    ctx.fillStyle = vig;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // Reticle crosshairs clipped inside lens
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.clip();

    const isNvg = snap.nvgActive || style === 'nvg';
    const lineCol = isNvg ? 'rgba(110, 255, 145, 0.92)' : 'rgba(14, 16, 14, 0.92)';
    const accentCol = isNvg ? '#8dffaa' : '#d94832';

    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1.4;

    // Main horizontal & vertical stadia
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Heavy outer duplex posts
    ctx.lineWidth = 4.2;
    const innerGap = radius * 0.48;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy); ctx.lineTo(cx - innerGap, cy);
    ctx.moveTo(cx + innerGap, cy); ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy + innerGap); ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Calibrated Mil-dots & BDC drop hash marks computed from true rifle ballistics!
    const rifle = getRifleConfig(snap.rifleId);
    const pxPerRad = (h / 2) / Math.tan(((62 / snap.zoomLevel) * Math.PI) / 360);

    if (style === 'bdc' || style === 'nvg') {
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1.6;
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillStyle = isNvg ? '#9effb6' : '#f0ece0';
      for (const d of [200, 300, 400, 500, 600, 800]) {
        const dropM = predictDropMeters(d, rifle.muzzleVelocity, snap.zeroingMeters);
        const angle = Math.atan2(-dropM, d);
        const py = cy + angle * pxPerRad;
        if (Math.abs(py - cy) < radius * 0.85) {
          const half = 8 + (d >= 500 ? 6 : 0);
          ctx.beginPath();
          ctx.moveTo(cx - half, py);
          ctx.lineTo(cx + half, py);
          ctx.stroke();
          ctx.fillText(`${d}`, cx + half + 5, py + 3);
        }
      }
    } else {
      // Mil-dot spacing
      ctx.fillStyle = lineCol;
      const step = radius * 0.085;
      for (let i = -4; i <= 4; i++) {
        if (i === 0) continue;
        ctx.beginPath();
        ctx.arc(cx + i * step, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (i > 0) {
          ctx.beginPath();
          ctx.arc(cx, cy + i * step, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Center illuminated aiming dot
    ctx.fillStyle = accentCol;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Subtle brass rim ring
    ctx.strokeStyle = 'rgba(85, 88, 78, 0.5)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // In-optic telemetry readouts around bezel
    ctx.save();
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillStyle = isNvg ? '#8dffaa' : '#eae7dc';
    ctx.fillText(`ZOOM ${snap.zoomLevel}x`, cx - radius + 12, cy - radius + 24);
    ctx.fillText(`ZERO ${snap.zeroingMeters}m`, cx + radius - 96, cy - radius + 24);
    ctx.fillStyle = snap.holdingBreath ? '#73e084' : snap.braceState !== 'none' ? '#6ec477' : '#c3b27e';
    const stabilityText =
      snap.braceState === 'bipod'
        ? 'BIPOD DEPLOYED · SHIFT: BREATH'
        : snap.braceState === 'braced'
          ? 'WEAPON BRACED · SHIFT: BREATH'
          : snap.holdingBreath
            ? 'BREATH HELD'
            : 'SHIFT: STEADY';
    ctx.fillText(stabilityText, cx - (stabilityText.length * 3.4), cy + radius - 14);
    ctx.fillStyle = '#c3b27e';
    const windDeg = ((snap.windDirRad * 180) / Math.PI + 360) % 360;
    ctx.fillText(`WIND ${snap.windSpeed.toFixed(1)} m/s (${Math.round(windDeg)}°)`, cx - 80, cy - radius + 24);
    ctx.restore();
  }

  private drawBinoculars(snap: HudSnapshot, w: number, h: number): void {
    const ctx = this.ctx;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w * 0.25, h * 0.4);
    const sep = r * 0.68;

    // Dual overlapping ocular mask
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 5, 0.96)';
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.moveTo(cx - sep + r, cy);
    ctx.arc(cx - sep, cy, r, 0, Math.PI * 2, true);
    ctx.moveTo(cx + sep + r, cy);
    ctx.arc(cx + sep, cy, r, 0, Math.PI * 2, true);
    ctx.fill();

    const col = snap.nvgActive ? '#8dffaa' : '#d8f0c8';
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;

    // Central laser rangefinder aiming bracket
    ctx.strokeRect(cx - 18, cy - 18, 36, 36);
    ctx.beginPath();
    ctx.moveTo(cx - 60, cy); ctx.lineTo(cx - 24, cy);
    ctx.moveTo(cx + 24, cy); ctx.lineTo(cx + 60, cy);
    ctx.moveTo(cx, cy - 52); ctx.lineTo(cx, cy - 24);
    ctx.moveTo(cx, cy + 24); ctx.lineTo(cx, cy + 52);
    ctx.stroke();

    // Digital rangefinder readout
    ctx.font = 'bold 28px ui-monospace, monospace';
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    const distLabel = snap.rangefinderDistance !== null ? `${snap.rangefinderDistance} m` : '--- m';
    ctx.fillText(distLabel, cx, cy - 68);

    ctx.font = '12px ui-monospace, monospace';
    ctx.fillText(
      `BRG ${String(Math.round(snap.rangefinderBearing)).padStart(3, '0')}°  ·  ELEV ${snap.rangefinderElevDeg >= 0 ? '+' : ''}${snap.rangefinderElevDeg}°  ·  ${snap.zoomLevel}x`,
      cx,
      cy + 78
    );

    if (snap.rangefinderSurface) {
      ctx.fillStyle = '#c3b27e';
      ctx.fillText(`TARGET SURFACE: ${snap.rangefinderSurface.replace('_', ' ').toUpperCase()}`, cx, cy + 98);
    }

    // No-glare indicator (signature Ghillie Wars binoculars advantage!)
    ctx.fillStyle = '#6ec477';
    ctx.fillText('RANGEFINDER BINOCULARS · NO SCOPE GLARE', cx, cy + r - 24);
    ctx.restore();
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
  }
}
