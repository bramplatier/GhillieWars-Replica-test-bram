import type { SurfaceType, Vec3 } from '../types/game';

const SOUND_FILES = [
  'rifle_shot',
  'rifle_suppressed',
  'bolt_cycle',
  'bullet_whizz',
  'hit_confirm',
  'headshot_confirm',
  'scope_click',
  'footstep_grass',
  'footstep_snow',
  'footstep_stone',
  'footstep_water',
  'uav_ping',
  'trinket_find'
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private volume = 0.7;
  private initialized = false;
  private loadingPromise: Promise<void> | null = null;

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

  setWindIntensity(windSpeedMs: number): void {
    if (!this.windGain || !this.ctx) return;
    const g = Math.min(0.14, 0.02 + windSpeedMs * 0.018);
    this.windGain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.3);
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

  play(name: string, gainScale = 1, rate = 1): void {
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

  playSpatial(name: string, sourcePos: Vec3, maxDist: number, gainScale = 1, listenerPos?: Vec3): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const delaySec = listenerPos
      ? Math.min(
          1.4,
          Math.hypot(
            sourcePos.x - listenerPos.x,
            sourcePos.y - listenerPos.y,
            sourcePos.z - listenerPos.z
          ) / 343
        )
      : 0;
    const startAt = this.ctx.currentTime + delaySec;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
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

  playFootstep(surface: SurfaceType, gainScale = 0.25): void {
    const rate = 0.9 + Math.random() * 0.22;
    if (surface === 'snow') this.play('footstep_snow', gainScale, rate);
    else if (surface === 'water') this.play('footstep_water', gainScale * 1.1, rate);
    else if (surface === 'stone' || surface === 'concrete' || surface === 'rust')
      this.play('footstep_stone', gainScale, rate);
    else this.play('footstep_grass', gainScale, rate);
  }

  private playSynthFallback(name: string, gainScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = name.includes('headshot') ? 1850 : name.includes('click') ? 2200 : 120;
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
