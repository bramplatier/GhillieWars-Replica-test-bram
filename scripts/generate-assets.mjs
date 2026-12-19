/**
 * Zero-dependency deterministic asset generator for Ghillie Wars Replica.
 * Generates:
 *  - Seamless 512x512 procedural terrain / surface-print PBR albedo textures (PNG)
 *  - High-detail 512x512 RGBA alpha-cutout ghillie & ground foliage tuft cards (PNG)
 *  - 44.1kHz 16-bit mono WAV sound effects + manifest.json
 *
 * Run: node scripts/generate-assets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const TEX_DIR = path.join(ROOT, 'assets', 'textures');
const AUDIO_DIR = path.join(ROOT, 'assets', 'audio');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(AUDIO_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Deterministic PRNG & Value Noise
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2i(ix, iy, seed, period) {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableNoise(u, v, freq, seed) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2i(ix, iy, seed, freq);
  const n10 = hash2i(ix + 1, iy, seed, freq);
  const n01 = hash2i(ix, iy + 1, seed, freq);
  const n11 = hash2i(ix + 1, iy + 1, seed, freq);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u, v, baseFreq, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// ---------------------------------------------------------------------------
// Minimal Pure-JS PNG Encoder (RGBA 8-bit)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePNG(filePath, width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const idat = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  fs.writeFileSync(filePath, png);
}

function clampByte(x) {
  return x < 0 ? 0 : x > 255 ? 255 : Math.round(x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRGB(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

// ---------------------------------------------------------------------------
// Raster Helper for RGBA Foliage Alpha Cards
// ---------------------------------------------------------------------------
function createCanvasBuffer(size) {
  return {
    size,
    data: new Uint8ClampedArray(size * size * 4),
    blendPixel(x, y, r, g, b, a) {
      if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
      const idx = (y * size + x) * 4;
      const sa = Math.min(1, a);
      const da = this.data[idx + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA <= 0) return;
      this.data[idx] = clampByte((r * sa + this.data[idx] * da * (1 - sa)) / outA);
      this.data[idx + 1] = clampByte((g * sa + this.data[idx + 1] * da * (1 - sa)) / outA);
      this.data[idx + 2] = clampByte((b * sa + this.data[idx + 2] * da * (1 - sa)) / outA);
      this.data[idx + 3] = clampByte(outA * 255);
    },
    drawBlade(x0, y0, angle, length, baseWidth, tipWidth, curve, colBase, colTip, alpha = 1) {
      const steps = Math.max(24, Math.ceil(length * 1.4));
      const dx0 = Math.cos(angle);
      const dy0 = Math.sin(angle);
      const nx = -dy0;
      const ny = dx0;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const bend = curve * t * t * length * 0.38;
        const cx = x0 + dx0 * length * t + nx * bend;
        const cy = y0 + dy0 * length * t + ny * bend;
        const halfW = lerp(baseWidth, tipWidth, Math.pow(t, 0.85)) * 0.5;
        const rgb = mixRGB(colBase, colTip, t);
        const span = Math.ceil(halfW) + 1;
        for (let o = -span; o <= span; o++) {
          const dist = Math.abs(o);
          const edge = Math.max(0, Math.min(1, halfW + 0.6 - dist));
          if (edge <= 0) continue;
          const shade = 0.82 + 0.24 * (1 - dist / (halfW + 1));
          const px = Math.round(cx + nx * o);
          const py = Math.round(cy + ny * o);
          this.blendPixel(px, py, rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, alpha * edge);
        }
      }
    }
  };
}

// ---------------------------------------------------------------------------
// 1. Terrain & Surface-Print Textures (512x512 seamless)
// ---------------------------------------------------------------------------
function generateTerrainTexture(fileName, seed, paletteFn) {
  const S = 512;
  const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const n1 = fbmTile(u, v, 6, 4, seed);
      const n2 = fbmTile(u, v, 18, 3, seed + 313);
      const micro = fbmTile(u, v, 64, 2, seed + 701);
      const rgb = paletteFn(u, v, n1, n2, micro);
      const idx = (y * S + x) * 4;
      rgba[idx] = clampByte(rgb[0]);
      rgba[idx + 1] = clampByte(rgb[1]);
      rgba[idx + 2] = clampByte(rgb[2]);
      rgba[idx + 3] = 255;
    }
  }
  writePNG(path.join(TEX_DIR, fileName), S, S, rgba);
}

console.log('Generating terrain & surface-print textures...');

generateTerrainTexture('terrain_meadow.png', 101, (_u, _v, n1, n2, micro) => {
  const base = mixRGB([56, 78, 34], [104, 128, 56], n1);
  const dry = mixRGB(base, [130, 122, 68], Math.max(0, n2 - 0.56) * 1.4);
  const detail = 0.86 + micro * 0.28;
  return [dry[0] * detail, dry[1] * detail, dry[2] * detail];
});

generateTerrainTexture('terrain_forest.png', 202, (_u, _v, n1, n2, micro) => {
  const dirt = mixRGB([62, 49, 34], [96, 75, 50], n1);
  const moss = mixRGB([36, 56, 28], [62, 86, 40], n2);
  const mix = mixRGB(dirt, moss, Math.min(1, Math.max(0, (n2 - 0.42) * 2.2)));
  const needles = micro > 0.72 ? [mix[0] + 18, mix[1] + 8, mix[2] - 4] : mix;
  const detail = 0.82 + micro * 0.34;
  return [needles[0] * detail, needles[1] * detail, needles[2] * detail];
});

generateTerrainTexture('terrain_snow.png', 303, (_u, _v, n1, n2, micro) => {
  const shade = mixRGB([188, 200, 214], [234, 240, 246], n1);
  const sparkle = micro > 0.84 ? 14 : (n2 - 0.5) * 18;
  return [shade[0] + sparkle, shade[1] + sparkle, shade[2] + sparkle * 1.05];
});

generateTerrainTexture('terrain_sand.png', 404, (u, v, n1, n2, micro) => {
  const ripple = Math.sin((u * 14 + n1 * 1.8) * Math.PI * 2) * 0.5 + 0.5;
  const base = mixRGB([162, 140, 102], [202, 180, 136], n1 * 0.65 + ripple * 0.35);
  const speckle = (micro - 0.5) * 28 + (n2 - 0.5) * 18;
  return [base[0] + speckle, base[1] + speckle * 0.94, base[2] + speckle * 0.8];
});

generateTerrainTexture('terrain_rock.png', 505, (_u, _v, n1, n2, micro) => {
  const cracks = Math.abs(n2 - 0.5) < 0.045 ? 0.62 : 1.0;
  const slate = mixRGB([62, 66, 68], [122, 126, 128], n1);
  const lichen = n2 > 0.72 ? mixRGB(slate, [94, 102, 74], 0.45) : slate;
  const detail = (0.8 + micro * 0.38) * cracks;
  return [lichen[0] * detail, lichen[1] * detail, lichen[2] * detail];
});

generateTerrainTexture('terrain_concrete.png', 606, (u, v, n1, n2, micro) => {
  // Subtle slab joints
  const seamX = Math.min(u % 0.5, 0.5 - (u % 0.5)) < 0.004;
  const seamY = Math.min(v % 0.5, 0.5 - (v % 0.5)) < 0.004;
  const seam = seamX || seamY ? 0.72 : 1.0;
  const base = mixRGB([104, 103, 98], [150, 147, 138], n1);
  const grime = mixRGB(base, [80, 76, 68], Math.max(0, n2 - 0.55) * 1.1);
  const detail = (0.85 + micro * 0.28) * seam;
  return [grime[0] * detail, grime[1] * detail, grime[2] * detail];
});

generateTerrainTexture('terrain_rust.png', 707, (_u, _v, n1, n2, micro) => {
  const base = mixRGB([74, 42, 28], [142, 74, 40], n1);
  const paint = n2 > 0.68 ? mixRGB(base, [96, 104, 98], (n2 - 0.68) * 2.2) : base;
  const detail = 0.8 + micro * 0.38;
  return [paint[0] * detail, paint[1] * detail, paint[2] * detail];
});

// ---------------------------------------------------------------------------
// 2. Alpha-Cutout Foliage & Ghillie Tuft Cards (512x512 RGBA)
// ---------------------------------------------------------------------------
console.log('Generating alpha-cutout foliage & ghillie tuft cards...');

function genGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(1111);
  for (let i = 0; i < 68; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 190;
    const y0 = S - 10 - rng() * 24;
    const spread = (rng() - 0.5) * 1.05;
    const angle = -Math.PI * 0.5 + spread;
    const len = 180 + rng() * 255;
    const bw = 11 + rng() * 14;
    const curve = (spread >= 0 ? 1 : -1) * (0.25 + rng() * 0.65);
    const tone = rng();
    const base = tone > 0.25 ? [44 + rng() * 26, 68 + rng() * 28, 26 + rng() * 14] : [68, 72, 34];
    const tip = tone > 0.3 ? [116 + rng() * 42, 146 + rng() * 38, 56 + rng() * 22] : [164, 148, 86];
    c.drawBlade(x0, y0, angle, len, bw, 1.5, curve, base, tip, 0.98);
  }
  writePNG(path.join(TEX_DIR, 'grass_tuft.png'), S, S, c.data);
}

function genDryGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(2222);
  // Radial spiky wild-oat / dry straw tuft (matches Steam header & screenshots 0, 3!)
  for (let i = 0; i < 95; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 180;
    const y0 = S - 12 - rng() * 28;
    const spread = (rng() - 0.5) * 1.45;
    const angle = -Math.PI * 0.5 + spread;
    const len = 160 + rng() * 290;
    const bw = 6 + rng() * 9;
    const curve = (rng() - 0.5) * 0.9;
    const v = rng();
    const base = v > 0.3 ? [108 + rng() * 25, 96 + rng() * 22, 54 + rng() * 18] : [76, 82, 42];
    const tip = v > 0.22 ? [196 + rng() * 32, 178 + rng() * 28, 120 + rng() * 26] : [142, 144, 86];
    c.drawBlade(x0, y0, angle, len, bw, 1.0, curve, base, tip, 0.97);
  }
  writePNG(path.join(TEX_DIR, 'dry_grass_tuft.png'), S, S, c.data);
}

function genPineBranch() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(3333);
  // Central dark stems with dense radiating moss/pine needles (matches screenshots 1 & 4!)
  for (let s = 0; s < 9; s++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 130;
    const y0 = S - 16 - rng() * 20;
    const stemAngle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
    const stemLen = 210 + rng() * 210;
    c.drawBlade(x0, y0, stemAngle, stemLen, 9, 2, (rng() - 0.5) * 0.4, [42, 46, 28], [58, 72, 34], 0.95);
    const needles = 22;
    for (let k = 0; k < needles; k++) {
      const t = 0.14 + (k / needles) * 0.84;
      const sx = x0 + Math.cos(stemAngle) * stemLen * t;
      const sy = y0 + Math.sin(stemAngle) * stemLen * t;
      for (const side of [-1, 1]) {
        const na = stemAngle + side * (0.55 + rng() * 0.55);
        const nlen = (40 + rng() * 68) * (1 - t * 0.35);
        const bright = rng();
        const bCol = bright > 0.35 ? [30 + rng() * 22, 54 + rng() * 28, 26 + rng() * 14] : [48, 76, 30];
        const tCol = bright > 0.35 ? [66 + rng() * 34, 102 + rng() * 36, 42 + rng() * 18] : [104, 134, 52];
        c.drawBlade(sx, sy, na, nlen, 10 + rng() * 6, 1.8, (rng() - 0.5) * 0.3, bCol, tCol, 0.97);
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'pine_branch.png'), S, S, c.data);
}

function genRockStrips() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4444);
  // Shaggy draped burlap/slate rock strips (matches screenshot 5!)
  for (let i = 0; i < 62; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 230;
    const y0 = S - 8 - rng() * 40;
    const spread = (rng() - 0.5) * 1.1;
    const angle = -Math.PI * 0.5 + spread;
    const len = 140 + rng() * 280;
    const bw = 14 + rng() * 22;
    const curve = (rng() - 0.5) * 0.7;
    const dark = rng();
    const base = dark > 0.35 ? [50 + rng() * 24, 53 + rng() * 24, 54 + rng() * 24] : [58, 52, 42];
    const tip = dark > 0.35 ? [96 + rng() * 30, 99 + rng() * 28, 98 + rng() * 26] : [88, 92, 74];
    c.drawBlade(x0, y0, angle, len, bw, 4 + rng() * 6, curve, base, tip, 0.96);
  }
  writePNG(path.join(TEX_DIR, 'rock_strips.png'), S, S, c.data);
}

function genSnowTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(5555);
  for (let i = 0; i < 72; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 195;
    const y0 = S - 10 - rng() * 28;
    const spread = (rng() - 0.5) * 1.3;
    const angle = -Math.PI * 0.5 + spread;
    const len = 150 + rng() * 265;
    const bw = 10 + rng() * 14;
    const curve = (rng() - 0.5) * 0.75;
    const isDark = rng() < 0.18;
    const base = isDark ? [92, 102, 112] : [176, 186, 198];
    const tip = isDark ? [184, 194, 206] : [236, 242, 248];
    c.drawBlade(x0, y0, angle, len, bw, 2.2, curve, base, tip, 0.97);
  }
  writePNG(path.join(TEX_DIR, 'snow_tuft.png'), S, S, c.data);
}

genGrassTuft();
genDryGrassTuft();
genPineBranch();
genRockStrips();
genSnowTuft();

// ---------------------------------------------------------------------------
// 3. 16-bit PCM Mono WAV Audio Synthesizer (44.1 kHz)
// ---------------------------------------------------------------------------
const SAMPLE_RATE = 44100;

function writeWAV(fileName, samples) {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20);  // Mono
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(AUDIO_DIR, fileName), buf);
}

function makeSamples(durationSec, fn) {
  const n = Math.floor(SAMPLE_RATE * durationSec);
  const out = new Float32Array(n);
  const rng = mulberry32(durationSec * 99991);
  for (let i = 0; i < n; i++) {
    out[i] = fn(i / SAMPLE_RATE, i, rng);
  }
  return out;
}

console.log('Generating WAV audio effects...');

// Punchy sniper rifle crack + low boom + valley echo
writeWAV('rifle_shot.wav', makeSamples(1.45, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const crack = t < 0.04 ? noise * Math.exp(-t * 95) * 1.15 : 0;
  const boom = Math.sin(2 * Math.PI * (52 + 120 * Math.exp(-t * 28)) * t) * Math.exp(-t * 11) * 0.72;
  const blast = noise * Math.exp(-t * 10.5) * 0.48;
  const echo1 = t > 0.24 ? noise * Math.exp(-(t - 0.24) * 5.2) * 0.24 : 0;
  const echo2 = t > 0.56 ? noise * Math.exp(-(t - 0.56) * 3.8) * 0.12 : 0;
  return Math.tanh((crack + boom + blast + echo1 + echo2) * 1.25) * 0.92;
}));

// Suppressed sniper shot
writeWAV('rifle_suppressed.wav', makeSamples(0.45, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const thump = Math.sin(2 * Math.PI * (145 * Math.exp(-t * 18) + 60) * t) * Math.exp(-t * 22) * 0.55;
  const puff = noise * Math.exp(-t * 28) * 0.35;
  const clack = t > 0.08 ? Math.sin(2 * Math.PI * 1650 * (t - 0.08)) * Math.exp(-(t - 0.08) * 120) * 0.14 : 0;
  return Math.tanh(thump + puff + clack) * 0.8;
}));

// 3-stage bolt cycle
writeWAV('bolt_cycle.wav', makeSamples(0.85, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const lift = t < 0.12 ? (noise * 0.28 + Math.sin(2 * Math.PI * 1100 * t) * 0.22) * Math.exp(-t * 32) : 0;
  const pull = t >= 0.18 && t < 0.38 ? (noise * 0.32 + Math.sin(2 * Math.PI * 760 * t) * 0.12) * Math.exp(-(t - 0.18) * 14) : 0;
  const brass = t >= 0.40 && t < 0.62 ? Math.sin(2 * Math.PI * 4150 * (t - 0.40)) * Math.exp(-(t - 0.40) * 35) * 0.16 : 0;
  const lock = t >= 0.56 ? (noise * 0.3 + Math.sin(2 * Math.PI * 980 * (t - 0.56)) * 0.25) * Math.exp(-(t - 0.56) * 34) : 0;
  return (lift + pull + brass + lock) * 0.78;
}));

// Bullet supersonic whizz
writeWAV('bullet_whizz.wav', makeSamples(0.32, (t, _i, rng) => {
  const env = Math.sin(Math.min(1, t / 0.32) * Math.PI);
  const doppler = 2400 - t * 5200;
  const tone = Math.sin(2 * Math.PI * Math.max(220, doppler) * t) * 0.22;
  const air = (rng() * 2 - 1) * 0.42;
  return (tone + air) * env * 0.65;
}));

// Body hit confirm
writeWAV('hit_confirm.wav', makeSamples(0.18, (t, _i, rng) => {
  const thud = Math.sin(2 * Math.PI * (160 * Math.exp(-t * 25) + 70) * t) * Math.exp(-t * 28) * 0.7;
  const snap = (rng() * 2 - 1) * Math.exp(-t * 55) * 0.3;
  return (thud + snap) * 0.8;
}));

// Headshot crisp ping
writeWAV('headshot_confirm.wav', makeSamples(0.32, (t, _i, rng) => {
  const ping = (Math.sin(2 * Math.PI * 1950 * t) + 0.5 * Math.sin(2 * Math.PI * 2920 * t)) * Math.exp(-t * 16) * 0.45;
  const crack = (rng() * 2 - 1) * Math.exp(-t * 70) * 0.35;
  return (ping + crack) * 0.85;
}));

// Scope turret zeroing detent click
writeWAV('scope_click.wav', makeSamples(0.06, (t, _i, rng) => {
  return (Math.sin(2 * Math.PI * 2400 * t) * 0.38 + (rng() * 2 - 1) * 0.24) * Math.exp(-t * 95);
}));

// Footsteps
writeWAV('footstep_grass.wav', makeSamples(0.22, (t, _i, rng) => {
  const env = Math.sin(Math.min(1, t / 0.22) * Math.PI) * Math.exp(-t * 9);
  return (rng() * 2 - 1) * env * 0.42;
}));

writeWAV('footstep_snow.wav', makeSamples(0.26, (t, _i, rng) => {
  const env = Math.sin(Math.min(1, t / 0.26) * Math.PI) * (0.7 + 0.3 * Math.sin(t * 70));
  return (rng() * 2 - 1) * env * 0.34;
}));

writeWAV('footstep_stone.wav', makeSamples(0.16, (t, _i, rng) => {
  const tap = Math.sin(2 * Math.PI * 290 * t) * Math.exp(-t * 38) * 0.35;
  const grit = (rng() * 2 - 1) * Math.exp(-t * 30) * 0.35;
  return (tap + grit) * 0.72;
}));

writeWAV('footstep_water.wav', makeSamples(0.32, (t, _i, rng) => {
  const env = Math.sin(Math.min(1, t / 0.32) * Math.PI) * Math.exp(-t * 6);
  const splash = (rng() * 2 - 1) * env * 0.45;
  const bloop = Math.sin(2 * Math.PI * (260 + t * 420) * t) * Math.exp(-t * 18) * 0.18;
  return splash + bloop;
}));

// UAV sweep radar ping
writeWAV('uav_ping.wav', makeSamples(0.65, (t) => {
  const b1 = Math.sin(2 * Math.PI * 1046 * t) * Math.exp(-t * 7.5) * 0.45;
  const b2 = t > 0.18 ? Math.sin(2 * Math.PI * 1318 * (t - 0.18)) * Math.exp(-(t - 0.18) * 6.5) * 0.3 : 0;
  return (b1 + b2) * 0.8;
}));

// Trinket discovered chime
writeWAV('trinket_find.wav', makeSamples(0.85, (t) => {
  const n1 = Math.sin(2 * Math.PI * 523.25 * t) * Math.exp(-t * 5.0) * 0.28;
  const n2 = t > 0.12 ? Math.sin(2 * Math.PI * 659.25 * (t - 0.12)) * Math.exp(-(t - 0.12) * 4.5) * 0.28 : 0;
  const n3 = t > 0.24 ? Math.sin(2 * Math.PI * 783.99 * (t - 0.24)) * Math.exp(-(t - 0.24) * 3.8) * 0.32 : 0;
  return n1 + n2 + n3;
}));

const manifest = {
  textures: fs.readdirSync(TEX_DIR).filter((f) => f.endsWith('.png')).sort(),
  audio: fs.readdirSync(AUDIO_DIR).filter((f) => f.endsWith('.wav')).sort(),
  generatedAt: new Date().toISOString()
};
fs.writeFileSync(path.join(AUDIO_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

console.log(`Done! Generated ${manifest.textures.length} textures and ${manifest.audio.length} audio files.`);
