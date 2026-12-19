/**
 * Zero-dependency deterministic Multi-Channel PBR & Botanical asset generator.
 * Generates:
 *  - Seamless 512x512 Albedo + Sobel Normal (*_n.png) + Roughness (*_r.png) maps
 *    with ridged multi-octave granite strata (zero cow-print artifacts!)
 *  - Weathered grey-brown fissured tree bark (bark.png / bark_n.png / bark_r.png)
 *  - Tileable dual-wave water normal map (water_normals.png) for THREE.Water
 *  - High-detail serrated alpha-cutout botanical cards (ferns, oak/pine sprigs, shrubs, wildflowers)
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
// Deterministic PRNG & Tileable Noise (Value + Ridged fBm + Voronoi)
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

function ridgedFbmTile(u, v, baseFreq, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    const n = tileableNoise(u, v, freq, seed + i * 131);
    const r = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += r * r * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// Tileable Voronoi edge distance for authentic fractured granite/slate rock
function voronoiEdgeTile(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 99;
  let d2 = 99;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const px = cx + hash2i(cx, cy, seed, cells) * 0.85 + 0.075;
      const py = cy + hash2i(cx, cy, seed + 59, cells) * 0.85 + 0.075;
      const dist = Math.hypot(x - px, y - py);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return Math.min(1, (d2 - d1) * 2.2);
}

// ---------------------------------------------------------------------------
// Minimal Pure-JS PNG Encoder (RGBA 8-bit)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePNG(filePath, width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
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

function writeNormalMapFromHeight(fileName, S, heights, strength = 2.6) {
  const rgba = new Uint8Array(S * S * 4);
  const sample = (x, y) => heights[(((y % S) + S) % S) * S + (((x % S) + S) % S)];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx =
        (sample(x + 1, y - 1) + 2 * sample(x + 1, y) + sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x - 1, y) + sample(x - 1, y + 1))) * strength;
      const dy =
        (sample(x - 1, y + 1) + 2 * sample(x, y + 1) + sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x, y - 1) + sample(x + 1, y - 1))) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * S + x) * 4;
      rgba[idx] = clampByte((nx * inv * 0.5 + 0.5) * 255);
      rgba[idx + 1] = clampByte((ny * inv * 0.5 + 0.5) * 255);
      rgba[idx + 2] = clampByte((nz * inv * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }
  writePNG(path.join(TEX_DIR, fileName), S, S, rgba);
}

function writeGrayMap(fileName, S, values) {
  const rgba = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const b = clampByte(values[i] * 255);
    rgba[i * 4] = b;
    rgba[i * 4 + 1] = b;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  writePNG(path.join(TEX_DIR, fileName), S, S, rgba);
}

// ---------------------------------------------------------------------------
// Raster Helper for RGBA Foliage Cards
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
    drawLeaf(cx, cy, length, width, angle, colBase, colTip, alpha = 0.97) {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const bound = Math.ceil(Math.max(length, width)) + 2;
      for (let dy = -bound; dy <= bound; dy++) {
        for (let dx = -bound; dx <= bound; dx++) {
          const lx = dx * ca + dy * sa;
          const ly = -dx * sa + dy * ca;
          const u = lx / length; // -1..1 along leaf axis
          if (u < -1 || u > 1) continue;
          const t = (u + 1) * 0.5;
          // Pointed natural serrated leaf silhouette
          const profile = Math.sin(t * Math.PI) * (0.85 + 0.15 * Math.sin(t * 22.0));
          const maxW = width * profile;
          if (Math.abs(ly) > maxW) continue;
          const edge = Math.min(1, (maxW - Math.abs(ly)) * 0.9 + 0.25);
          const vein = Math.abs(ly) < 1.1 ? 0.88 : 1.0 + 0.1 * Math.cos((ly / Math.max(1, maxW)) * Math.PI);
          const rgb = mixRGB(colBase, colTip, t);
          this.blendPixel(
            Math.round(cx + dx),
            Math.round(cy + dy),
            rgb[0] * vein,
            rgb[1] * vein,
            rgb[2] * vein,
            alpha * edge
          );
        }
      }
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
          const shade = 0.86 + 0.22 * (1 - d);
          this.blendPixel(Math.round(cx + dx), Math.round(cy + dy), rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, alpha * edge);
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
          this.blendPixel(Math.round(cx + nx * o), Math.round(cy + ny * o), rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, alpha * edge);
        }
      }
    }
  };
}

// ---------------------------------------------------------------------------
// 1. Multi-Channel PBR Maps: Albedo + Normal (*_n.png) + Roughness (*_r.png)
// ---------------------------------------------------------------------------
function generatePBRTriplet(baseName, seed, normalStrength, paletteFn) {
  const S = 512;
  const rgba = new Uint8Array(S * S * 4);
  const heights = new Float32Array(S * S);
  const roughs = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const n1 = fbmTile(u, v, 8, 4, seed);
      const n2 = fbmTile(u, v, 24, 3, seed + 313);
      const micro = fbmTile(u, v, 72, 2, seed + 701);
      const ridge = ridgedFbmTile(u, v, 10, 4, seed + 911);
      const res = paletteFn(u, v, n1, n2, micro, ridge);
      const idx = (y * S + x) * 4;
      rgba[idx] = clampByte(res.rgb[0]);
      rgba[idx + 1] = clampByte(res.rgb[1]);
      rgba[idx + 2] = clampByte(res.rgb[2]);
      rgba[idx + 3] = 255;
      heights[y * S + x] = res.h;
      roughs[y * S + x] = res.r;
    }
  }
  writePNG(path.join(TEX_DIR, `${baseName}.png`), S, S, rgba);
  writeNormalMapFromHeight(`${baseName}_n.png`, S, heights, normalStrength);
  writeGrayMap(`${baseName}_r.png`, S, roughs);
}

console.log('Generating multi-channel PBR triplets (Albedo + Normal + Roughness)...');

generatePBRTriplet('terrain_meadow', 101, 2.0, (_u, _v, n1, n2, micro) => {
  const base = mixRGB([76, 108, 48], [122, 152, 68], n1);
  const dry = mixRGB(base, [156, 142, 86], Math.max(0, n2 - 0.56) * 1.25);
  const grain = 0.88 + micro * 0.24;
  return {
    rgb: [dry[0] * grain, dry[1] * grain, dry[2] * grain],
    h: n1 * 0.45 + n2 * 0.35 + micro * 0.2,
    r: 0.82 + (1 - n2) * 0.14
  };
});

generatePBRTriplet('terrain_forest', 202, 2.6, (_u, _v, n1, n2, micro) => {
  const loam = mixRGB([96, 80, 56], [128, 108, 76], n1);
  const moss = mixRGB([62, 92, 46], [96, 126, 62], n2);
  const leafLitter = micro > 0.68 ? [136, 102, 64] : mixRGB(loam, moss, Math.min(1, Math.max(0, (n2 - 0.35) * 1.9)));
  const detail = 0.86 + micro * 0.28;
  return {
    rgb: [leafLitter[0] * detail, leafLitter[1] * detail, leafLitter[2] * detail],
    h: n1 * 0.42 + n2 * 0.34 + micro * 0.24,
    r: 0.86 + micro * 0.1
  };
});

generatePBRTriplet('terrain_snow', 303, 1.5, (_u, _v, n1, n2, micro) => {
  const shade = mixRGB([204, 216, 232], [244, 248, 252], n1);
  const sparkle = micro > 0.86 ? 12 : (n2 - 0.5) * 12;
  return {
    rgb: [shade[0] + sparkle, shade[1] + sparkle, shade[2] + sparkle * 1.05],
    h: n1 * 0.55 + n2 * 0.3 + micro * 0.15,
    r: micro > 0.86 ? 0.32 : 0.68 + n1 * 0.18
  };
});

generatePBRTriplet('terrain_sand', 404, 2.1, (u, v, n1, n2, micro) => {
  const ripple = Math.sin((u * 18 + n1 * 1.8 + v * 2.0) * Math.PI * 2) * 0.5 + 0.5;
  const base = mixRGB([178, 156, 118], [216, 194, 152], n1 * 0.5 + ripple * 0.5);
  const speckle = (micro - 0.5) * 20 + (n2 - 0.5) * 14;
  return {
    rgb: [base[0] + speckle, base[1] + speckle * 0.94, base[2] + speckle * 0.84],
    h: ripple * 0.5 + n1 * 0.3 + micro * 0.2,
    r: 0.85 + micro * 0.12
  };
});

// High-frequency fractured granite & slate strata (eliminates cow-print blobs!)
generatePBRTriplet('terrain_rock', 505, 4.2, (u, v, n1, n2, micro, ridge) => {
  const crack1 = voronoiEdgeTile(u + n1 * 0.06, v + n2 * 0.04, 6, 513);
  const crack2 = voronoiEdgeTile(u * 2.0 + micro * 0.03, v * 2.0, 10, 577);
  const strata = Math.sin((v * 22 + n1 * 2.8) * Math.PI * 2) * 0.5 + 0.5;
  const crevice = Math.min(1, crack1 * 0.72 + crack2 * 0.28);
  const stoneBase = mixRGB([84, 88, 90], [142, 146, 146], ridge * 0.52 + strata * 0.22 + micro * 0.26);
  const mineral = mixRGB(stoneBase, [164, 162, 154], Math.max(0, micro - 0.65) * 1.8);
  const mossPatch = Math.max(0, (n1 - 0.58) * 1.6) * (crevice < 0.38 ? 1.0 : 0.35);
  const finalCol = mixRGB(mineral, [84, 104, 64], Math.min(0.65, mossPatch));
  const ao = 0.58 + crevice * 0.42;
  return {
    rgb: [finalCol[0] * ao, finalCol[1] * ao, finalCol[2] * ao],
    h: (ridge * 0.42 + strata * 0.18 + micro * 0.2) * (0.4 + crevice * 0.6),
    r: 0.62 + (1 - strata) * 0.18 + mossPatch * 0.22
  };
});

generatePBRTriplet('terrain_concrete', 606, 2.5, (u, v, n1, n2, micro) => {
  const seamX = Math.min(u % 0.5, 0.5 - (u % 0.5)) < 0.004;
  const seamY = Math.min(v % 0.5, 0.5 - (v % 0.5)) < 0.004;
  const seam = seamX || seamY ? 0.7 : 1.0;
  const base = mixRGB([124, 122, 116], [170, 166, 156], n1 * 0.7 + micro * 0.3);
  const stain = mixRGB(base, [94, 90, 82], Math.max(0, n2 - 0.55) * 1.0);
  return {
    rgb: [stain[0] * seam, stain[1] * seam, stain[2] * seam],
    h: (n1 * 0.4 + n2 * 0.3 + micro * 0.3) * seam,
    r: 0.78 + n2 * 0.16
  };
});

generatePBRTriplet('terrain_rust', 707, 3.4, (_u, _v, n1, n2, micro, ridge) => {
  const oxide = mixRGB([96, 56, 38], [160, 90, 52], n1 * 0.6 + ridge * 0.4);
  const steel = n2 > 0.64 ? mixRGB(oxide, [118, 126, 124], (n2 - 0.64) * 2.4) : oxide;
  const detail = 0.84 + micro * 0.3;
  return {
    rgb: [steel[0] * detail, steel[1] * detail, steel[2] * detail],
    h: n1 * 0.35 + ridge * 0.4 + micro * 0.25,
    r: n2 > 0.64 ? 0.48 : 0.84
  };
});

// Brighter weathered grey-brown pine/oak bark (no pitch-black tree trunks!)
generatePBRTriplet('bark', 808, 4.2, (u, v, n1, n2, micro, ridge) => {
  const plate = ridgedFbmTile(u * 1.6, v * 0.45, 10, 4, 819);
  const furrow = Math.abs(Math.sin((u * 12 + n1 * 1.2) * Math.PI * 2));
  const h = plate * 0.48 + furrow * 0.34 + micro * 0.18;
  const base = mixRGB([88, 74, 58], [148, 128, 104], h);
  const lichen = n2 > 0.7 ? mixRGB(base, [114, 130, 92], 0.48) : base;
  return {
    rgb: lichen,
    h,
    r: 0.9 + micro * 0.08
  };
});

// Seamless tileable dual-wave normal map for reflective THREE.Water!
console.log('Generating animated water_normals.png...');
{
  const S = 512;
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const w1 = fbmTile(u, v, 8, 4, 901);
      const w2 = Math.sin((u * 10 + v * 6 + w1 * 1.2) * Math.PI * 2) * 0.5 + 0.5;
      const w3 = Math.sin((u * 4 - v * 14 + w1 * 0.9) * Math.PI * 2) * 0.5 + 0.5;
      h[y * S + x] = w1 * 0.45 + w2 * 0.3 + w3 * 0.25;
    }
  }
  writeNormalMapFromHeight('water_normals.png', S, h, 3.0);
}

// ---------------------------------------------------------------------------
// 2. High-Detail Botanical & Ghillie Alpha Cards (512x512 RGBA)
// ---------------------------------------------------------------------------
console.log('Generating high-detail botanical & ghillie alpha cards...');

function genGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(1111);
  for (let i = 0; i < 120; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 300;
    const y0 = S - 4 - rng() * 22;
    const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.2;
    const len = 185 + rng() * 285;
    const tone = rng();
    const base = tone > 0.24 ? [56 + rng() * 26, 86 + rng() * 30, 34 + rng() * 16] : [86, 92, 46];
    const tip = tone > 0.28 ? [136 + rng() * 38, 170 + rng() * 34, 72 + rng() * 24] : [182, 168, 102];
    c.drawBlade(x0, y0, angle, len, 11 + rng() * 13, 1.3, (rng() - 0.5) * 0.85, base, tip, 0.99);
  }
  writePNG(path.join(TEX_DIR, 'grass_tuft.png'), S, S, c.data);
}

function genDryGrassTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(2222);
  for (let i = 0; i < 140; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 300;
    const y0 = S - 4 - rng() * 24;
    const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.45;
    const len = 165 + rng() * 305;
    const v = rng();
    const base = v > 0.3 ? [118 + rng() * 24, 106 + rng() * 22, 62 + rng() * 18] : [90, 96, 52];
    const tip = v > 0.22 ? [208 + rng() * 26, 190 + rng() * 24, 130 + rng() * 24] : [156, 158, 94];
    c.drawBlade(x0, y0, angle, len, 7 + rng() * 9, 1.0, (rng() - 0.5) * 0.9, base, tip, 0.99);
  }
  writePNG(path.join(TEX_DIR, 'dry_grass_tuft.png'), S, S, c.data);
}

function genWildflowerTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(2525);
  for (let i = 0; i < 120; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 290;
    const y0 = S - 4 - rng() * 22;
    const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.25;
    const len = 180 + rng() * 285;
    const curve = (rng() - 0.5) * 0.72;
    const v = rng();
    const base = v > 0.45 ? [80, 108, 46] : [112, 102, 58];
    const tip = v > 0.45 ? [148, 174, 82] : [198, 180, 120];
    c.drawBlade(x0, y0, angle, len, 9 + rng() * 7, 1.3, curve, base, tip, 0.98);
    if (rng() < 0.2) {
      const fx = x0 + Math.cos(angle) * len * 0.95 - Math.sin(angle) * curve * len * 0.32;
      const fy = y0 + Math.sin(angle) * len * 0.95 + Math.cos(angle) * curve * len * 0.32;
      const yellow = rng() < 0.4;
      for (let p = 0; p < 7; p++) {
        const pa = (p / 7) * Math.PI * 2;
        c.drawDisc(fx + Math.cos(pa) * 7, fy + Math.sin(pa) * 7, 4.5, 2.8, pa, yellow ? [242, 204, 72] : [244, 243, 232], 0.96);
      }
      c.drawDisc(fx, fy, 4, 4, 0, yellow ? [184, 128, 28] : [228, 188, 62], 1.0);
    }
  }
  writePNG(path.join(TEX_DIR, 'wildflower_tuft.png'), S, S, c.data);
}

function genPineBranch() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(3333);
  for (let s = 0; s < 14; s++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 190;
    const y0 = S - 8 - rng() * 20;
    const stemAngle = -Math.PI * 0.5 + (rng() - 0.5) * 1.25;
    const stemLen = 215 + rng() * 235;
    c.drawBlade(x0, y0, stemAngle, stemLen, 9, 2, (rng() - 0.5) * 0.36, [66, 58, 42], [68, 86, 46], 0.98);
    for (let k = 0; k < 28; k++) {
      const t = 0.1 + (k / 28) * 0.88;
      const sx = x0 + Math.cos(stemAngle) * stemLen * t;
      const sy = y0 + Math.sin(stemAngle) * stemLen * t;
      for (const side of [-1, 1]) {
        const na = stemAngle + side * (0.48 + rng() * 0.55);
        const nlen = (42 + rng() * 68) * (1 - t * 0.28);
        const b = rng();
        c.drawBlade(sx, sy, na, nlen, 9 + rng() * 4, 1.4, (rng() - 0.5) * 0.25, b > 0.3 ? [40, 70, 34] : [58, 92, 42], b > 0.3 ? [86, 124, 52] : [122, 154, 66], 0.98);
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'pine_branch.png'), S, S, c.data);
}

function genFernCluster() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(3636);
  for (let s = 0; s < 7; s++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 100;
    const y0 = S - 8;
    const stemAngle = -Math.PI * 0.5 + (rng() - 0.5) * 1.4;
    const stemLen = 250 + rng() * 230;
    const curve = (stemAngle > -Math.PI * 0.5 ? 1 : -1) * (0.3 + rng() * 0.35);
    c.drawBlade(x0, y0, stemAngle, stemLen, 7, 1.5, curve, [46, 76, 32], [82, 124, 48], 0.98);
    const dx0 = Math.cos(stemAngle);
    const dy0 = Math.sin(stemAngle);
    const nx = -dy0;
    const ny = dx0;
    for (let k = 2; k < 24; k++) {
      const t = k / 24;
      const bend = curve * t * t * stemLen * 0.36;
      const sx = x0 + dx0 * stemLen * t + nx * bend;
      const sy = y0 + dy0 * stemLen * t + ny * bend;
      const leafL = (44 * Math.sin(t * Math.PI) + 12) * (0.85 + rng() * 0.3);
      for (const side of [-1, 1]) {
        const la = stemAngle + side * 1.15;
        c.drawLeaf(sx + Math.cos(la) * leafL * 0.65, sy + Math.sin(la) * leafL * 0.65, leafL * 0.75, 11, la, [44, 82, 32], [106, 156, 58], 0.97);
      }
    }
  }
  writePNG(path.join(TEX_DIR, 'fern_cluster.png'), S, S, c.data);
}

function genBushFoliage() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4141);
  for (let b = 0; b < 9; b++) {
    c.drawBlade(S * 0.5 + (rng() - 0.5) * 90, S - 6, -Math.PI * 0.5 + (rng() - 0.5) * 1.15, 200 + rng() * 190, 12, 3, (rng() - 0.5) * 0.45, [76, 62, 46], [100, 86, 62], 0.95);
  }
  for (let i = 0; i < 380; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.62) * 208;
    const cx = S * 0.5 + Math.cos(a) * r;
    const cy = S * 0.54 + Math.sin(a) * r * 0.82;
    if (cy > S - 10 || cy < 16 || cx < 16 || cx > S - 16) continue;
    const shade = 0.62 + (1 - cy / S) * 0.48 + (rng() - 0.5) * 0.16;
    c.drawLeaf(cx, cy, 18 + rng() * 18, 9 + rng() * 8, rng() * Math.PI * 2, [50 * shade, 82 * shade, 36 * shade], [104 * shade, 146 * shade, 60 * shade], 0.97);
  }
  writePNG(path.join(TEX_DIR, 'bush_foliage.png'), S, S, c.data);
}

function genPineCanopy() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4242);
  const cx = S * 0.5;
  const cy = S * 0.5;
  for (let b = 0; b < 22; b++) {
    const angle = (b / 22) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const len = 155 + rng() * 90;
    c.drawBlade(cx, cy, angle, len, 11, 2.5, (rng() - 0.5) * 0.3, [76, 62, 48], [48, 70, 38], 0.96);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let k = 2; k < 28; k++) {
      const t = k / 28;
      const sx = cx + dx * len * t;
      const sy = cy + dy * len * t;
      for (const side of [-1, 1]) {
        const na = angle + side * (0.58 + rng() * 0.48);
        const nlen = (46 * (1 - t * 0.45) + 14) * (0.8 + rng() * 0.35);
        const sun = 0.72 + t * 0.42 + (rng() - 0.5) * 0.14;
        c.drawBlade(sx, sy, na, nlen, 9.5, 1.5, (rng() - 0.5) * 0.2, [38 * sun, 66 * sun, 38 * sun], [76 * sun, 112 * sun, 56 * sun], 0.96);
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
  for (let b = 0; b < 12; b++) {
    c.drawBlade(cx, cy, (b / 12) * Math.PI * 2 + rng() * 0.3, 130 + rng() * 80, 10, 2.5, (rng() - 0.5) * 0.4, [82, 68, 52], [96, 82, 62], 0.9);
  }
  for (let i = 0; i < 460; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.58) * 218;
    const lx = cx + Math.cos(a) * r;
    const ly = cy + Math.sin(a) * r;
    const sun = 0.68 + (1 - r / 240) * 0.26 + (1 - ly / S) * 0.26 + (rng() - 0.5) * 0.16;
    const autumn = rng() < 0.14;
    const bCol = autumn ? [126 * sun, 104 * sun, 44 * sun] : [60 * sun, 92 * sun, 38 * sun];
    const tCol = autumn ? [184 * sun, 152 * sun, 64 * sun] : [114 * sun, 156 * sun, 66 * sun];
    c.drawLeaf(lx, ly, 18 + rng() * 16, 10 + rng() * 7, rng() * Math.PI * 2, bCol, tCol, 0.97);
  }
  writePNG(path.join(TEX_DIR, 'oak_canopy.png'), S, S, c.data);
}

function genRockStrips() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(4444);
  for (let i = 0; i < 86; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 270;
    const y0 = S - 4 - rng() * 32;
    const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.25;
    const len = 155 + rng() * 290;
    const d = rng();
    c.drawBlade(x0, y0, angle, len, 13 + rng() * 20, 3 + rng() * 5, (rng() - 0.5) * 0.68, d > 0.35 ? [78, 82, 82] : [86, 78, 62], d > 0.35 ? [136, 138, 136] : [126, 128, 98], 0.98);
  }
  writePNG(path.join(TEX_DIR, 'rock_strips.png'), S, S, c.data);
}

function genSnowTuft() {
  const S = 512;
  const c = createCanvasBuffer(S);
  const rng = mulberry32(5555);
  for (let i = 0; i < 104; i++) {
    const x0 = S * 0.5 + (rng() - 0.5) * 265;
    const y0 = S - 6 - rng() * 24;
    const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.38;
    const len = 160 + rng() * 280;
    const dark = rng() < 0.16;
    c.drawBlade(x0, y0, angle, len, 10 + rng() * 14, 1.8, (rng() - 0.5) * 0.72, dark ? [116, 126, 138] : [196, 206, 218], dark ? [208, 218, 230] : [244, 248, 252], 0.98);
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
// 3. Audio manifest refresh (preserve existing WAV files)
// ---------------------------------------------------------------------------
const manifest = {
  textures: fs.readdirSync(TEX_DIR).filter((f) => f.endsWith('.png')).sort(),
  audio: fs.readdirSync(AUDIO_DIR).filter((f) => f.endsWith('.wav')).sort(),
  generatedAt: new Date().toISOString()
};
fs.writeFileSync(path.join(AUDIO_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Done! Generated ${manifest.textures.length} multi-channel PBR & botanical textures.`);
