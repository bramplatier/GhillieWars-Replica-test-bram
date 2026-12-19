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
    if (snap.reconnecting) {
      banners.push(`CONNECTION LOST · RECONNECTING TO 5P LOBBY...`);
    } else if (snap.phase === 'prep') {
      banners.push(
        snap.mode === 'hide_seek'
          ? `HIDE & SEEK PREP (${snap.playerRole.toUpperCase()}) · ${Math.ceil(snap.phaseTimer)}s · ${snap.playerRole === 'hider' ? 'BLEND INTO BUSHES!' : 'WAIT FOR HEAD-START'}`
          : `CAMOUFLAGE PREP · ${Math.ceil(snap.phaseTimer)}s · PRESS TAB FOR CAMO OR SPACE TO START`
      );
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
    } else if (snap.canVault) {
      banners.push(`[SPACE] VAULT OBSTACLE`);
    }

    const topRightHtml =
      snap.mode === 'battle_royale'
        ? `
          <div class="hud-pill">ALIVE <span class="val">${snap.aliveCount}/${snap.totalCount}</span></div>
          <div class="hud-pill">ZONE ${snap.zoneStage} <span class="val">${formatClock(snap.zoneCountdown)}</span></div>
          <div class="hud-pill">KILLS <span class="val">${snap.playerKills}</span></div>
          <div class="hud-pill" style="opacity:0.82">${snap.fps} FPS</div>
        `
        : snap.mode === 'tdm' || snap.mode === 'ctf' || snap.mode === 'team_snipers'
          ? `
            <div class="hud-pill">ALPHA <span class="val" style="color:#6ec477">${snap.scoreAlpha}</span></div>
            <div class="hud-pill">BRAVO <span class="val" style="color:#e0684f">${snap.scoreBravo}</span></div>
            <div class="hud-pill">TIME <span class="val">${formatClock(snap.roundTimer)}</span></div>
            <div class="hud-pill" style="opacity:0.82">${snap.weather.replace('_', ' ').toUpperCase()}</div>
            <div class="hud-pill" style="opacity:0.82">${snap.fps} FPS</div>
          `
          : `
            ${snap.mode === 'hide_seek' ? `<div class="hud-pill" style="color:${snap.playerRole === 'hunter' ? '#e0684f' : '#6ec477'}">${snap.playerRole.toUpperCase()}</div>` : ''}
            <div class="hud-pill">KILLS <span class="val">${snap.playerKills}</span></div>
            <div class="hud-pill">${snap.mode === 'range' ? 'RANGE' : formatClock(snap.roundTimer)}</div>
            <div class="hud-pill" style="opacity:0.82">${snap.weather.replace('_', ' ').toUpperCase()}</div>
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

    const ribbonHtml = snap.activeRibbon
      ? `<div style="position:absolute;top:86px;left:50%;transform:translateX(-50%);background:linear-gradient(90deg,transparent,rgba(18,22,16,0.92) 20%,rgba(18,22,16,0.92) 80%,transparent);border-top:1px solid #c3b27e;border-bottom:1px solid #c3b27e;padding:6px 32px;text-align:center;pointer-events:none;">
          <div style="font-size:13px;font-weight:800;letter-spacing:2.5px;color:#e5c36a;">★ ${snap.activeRibbon.title}</div>
          <div style="font-size:10px;color:#eae7dc;letter-spacing:1px;">${snap.activeRibbon.subtitle}</div>
         </div>`
      : '';

    const acousticDotsHtml = snap.acousticCues
      .map((cue) => {
        let rel = ((cue.bearingDeg - snap.headingDeg + 540) % 360) - 180;
        const pct = Math.max(4, Math.min(96, 50 + (rel / 95) * 46));
        return `<span style="position:absolute;bottom:-3px;left:${pct}%;transform:translateX(-50%);width:${10 + cue.strength * 8}px;height:4px;background:rgba(235,108,68,${0.4 + cue.strength * 0.55});border-radius:2px;"></span>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="hud-compass" style="overflow:visible;">
        <span class="hud-compass-deg">${compassLabel(snap.headingDeg)}</span>
        ${acousticDotsHtml}
      </div>
      ${ribbonHtml}
      ${snap.bulletCamActive ? `<div class="hud-banner" style="top:auto;bottom:92px;border-color:#e5c36a;">CINEMATIC SHOT · [SPACE / CLICK] SKIP</div>` : ''}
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
            <span>${snap.stance.toUpperCase()}${snap.fastCrawling ? ' (FAST)' : ''}${snap.rolling ? ' · ROLL' : ''}${snap.onLadder ? ' · LADDER' : ''}${snap.inBush ? ' · BUSH' : ''}${snap.braceState !== 'none' ? ` · <strong style="color:#6ec477">${snap.braceState.toUpperCase()}</strong>` : ''}${snap.pttActive ? ' · <strong style="color:#57c4e5">MIC</strong>' : ''}</span>
            <span>HP ${snap.health}/${snap.maxHealth}</span>
          </div>
          <div class="hud-bar"><div class="hud-bar-fill" style="width:${(snap.health / snap.maxHealth) * 100}%;background:${snap.health < 35 ? '#d94e34' : '#eae7dc'}"></div></div>
          <div class="hud-bar" style="margin-top:4px;height:4px;"><div class="hud-bar-fill" style="width:${(snap.opticMode === 'scope' ? snap.breath / snap.maxBreath : snap.stamina / snap.maxStamina) * 100}%;background:#57c4e5"></div></div>
        </div>
      </div>
      ${
        snap.chatMessages.length > 0
          ? `<div style="position:absolute;bottom:148px;left:20px;display:flex;flex-direction:column;gap:3px;max-width:340px;pointer-events:none;">
              ${snap.chatMessages.map((c) => `<div style="background:rgba(12,16,13,0.68);padding:3px 8px;border-radius:3px;font-size:12px;"><strong style="color:var(--khaki)">${c.name}:</strong> ${c.text}</div>`).join('')}
             </div>`
          : ''
      }
      <div class="hud-bottom-right">
        <div class="hud-weapon-box">
          <div style="font-size:11px;color:var(--khaki);letter-spacing:1px;">${snap.rifleName} · ZERO ${snap.zeroingMeters}m${snap.nvgActive ? ' · NVG' : ''} · ${snap.windSpeed.toFixed(1)}m/s</div>
          <div class="hud-ammo">${snap.reloading ? 'RELOAD' : `${snap.ammoInMag} <span style="font-size:14px;color:var(--muted)">/ ${snap.reserveAmmo}</span>`}</div>
          <div style="font-size:10px;color:var(--muted);margin-top:2px;font-family:var(--mono);">[3] STONE ${snap.decoyCooldown > 0 ? `${Math.ceil(snap.decoyCooldown)}s` : 'RDY'} · [4] SMOKE x${snap.smokeCount}</div>
        </div>
        <div class="hud-controls-mini">C:Crouch · X:Kneel · Z:Prone · Q/E:Roll · Space:Vault · 3:Stone · 4:Smoke · F1:Scores · M:Map</div>
      </div>
    `;
  }

  dispose(): void {
    this.root.remove();
    this.damageEl.remove();
  }
}
