import type { HudSnapshot } from '../types/game';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(deg / 45) % 8;
  return `${String(Math.round(deg)).padStart(3, '0')}° ${dirs[idx]}`;
}

export class TacticalHUD {
  private readonly root: HTMLDivElement;
  private readonly damageEl: HTMLDivElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud-layer';
    this.damageEl = document.createElement('div');
    this.damageEl.className = 'damage-vignette';
    this.damageEl.style.opacity = '0';
    container.appendChild(this.damageEl);
    container.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none';
  }

  render(snap: HudSnapshot, showHud: boolean): void {
    this.damageEl.style.opacity = String(Math.min(1, snap.damageFlash));
    if (!showHud) {
      this.root.innerHTML = '';
      return;
    }

    const stealthPct = Math.round(snap.concealment.total * 100);
    const stealthColor =
      stealthPct >= 85 ? '#6ec477' : stealthPct >= 62 ? '#c3b27e' : stealthPct >= 40 ? '#e09b38' : '#d94e34';

    const banners: string[] = [];
    if (snap.phase === 'prep') {
      banners.push(`CAMOUFLAGE PREP · ${Math.ceil(snap.phaseTimer)}s · PRESS TAB FOR CAMO OR SPACE TO START`);
    } else if (snap.mode === 'tutorial') {
      banners.push(`TUTORIAL (${snap.tutorialProgress}) · ${snap.tutorialText}`);
    } else if (snap.mode === 'range') {
      banners.push(
        `CLEAN SWEEP: ${snap.rangeHitsCount}/11 · ${snap.rangeLastHitText || 'Fire at targets 100m–1 Mile (T: Tracer)'}`
      );
    } else if (!snap.inSafeZone) {
      banners.push(`OUTSIDE SAFE ZONE · ${snap.distanceToSafe}m TO PERIMETER`);
    } else if (snap.zoneShrinking) {
      banners.push(`ZONE ${snap.zoneStage} SHRINKING · ${formatClock(snap.zoneCountdown)}`);
    }
    if (snap.uavWarningSeconds > 0) {
      banners.push(`UAV SWEEP IN ${snap.uavWarningSeconds}s`);
    } else if (snap.uavActive) {
      banners.push(`UAV SWEEP ACTIVE — CHECK MAP [M]`);
    }
    if (snap.submergedWarning) {
      banners.push(`HEAD SUBMERGED — MOVE TO SHALLOW WATER`);
    }
    if (snap.nearbyTrinketName) {
      banners.push(`PRESS [E] TO COLLECT: ${snap.nearbyTrinketName}`);
    }

    const topRightHtml =
      snap.mode === 'battle_royale'
        ? `
          <div class="hud-pill">ALIVE <span class="val">${snap.aliveCount}/${snap.totalCount}</span></div>
          <div class="hud-pill">ZONE ${snap.zoneStage} <span class="val">${formatClock(snap.zoneCountdown)}</span></div>
          <div class="hud-pill">KILLS <span class="val">${snap.playerKills}</span></div>
          <div class="hud-pill" style="opacity:0.82">${snap.fps} FPS</div>
        `
        : snap.mode === 'tdm' || snap.mode === 'ctf'
          ? `
            <div class="hud-pill">ALPHA <span class="val" style="color:#6ec477">${snap.scoreAlpha}</span></div>
            <div class="hud-pill">BRAVO <span class="val" style="color:#e0684f">${snap.scoreBravo}</span></div>
            <div class="hud-pill">TIME <span class="val">${formatClock(snap.roundTimer)}</span></div>
            <div class="hud-pill" style="opacity:0.82">${snap.fps} FPS</div>
          `
          : `
            <div class="hud-pill">KILLS <span class="val">${snap.playerKills}</span></div>
            <div class="hud-pill">${snap.mode === 'range' ? 'RANGE' : formatClock(snap.roundTimer)}</div>
            <div class="hud-pill">${snap.fps} FPS</div>
          `;

    const ctfHtml =
      snap.mode === 'ctf' && snap.flags.length > 0
        ? `<div class="hud-pill" style="position:absolute;top:56px;left:20px;">
            ${snap.flags
              .map(
                (f) =>
                  `<span style="color:${f.team === 1 ? '#6ec477' : '#e0684f'}">${f.team === 1 ? 'ALPHA' : 'BRAVO'} FLAG: ${f.distance}m${f.carrierName ? ' (CARRIED)' : ''}</span>`
              )
              .join(' · ')}
           </div>`
        : '';

    const killcamHtml =
      snap.phase === 'killcam' && snap.killcamInfo
        ? `<div class="hud-banner" style="top:auto;bottom:92px;border-color:#d94e34;">
            ELIMINATED BY <strong>${snap.killcamInfo.killerName}</strong> · ${snap.killcamInfo.distance}m
            ${snap.killcamInfo.isHeadshot ? ' · HEADSHOT' : ''} · ${snap.killcamInfo.rifleName} (${snap.killcamInfo.camoSummary})
            · [SPACE/E/ESC] SKIP (${Math.ceil(snap.killcamInfo.remainingSeconds)}s)
          </div>`
        : '';

    const spectateHtml =
      snap.phase === 'spectate'
        ? `<div class="hud-banner" style="top:auto;bottom:92px;">SPECTATING: <strong>${snap.spectateTargetName ?? '—'}</strong> · [Q/E] SWITCH SNIPER</div>`
        : '';

    const killFeedHtml = snap.killFeed
      .map(
        (k) =>
          `<div class="kill-row ${k.isPlayerKiller ? 'player' : k.isPlayerVictim ? 'victim' : ''}">
            ${k.killerName} → ${k.victimName} <span style="color:var(--khaki)">${k.distanceMeters}m</span>${k.isHeadshot ? ' [HS]' : ''}
          </div>`
      )
      .join('');

    this.root.innerHTML = `
      <div class="hud-compass"><span class="hud-compass-deg">${compassLabel(snap.headingDeg)}</span></div>
      <div class="hud-top-right">${topRightHtml}</div>
      ${ctfHtml}
      ${banners.length > 0 ? `<div class="hud-banner">${banners[0]}</div>` : ''}
      <div class="hud-killfeed">${killFeedHtml}</div>
      ${
        snap.opticMode === 'none'
          ? `<svg class="hud-crosshair" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="1.5" fill="rgba(234,231,220,0.85)"/>
              <line x1="12" y1="3" x2="12" y2="7" stroke="rgba(234,231,220,0.55)" stroke-width="1.2"/>
              <line x1="12" y1="17" x2="12" y2="21" stroke="rgba(234,231,220,0.55)" stroke-width="1.2"/>
              <line x1="3" y1="12" x2="7" y2="12" stroke="rgba(234,231,220,0.55)" stroke-width="1.2"/>
              <line x1="17" y1="12" x2="21" y2="12" stroke="rgba(234,231,220,0.55)" stroke-width="1.2"/>
             </svg>`
          : ''
      }
      ${snap.hitMarker !== 'none' ? `<div class="hud-hitmarker ${snap.hitMarker}"></div>` : ''}
      ${killcamHtml}
      ${spectateHtml}
      <div class="hud-bottom-left">
        <div class="hud-stealth">
          <div class="hud-bar-label">
            <span>${snap.concealment.label} · ${snap.concealment.surface.replace('_', ' ')}</span>
            <span style="color:${stealthColor};font-weight:700">${stealthPct}%</span>
          </div>
          <div class="hud-bar"><div class="hud-bar-fill" style="width:${stealthPct}%;background:${stealthColor}"></div></div>
          <div class="hud-bar-label" style="margin-top:6px;">
            <span>STANCE: ${snap.stance.toUpperCase()}${snap.onLadder ? ' · LADDER' : ''}</span>
            <span>HP ${snap.health}/${snap.maxHealth}</span>
          </div>
          <div class="hud-bar"><div class="hud-bar-fill" style="width:${(snap.health / snap.maxHealth) * 100}%;background:${snap.health < 35 ? '#d94e34' : '#eae7dc'}"></div></div>
          <div class="hud-bar" style="margin-top:4px;height:4px;"><div class="hud-bar-fill" style="width:${(snap.opticMode === 'scope' ? snap.breath / snap.maxBreath : snap.stamina / snap.maxStamina) * 100}%;background:#57c4e5"></div></div>
        </div>
      </div>
      <div class="hud-bottom-right">
        <div class="hud-weapon-box">
          <div style="font-size:11px;color:var(--khaki);letter-spacing:1px;">${snap.rifleName} · ZERO ${snap.zeroingMeters}m${snap.nvgActive ? ' · NVG' : ''}</div>
          <div class="hud-ammo">${snap.reloading ? 'RELOAD' : `${snap.ammoInMag} <span style="font-size:14px;color:var(--muted)">/ ${snap.reserveAmmo}</span>`}</div>
        </div>
        <div class="hud-controls-mini">C:Crouch · Z:Prone · Alt:Freelook · B:Binos · RMB:Scope · TAB:Camo · M:Map · H:HUD</div>
      </div>
    `;
  }

  dispose(): void {
    this.root.remove();
    this.damageEl.remove();
  }
}
