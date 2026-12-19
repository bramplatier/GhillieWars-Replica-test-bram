/**
 * Zero-dependency deterministic PBR & Botanical asset generator for Ghillie Wars Replica.
 * Generates:
 *  - Seamless 512x512 procedural terrain / surface-print albedo + Sobel tangent normal maps (PNG)
 *  - Tree bark albedo + normal map (PNG)
 *  - High-density 512x512 RGBA alpha-cutout ghillie, ground grass, wildflower, fern, bush,
 *    pine bough canopy & deciduous oak canopy cards (PNG)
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
// Deterministic PRNG & Tileable Value Noise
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
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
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

/**
 * Generates a tileable tangent-space normal map from a heightfield Float32Array (S x S).
 */
function writeNormalMapFromHeight(fileName, S, heights, strength = 2.6) {
  const rgba = new Uint8Array(S * S * 4);
  const sample = (x, y) => heights[(((y % S) + S) % S) * S + (((x % S) + S) % S)];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // Sobel filter for crisp organic surface relief
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * S + x) * 4;
      rgba[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      rgba[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      rgba[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }
  writePNG(path.join(TEX_DIR, fileName), S, S, rgba);
}

// ---------------------------------------------------------------------------
// Raster Helper for RGBA Foliage & Canopy Cards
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
    drawDisc(cx, cy, rx, ry, angle, rgb, alpha = 0.96) {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const bound = Math.ceil(Math.max(rx, ry)) + 2;
      for (let dy = -bound; dy <= bound; dy++) {
        for (let dx = -bound; dx <= bound; dx++) {
          const lx = dx * ca + dy * sa;
          const ly = -dx * sa + dy * ca;
          const d = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
          if (d > 1.0) continue;
          const edge = Math.min(1, (1 - d) * 3.5);
          const shade = 0.85 + 0.25 * (1 - d);
          this.blendPixel(
            Math.round(cx + dx),
            Math.round(cy + dy),
            rgb[0] * shade,
            rgb[1] * shade,
            rgb[2] * shade,
            alpha * edge
          );
        }
      }
    },
    drawBlade(x0, y0, angle, length, baseWidth, tipWidth, curve, colBase, colTip, alpha = 1) {
      const steps = Math.max(24, Math.ceil(length * 1.4));
      const dx0 = Math.cos(angle);
      const dy0 = Math.sin(angle);
      const nx = -dy0;
      const ny = dx0;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const bend = curve * t * t * length * 0.36;
        const cx = x0 + dx0 * length * t + nx * bend;
        const cy = y0 + dy0 * length * t + ny * bend;
        const halfW = lerp(baseWidth, tipWidth, Math.pow(t, 0.85)) * 0.5;
        const rgb = mixRGB(colBase, colTip, t);
        const span = Math.ceil(halfW) + 1;
        for (let o = -span; o <= span; o++) {
          const dist = Math.abs(o);
          const edge = Math.max(0, Math.min(1, halfW + 0.6 - dist));
          if (edge <= 0) continue;
          const shade = 0.86 + 0.22 * (1 - dist / (halfW + 1));
          const px = Math.round(cx + nx * o);
          const py = Math.round(cy + ny * o);
          this.blendPixel(px, py, rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, alpha * edge);
        }
      }
    }
  };
}

// ---------------------------------------------------------------------------
// 1. Terrain & Surface-Print Textures + Normal Maps (512x512 seamless)
// ---------------------------------------------------------------------------
function generateTerrainPair(baseName, seed, normalStrength, paletteFn) {
  const S = 512;
  const rgba = new Uint8Array(S * S * 4);
  const heights = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const n1 = fbmTile(u, v, 6, 4, seed);
      const n2 = fbmTile(u, v, 18, 3, seed + 313);
      const micro = fbmTile(u, v, 64, 2, seed + 701);
      const res = paletteFn(u, v, n1, n2, micro);
      const idx = (y * S + x) * 4;
      rgba[idx] = clampByte(res.rgb[0]);
      rgba[idx + 1] = clampByte(res.rgb[1]);
      rgba[idx + 2] = clampByte(res.rgb[2]);
      rgba[idx + 3] = 255;
      heights[y * S + x] = res.h;
    }
  }
  writePNG(path.join(TEX_DIR, `${baseName}.png`), S, S, rgba);
  writeNormalMapFromHeight(`${baseName}_n.png`, S, heights, normalStrength);
}

console.log('Generating sunlit PBR terrain & surface-print textures + normal maps...');

generateTerrainPair('terrain_meadow', 101, 2.2, (_u, _v, n1, n2, micro) => {
  const base = mixRGB([84, 118, 52], [136, 166, 76], n1);
  const dry = mixRGB(base, [168, 156, 94], Math.max(0, n2 - 0.54) * 1.35);
  const detail = 0.88 + micro * 0.24;
  return { rgb: [dry[0] * detail, dry[1] * detail, dry[2] * detail], h: n1 * 0.5 + n2 * 0.35 + micro * 0.15 };
});

generateTerrainPair('terrain_forest', 202, 3.0, (_u, _v, n1, n2, micro) => {
  // Brighter natural woodland moss & pine-needle floor (no muddy dark brown!)
  const dirt = mixRGB([102, 86, 60], [134, 112, 76], n1);
  const moss = mixRGB([66, 96, 48], [102, 134, 64], n2);
  const mix = mixRGB(dirt, moss, Math.min(1, Math.max(0, (n2 - 0.36) * 2.0)));
  const needles = micro > 0.7 ? [mix[0] + 22, mix[1] + 12, mix[2]] : mix;
  const detail = 0.86 + micro * 0.28;
  return { rgb: [needles[0] * detail, needles[1] * detail, needles[2] * detail], h: n1 * 0.45 + n2 * 0.35 + micro * 0.2 };
});

generateTerrainPair('terrain_snow', 303, 1.8, (_u, _v, n1, n2, micro) => {
  const shade = mixRGB([206, 218, 232], [244, 248, 252], n1);
  const sparkle = micro > 0.84 ? 12 : (n2 - 0.5) * 16;
  return { rgb: [shade[0] + sparkle, shade[1] + sparkle, shade[2] + sparkle * 1.04], h: n1 * 0.6 + n2 * 0.3 + micro * 0.1 };
});

generateTerrainPair('terrain_sand', 404, 2.5, (u, v, n1, n2, micro) => {
  const ripple = Math.sin((u * 16 + n1 * 1.9 + v * 2) * Math.PI * 2) * 0.5 + 0.5;
  const base = mixRGB([184, 162, 122], [220, 198, 154], n1 * 0.55 + ripple * 0.45);
  const speckle = (micro - 0.5) * 24 + (n2 - 0.5) * 16;
  return { rgb: [base[0] + speckle, base[1] + speckle * 0.94, base[2] + speckle * 0.82], h: ripple * 0.55 + n1 * 0.3 + micro * 0.15 };
});

generateTerrainPair('terrain_rock', 505, 4.4, (_u, _v, n1, n2, micro) => {
  const cracks = Math.abs(n2 - 0.5) < 0.048 ? 0.66 : 1.0;
  const slate = mixRGB([96, 102, 104], [154, 158, 158], n1);
  const lichen = n2 > 0.68 ? mixRGB(slate, [118, 130, 88], 0.48) : slate;
  const detail = (0.84 + micro * 0.3) * cracks;
  return { rgb: [lichen[0] * detail, lichen[1] * detail, lichen[2] * detail], h: (n1 * 0.5 + n2 * 0.35 + micro * 0.15) * cracks };
});

generateTerrainPair('terrain_concrete', 606, 2.8, (u, v, n1, n2, micro) => {
  const seamX = Math.min(u % 0.5, 0.5 - (u % 0.5)) < 0.005;
  const seamY = Math.min(v % 0.5, 0.5 - (v % 0.5)) < 0.005;
  const seam = seamX || seamY ? 0.72 : 1.0;
  const base = mixRGB([128, 126, 120], [176, 173, 162], n1);
  const grime = mixRGB(base, [96, 92, 82], Math.max(0, n2 - 0.56) * 1.0);
  const detail = (0.86 + micro * 0.24) * seam;
  return { rgb: [grime[0] * detail, grime[1] * detail, grime[2] * detail], h: (n1 * 0.4 + n2 * 0.35 + micro * 0.25) * seam };
});

generateTerrainPair('terrain_rust', 707, 3.6, (_u, _v, n1, n2, micro) => {
  const base = mixRGB([98, 56, 38], [164, 92, 54], n1);
  const paint = n2 > 0.66 ? mixRGB(base, [118, 128, 122], (n2 - 0.66) * 2.2) : base;
  const detail = 0.84 + micro * 0.32;
  return { rgb: [paint[0] * detail, paint[1] * detail, paint[2] * detail], h: n1 * 0.45 + n2 * 0.35 + micro * 0.2 };
});

// Deep fissured tree bark albedo + normal map
generateTerrainPair('bark', 808, 4.8, (u, v, n1, n2, micro) => {
  const furrow = Math.abs(Math.sin((u * 14 + n1 * 1.4) * Math.PI * 2));
  const vert = fbmTile(u * 1.0, v * 0.5, 16, 3, 819);
  const h = furrow * 0.6 + vert * 0.25 + micro * 0.15;
  const base = mixRGB([68, 52, 38], [116, 94, 72], h);
  const moss = n2 > 0.72 ? mixRGB(base, [82, 108, 60], 0.45) : base;
  return { rgb: moss, h };
});

// ---------------------------------------------------------------------------
// 2. High-Density Botanical & Ghillie Alpha-Cutout Cards (512x512 RGBA)
// ---------------------------------------------------------------------------
console.log('Generating lush botanical, tree canopy, fern, bush & ghillie alpha cards...');

function genGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(1111);
  for (let i = 0; i < 110; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 290;
    const y0 = S - 4 - rng() * 26;
    const spread = (rng() - 0.5) * 1.25;
    const angle = -Math.PI * 0.5 + spread;
    const len = 175 + rng() * 290;
    const bw = 12 + rng() * 14;
    const curve = (spread >= 0 ? 1 : -1) * (0.2 + rng() * 0.72);
    const tone = rng();
    const base = tone > 0.25 ? [66 + rng() * 28, 98 + rng() * 34, 38 + rng() * 18] : [92, 98, 48];
    const tip = tone > 0.28 ? [144 + rng() * 42, 178 + rng() * 36, 76 + rng() * 26] : [188, 174, 108];
    c.drawBlade(x0, y0, angle, len, bw, 1.5, curve, base, tip, 0.99);
  }
  writePNG(path.join(TEX_DIR, 'grass_tuft.png'), S, S, c.data);
}

function genDryGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(2222);
  for (let i = 0; i < 130; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 290;
    const y0 = S - 6 - rng() * 28;
    const spread = (rng() - 0.5) * 1.5;
    const angle = -Math.PI * 0.5 + spread;
    const len = 160 + rng() * 310;
    const bw = 8 + rng() * 10;
    const curve = (rng() - 0.5) * 0.92;
    const v = rng();
    const base = v > 0.3 ? [126 + rng() * 26, 114 + rng() * 24, 68 + rng() * 20] : [96, 104, 54];
    const tip = v > 0.22 ? [216 + rng() * 28, 198 + rng() * 26, 138 + rng() * 26] : [162, 166, 98];
    c.drawBlade(x0, y0, angle, len, bw, 1.2, curve, base, tip, 0.99);
  }
  writePNG(path.join(TEX_DIR, 'dry_grass_tuft.png'), S, S, c.data);
}

function genWildflowerTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(2525);
  for (let i = 0; i < 115; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 290;
    const y0 = S - 6 - rng() * 24;
    const spread = (rng() - 0.5) * 1.3;
    const angle = -Math.PI * 0.5 + spread;
    const len = 175 + rng() * 285;
    const curve = (rng() - 0.5) * 0.75;
    const v = rng();
    const base = v > 0.45 ? [86, 114, 48] : [118, 108, 62];
    const tip = v > 0.45 ? [154, 182, 86] : [206, 188, 126];
    c.drawBlade(x0, y0, angle, len, 10 + rng() * 8, 1.4, curve, base, tip, 0.98);
    // Tiny daisies & golden wildflowers at reed tips (Steam Screenshot 0!)
    if (rng() < 0.22) {
      const fx = x0 + Math.cos(angle) * len * 0.95 + -Math.sin(angle) * curve * len * 0.32;
      const fy = y0 + Math.sin(angle) * len * 0.95 + Math.cos(angle) * curve * len * 0.32;
      const isYellow = rng() < 0.42;
      c.drawDisc(fx, fy, 11, 11, 0, isYellow ? [242, 208, 86] : [245, 244, 232], 0.95);
      c.drawDisc(fx, fy, 4.5, 4.5, 0, isYellow ? [188, 136, 36] : [232, 194, 72], 1.0);
    }
  }
  writePNG(path.join(TEX_DIR, 'wildflower_tuft.png'), S, S, c.data);
}

function genPineBranch() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(3333);
  for (let s = 0; s < 12; s++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 180;
    const y0 = S - 10 - rng() * 24;
    const stemAngle = -Math.PI * 0.5 + (rng() - 0.5) * 1.25;
    const stemLen = 210 + rng() * 240;
    c.drawBlade(x0, y0, stemAngle, stemLen, 10, 2, (rng() - 0.5) * 0.4, [58, 66, 38], [80, 102, 48], 0.98);
    for (let k = 0; k < 24; k++) {
      const t = 0.12 + (k / 24) * 0.86;
      const sx = x0 + Math.cos(stemAngle) * stemLen * t;
      const sy = y0 + Math.sin(stemAngle) * stemLen * t;
      for (const side of [-1, 1]) {
        const na = stemAngle + side * (0.5 + rng() * 0.58);
        const nlen = (46 + rng() * 76) * (1 - t * 0.3);
        const bright = rng();
        const bCol = bright > 0.3 ? [46 + rng() * 24, 80 + rng() * 28, 36 + rng() * 14] : [68, 106, 44];
        const tCol = bright > 0.3 ? [94 + rng() * 34, 134 + rng() * 36, 56 + rng() * 18] : [132, 166, 68];
        c.drawBlade(sx, sy, na, nlen, 12 + rng() * 6, 2.0, (rng() - 0.5) * 0.3, bCol, tCol, 0.98);
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'pine_branch.png'), S, S, c.data);
}

function genFernCluster() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(3636);
  for (let s = 0; s < 9; s++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 140;
    const y0 = S - 8;
    const stemAngle = -Math.PI * 0.5 + (rng() - 0.5) * 1.45;
    const stemLen = 220 + rng() * 250;
    const curve = (stemAngle > -Math.PI * 0.5 ? 1 : -1) * (0.35 + rng() * 0.45);
    c.drawBlade(x0, y0, stemAngle, stemLen, 9, 2, curve, [46, 78, 32], [86, 134, 52], 0.98);
    const dx0 = Math.cos(stemAngle);
    const dy0 = Math.sin(stemAngle);
    const nx = -dy0;
    const ny = dx0;
    for (let k = 2; k < 22; k++) {
      const t = k / 22;
      const bend = curve * t * t * stemLen * 0.36;
      const sx = x0 + dx0 * stemLen * t + nx * bend;
      const sy = y0 + dy0 * stemLen * t + ny * bend;
      const leafL = (72 * Math.sin(t * Math.PI) + 18) * (0.85 + rng() * 0.3);
      for (const side of [-1, 1]) {
        const la = stemAngle + side * (1.05 + rng() * 0.2);
        c.drawBlade(sx, sy, la, leafL, 18, 2.5, side * 0.15, [52, 92, 36], [108, 162, 62], 0.97);
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'fern_cluster.png'), S, S, c.data);
}

function genBushFoliage() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4141);
  // Woody branches radiating upward
  for (let b = 0; b < 8; b++) {
    c.drawBlade(
      S * 0.5 + (rng() - 0.5) * 90,
      S - 6,
      -Math.PI * 0.5 + (rng() - 0.5) * 1.15,
      190 + rng() * 190,
      14,
      3,
      (rng() - 0.5) * 0.5,
      [70, 56, 38],
      [94, 78, 52],
      0.95
    );
  }
  // Dense layered leafy bush clusters (chest-high hiding shrubs!)
  for (let i = 0; i < 360; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.65) * 205;
    const cx = S * 0.5 + Math.cos(a) * r;
    const cy = S * 0.56 + Math.sin(a) * r * 0.82;
    if (cy > S - 8 || cy < 18 || cx < 18 || cx > S - 18) continue;
    const shade = 0.58 + (1 - cy / S) * 0.52 + (rng() - 0.5) * 0.18;
    const col = [
      clampByte((62 + rng() * 28) * shade),
      clampByte((102 + rng() * 34) * shade),
      clampByte((42 + rng() * 18) * shade)
    ];
    c.drawDisc(cx, cy, 14 + rng() * 24, 9 + rng() * 15, rng() * Math.PI, col, 0.96);
  }
  writePNG(path.join(TEX_DIR, 'bush_foliage.png'), S, S, c.data);
}

function genPineCanopy() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4242);
  const cx = S * 0.5;
  const cy = S * 0.5;
  // Jagged organic radiating evergreen pine boughs (replaces traffic-cone trees!)
  for (let b = 0; b < 18; b++) {
    const angle = (b / 18) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const len = 145 + rng() * 98;
    c.drawBlade(cx, cy, angle, len, 13, 3, (rng() - 0.5) * 0.3, [54, 44, 32], [44, 66, 36], 0.96);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let k = 2; k < 22; k++) {
      const t = k / 22;
      const sx = cx + dx * len * t;
      const sy = cy + dy * len * t;
      for (const side of [-1, 1]) {
        const na = angle + side * (0.65 + rng() * 0.45);
        const nlen = (54 * (1 - t * 0.48) + 18) * (0.8 + rng() * 0.4);
        const sun = 0.72 + t * 0.45 + (rng() - 0.5) * 0.16;
        c.drawBlade(
          sx,
          sy,
          na,
          nlen,
          14,
          2.2,
          (rng() - 0.5) * 0.25,
          [38 * sun, 68 * sun, 38 * sun],
          [72 * sun, 108 * sun, 56 * sun],
          0.96
        );
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'pine_canopy.png'), S, S, c.data);
}

function genOakCanopy() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4343);
  const cx = S * 0.5;
  const cy = S * 0.5;
  // Soft inner shadow twig core
  for (let b = 0; b < 10; b++) {
    c.drawBlade(cx, cy, (b / 10) * Math.PI * 2 + rng() * 0.3, 120 + rng() * 80, 12, 3, (rng() - 0.5) * 0.4, [66, 52, 38], [80, 66, 48], 0.9);
  }
  // Multi-tone sunlit deciduous leaf clusters
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.6) * 218;
    const lx = cx + Math.cos(a) * r;
    const ly = cy + Math.sin(a) * r;
    const sun = 0.68 + (1 - r / 240) * 0.25 + (1 - ly / S) * 0.28 + (rng() - 0.5) * 0.18;
    const autumn = rng() < 0.14;
    const col = autumn
      ? [clampByte(162 * sun), clampByte(138 * sun), clampByte(58 * sun)]
      : [clampByte((78 + rng() * 26) * sun), clampByte((118 + rng() * 34) * sun), clampByte((48 + rng() * 18) * sun)];
    c.drawDisc(lx, ly, 16 + rng() * 22, 11 + rng() * 14, rng() * Math.PI, col, 0.96);
  }
  writePNG(path.join(TEX_DIR, 'oak_canopy.png'), S, S, c.data);
}

function genRockStrips() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4444);
  for (let i = 0; i < 78; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 270;
    const y0 = S - 6 - rng() * 36;
    const spread = (rng() - 0.5) * 1.2;
    const angle = -Math.PI * 0.5 + spread;
    const len = 155 + rng() * 290;
    const bw = 15 + rng() * 22;
    const curve = (rng() - 0.5) * 0.7;
    const dark = rng();
    const base = dark > 0.35 ? [78 + rng() * 24, 82 + rng() * 24, 82 + rng() * 24] : [86, 78, 62];
    const tip = dark > 0.35 ? [132 + rng() * 30, 134 + rng() * 28, 132 + rng() * 26] : [122, 126, 98];
    c.drawBlade(x0, y0, angle, len, bw, 4 + rng() * 6, curve, base, tip, 0.98);
  }
  writePNG(path.join(TEX_DIR, 'rock_strips.png'), S, S, c.data);
}

function genSnowTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(5555);
  for (let i = 0; i < 96; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 260;
    const y0 = S - 8 - rng() * 26;
    const spread = (rng() - 0.5) * 1.4;
    const angle = -Math.PI * 0.5 + spread;
    const len = 160 + rng() * 280;
    const bw = 11 + rng() * 14;
    const curve = (rng() - 0.5) * 0.75;
    const isDark = rng() < 0.16;
    const base = isDark ? [116, 126, 138] : [196, 206, 218];
    const tip = isDark ? [208, 218, 230] : [244, 248, 252];
    c.drawBlade(x0, y0, angle, len, bw, 2.2, curve, base, tip, 0.98);
  }
  writePNG(path.join(TEX_DIR, 'snow_tuft.png'), S, S, c.data);
}

genGrassTuft();
genDryGrassTuft();
genWildflowerTuft();
genPineBranch();
genFernCluster();
genBushFoliage();
genPineCanopy();
genOakCanopy();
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
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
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
  for (let i = 0; i < n; i++) out[i] = fn(i / SAMPLE_RATE, i, rng);
  return out;
}

console.log('Generating WAV audio effects...');

writeWAV('rifle_shot.wav', makeSamples(1.45, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const crack = t < 0.04 ? noise * Math.exp(-t * 95) * 1.15 : 0;
  const boom = Math.sin(2 * Math.PI * (52 + 120 * Math.exp(-t * 28)) * t) * Math.exp(-t * 11) * 0.72;
  const blast = noise * Math.exp(-t * 10.5) * 0.48;
  const echo1 = t > 0.24 ? noise * Math.exp(-(t - 0.24) * 5.2) * 0.24 : 0;
  const echo2 = t > 0.56 ? noise * Math.exp(-(t - 0.56) * 3.8) * 0.12 : 0;
  return Math.tanh((crack + boom + blast + echo1 + echo2) * 1.25) * 0.92;
}));

writeWAV('rifle_suppressed.wav', makeSamples(0.45, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const thump = Math.sin(2 * Math.PI * (145 * Math.exp(-t * 18) + 60) * t) * Math.exp(-t * 22) * 0.55;
  const puff = noise * Math.exp(-t * 28) * 0.35;
  const clack = t > 0.08 ? Math.sin(2 * Math.PI * 1650 * (t - 0.08)) * Math.exp(-(t - 0.08) * 120) * 0.14 : 0;
  return Math.tanh(thump + puff + clack) * 0.8;
}));

writeWAV('bolt_cycle.wav', makeSamples(0.85, (t, _i, rng) => {
  const noise = rng() * 2 - 1;
  const lift = t < 0.12 ? (noise * 0.28 + Math.sin(2 * Math.PI * 1100 * t) * 0.22) * Math.exp(-t * 32) : 0;
  const pull = t >= 0.18 && t < 0.38 ? (noise * 0.32 + Math.sin(2 * Math.PI * 760 * t) * 0.12) * Math.exp(-(t - 0.18) * 14) : 0;
  const brass = t >= 0.40 && t < 0.62 ? Math.sin(2 * Math.PI * 4150 * (t - 0.40)) * Math.exp(-(t - 0.40) * 35) * 0.16 : 0;
  const lock = t >= 0.56 ? (noise * 0.3 + Math.sin(2 * Math.PI * 980 * (t - 0.56)) * 0.25) * Math.exp(-(t - 0.56) * 34) : 0;
  return (lift + pull + brass + lock) * 0.78;
}));

writeWAV('bullet_whizz.wav', makeSamples(0.32, (t, _i, rng) => {
  const env = Math.sin(Math.min(1, t / 0.32) * Math.PI);
  const doppler = 2400 - t * 5200;
  const tone = Math.sin(2 * Math.PI * Math.max(220, doppler) * t) * 0.22;
  const air = (rng() * 2 - 1) * 0.42;
  return (tone + air) * env * 0.65;
}));

writeWAV('hit_confirm.wav', makeSamples(0.18, (t, _i, rng) => {
  const thud = Math.sin(2 * Math.PI * (160 * Math.exp(-t * 25) + 70) * t) * Math.exp(-t * 28) * 0.7;
  const snap = (rng() * 2 - 1) * Math.exp(-t * 55) * 0.3;
  return (thud + snap) * 0.8;
}));

writeWAV('headshot_confirm.wav', makeSamples(0.32, (t, _i, rng) => {
  const ping = (Math.sin(2 * Math.PI * 1950 * t) + 0.5 * Math.sin(2 * Math.PI * 2920 * t)) * Math.exp(-t * 16) * 0.45;
  const crack = (rng() * 2 - 1) * Math.exp(-t * 70) * 0.35;
  return (ping + crack) * 0.85;
}));

writeWAV('scope_click.wav', makeSamples(0.06, (t, _i, rng) => {
  return (Math.sin(2 * Math.PI * 2400 * t) * 0.38 + (rng() * 2 - 1) * 0.24) * Math.exp(-t * 95);
}));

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

writeWAV('uav_ping.wav', makeSamples(0.65, (t) => {
  const b1 = Math.sin(2 * Math.PI * 1046 * t) * Math.exp(-t * 7.5) * 0.45;
  const b2 = t > 0.18 ? Math.sin(2 * Math.PI * 1318 * (t - 0.18)) * Math.exp(-(t - 0.18) * 6.5) * 0.3 : 0;
  return (b1 + b2) * 0.8;
}));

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

console.log(`Done! Generated ${manifest.textures.length} textures (incl. normal maps & canopies) and ${manifest.audio.length} audio files.`);
