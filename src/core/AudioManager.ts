import type { MapId, SurfaceType, Vec3, WeatherType } from '../types/game';

const SOUND_FILES = [
  'rifle_shot',
  'rifle_suppressed',
  'rifle_echo_urban',
  'bolt_cycle',
  'bullet_whizz',
  'hit_confirm',
  'headshot_confirm',
  'scope_click',
  'footstep_grass',
  'footstep_leaves',
  'footstep_mud',
  'footstep_sand',
  'footstep_snow',
  'footstep_stone',
  'footstep_wood',
  'footstep_metal',
  'footstep_water',
  'twig_snap',
  'bush_rustle',
  'rain_loop',
  'birds_ambient',
  'waterfall_loop',
  'bipod_deploy',
  'vault_cloth',
  'breath_inhale',
  'breath_exhale',
  'pebble_clink',
  'smoke_hiss',
  'ribbon_chime',
  'uav_ping',
  'trinket_find'
] as const;

export type SoundName = (typeof SOUND_FILES)[number];

/**
 * Pure helper mapping every terrain/structure SurfaceType to its authentic footstep WAV.
 */
export function resolveFootstepSound(surface: SurfaceType): SoundName {
  switch (surface) {
    case 'snow':
      return 'footstep_snow';
    case 'water':
      return 'footstep_water';
    case 'mud':
      return 'footstep_mud';
    case 'sand':
      return 'footstep_sand';
    case 'wood':
      return 'footstep_wood';
    case 'rust':
      return 'footstep_metal';
    case 'forest_dirt':
      return 'footstep_leaves';
    case 'stone':
    case 'concrete':
    case 'rubble':
      return 'footstep_stone';
    case 'meadow_grass':
    case 'dry_grass':
    case 'forest_moss':
      return 'footstep_grass';
  }
}

export function getWeatherAudioMasking(weather: WeatherType): number {
  if (weather === 'heavy_rain') return 0.55;
  if (weather === 'rain') return 0.35;
  return 0;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private waterfallGain: GainNode | null = null;
  private waterfallPanner: PannerNode | null = null;
  private waterfallSrc: AudioBufferSourceNode | null = null;
  private waterfallPos: Vec3 | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private volume = 0.7;
  private initialized = false;
  private loadingPromise: Promise<void> | null = null;
  private birdCooldown = 6;
  private rainIntensity = 0;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientWind();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.initialized && !this.loadingPromise) {
      this.loadingPromise = this.preloadBuffers();
    }
  }

  private async preloadBuffers(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      SOUND_FILES.map(async (name) => {
        try {
          const resp = await fetch(`./audio/${name}.wav`);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const buf = await this.ctx!.decodeAudioData(arr);
          this.buffers.set(name, buf);
        } catch {
          // Audio fallback handled smoothly at playback time
        }
      })
    );
    this.initialized = true;
    this.ensureRainLoop();
    this.ensureWaterfallLoop();
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.masterGain) return;
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.0;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.045;

    src.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    src.start();
  }

  private ensureRainLoop(): void {
    if (!this.ctx || !this.masterGain || this.rainSrc) return;
    const buf = this.buffers.get('rain_loop');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = this.rainIntensity * 0.24;
    src.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    src.start();
    this.rainSrc = src;
  }

  private ensureWaterfallLoop(): void {
    if (!this.ctx || !this.masterGain || this.waterfallSrc || !this.waterfallPos) return;
    const buf = this.buffers.get('waterfall_loop');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 10;
    panner.maxDistance = 95;
    panner.rolloffFactor = 1.4;
    panner.positionX.value = this.waterfallPos.x;
    panner.positionY.value = this.waterfallPos.y;
    panner.positionZ.value = this.waterfallPos.z;
    const g = this.ctx.createGain();
    g.gain.value = 0.34;
    src.connect(panner);
    panner.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.waterfallSrc = src;
    this.waterfallPanner = panner;
    this.waterfallGain = g;
  }

  setWaterfallPos(pos: Vec3 | null): void {
    this.waterfallPos = pos ? { ...pos } : null;
    if (!pos) {
      if (this.waterfallGain && this.ctx) {
        this.waterfallGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      }
      return;
    }
    if (this.waterfallPanner) {
      this.waterfallPanner.positionX.value = pos.x;
      this.waterfallPanner.positionY.value = pos.y;
      this.waterfallPanner.positionZ.value = pos.z;
      if (this.waterfallGain && this.ctx) {
        this.waterfallGain.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.2);
      }
    } else {
      this.ensureWaterfallLoop();
    }
  }

  setRainIntensity(intensity: number): void {
    this.rainIntensity = Math.max(0, Math.min(1, intensity));
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(this.rainIntensity * 0.26, this.ctx.currentTime, 0.35);
    } else if (this.rainIntensity > 0) {
      this.ensureRainLoop();
    }
  }

  setWindIntensity(windSpeedMs: number): void {
    if (!this.windGain || !this.ctx) return;
    const g = Math.min(0.16, 0.02 + windSpeedMs * 0.019);
    this.windGain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.35);
  }

  updateEnvironmentAudio(dt: number, listenerPos: Vec3, mapId: MapId, weather: WeatherType): void {
    const rainTarget = weather === 'heavy_rain' ? 1.0 : weather === 'rain' ? 0.52 : 0;
    if (Math.abs(rainTarget - this.rainIntensity) > 0.01) {
      this.setRainIntensity(rainTarget);
    }

    // Periodic calm distant birds on sunny/overcast natural maps (silenced during heavy rain/snow)
    const calmNature =
      (mapId === 'forest_ravine' || mapId === 'meadows' || mapId === 'coast_dunes' || mapId === 'tutorial') &&
      weather !== 'rain' &&
      weather !== 'heavy_rain' &&
      weather !== 'snow';
    if (!calmNature || !this.ctx || this.ctx.state !== 'running') return;

    this.birdCooldown -= dt;
    if (this.birdCooldown <= 0) {
      this.birdCooldown = 11 + Math.random() * 14;
      const a = Math.random() * Math.PI * 2;
      const dist = 28 + Math.random() * 34;
      this.playSpatial(
        'birds_ambient',
        { x: listenerPos.x + Math.cos(a) * dist, y: listenerPos.y + 12, z: listenerPos.z + Math.sin(a) * dist },
        95,
        0.22,
        listenerPos
      );
    }
  }

  updateListener(pos: Vec3, yaw: number): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = fx;
      l.forwardY.value = 0;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    }
  }

  play(name: SoundName | string, gainScale = 1, rate = 1): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) {
      this.playSynthFallback(name, gainScale);
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = gainScale;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  playSpatial(
    name: SoundName | string,
    sourcePos: Vec3,
    maxDist: number,
    gainScale = 1,
    listenerPos?: Vec3,
    extraDelaySec = 0,
    rate = 1
  ): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const dist = listenerPos
      ? Math.hypot(sourcePos.x - listenerPos.x, sourcePos.y - listenerPos.y, sourcePos.z - listenerPos.z)
      : 0;
    if (listenerPos && dist > maxDist * 1.15) return;

    const delaySec = Math.min(1.5, (listenerPos ? dist / 343 : 0) + extraDelaySec);
    const startAt = this.ctx.currentTime + delaySec;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 12;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = 1.15;
    panner.positionX.value = sourcePos.x;
    panner.positionY.value = sourcePos.y;
    panner.positionZ.value = sourcePos.z;

    const gain = this.ctx.createGain();
    gain.gain.value = gainScale;
    src.connect(panner);
    panner.connect(gain);
    gain.connect(this.masterGain);
    src.start(startAt);
  }

  playShotWithEcho(
    origin: Vec3,
    suppressed: boolean,
    listenerPos: Vec3,
    isUrbanOrRavine: boolean
  ): void {
    const primary: SoundName = suppressed ? 'rifle_suppressed' : 'rifle_shot';
    const maxDist = suppressed ? 95 : 340;
    this.playSpatial(primary, origin, maxDist, suppressed ? 0.58 : 0.85, listenerPos);

    if (!suppressed && isUrbanOrRavine) {
      // Slapback echo bouncing off buildings, cliffs, or valley walls
      const echoDelay = 0.24 + Math.random() * 0.16;
      this.playSpatial('rifle_echo_urban', origin, 380, 0.42, listenerPos, echoDelay, 0.92 + Math.random() * 0.16);
    }
  }

  playSurfaceFootstep(
    surface: SurfaceType,
    gainScale = 0.25,
    worldPos?: Vec3,
    listenerPos?: Vec3
  ): void {
    const sound = resolveFootstepSound(surface);
    const rate = 0.88 + Math.random() * 0.24;
    const scaled = sound === 'footstep_water' ? gainScale * 1.15 : gainScale;
    if (worldPos && listenerPos) {
      this.playSpatial(sound, worldPos, 48, scaled, listenerPos, 0, rate);
    } else {
      this.play(sound, scaled, rate);
    }
  }

  playFootstep(surface: SurfaceType, gainScale = 0.25): void {
    this.playSurfaceFootstep(surface, gainScale);
  }

  private playSynthFallback(name: string, gainScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = name.includes('headshot') ? 1850 : name.includes('click') || name.includes('bipod') ? 2200 : 120;
    g.gain.setValueAtTime(0.18 * gainScale, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.16);
  }

  dispose(): void {
    this.ctx?.close().catch(() => {});
  }
}
