/**
 * High-Resolution Deterministic PBR & Botanical Asset Generator for Unity 6 HDRP 17.
 *
 * Outputs into unity-game/Assets/Resources/:
 *  - textures/*_albedo.png, *_normal.png, *_mask.png  (1024x1024 seamless PBR triplets)
 *    for: terrain_forest, terrain_meadow, terrain_mud, terrain_rock, terrain_snow,
 *         terrain_sand, terrain_concrete, terrain_rubble, terrain_wood, terrain_rust, bark
 *  - textures/*.png  (1024x1024 crisp alpha-cutout botanical & ghillie cards)
 *    for: grass_tuft, dry_grass_tuft, wildflower_tuft, bramble_bush, thorn_shrub,
 *         bush_foliage, fern_cluster, fern_broad, sapling_pine, reeds_tall,
 *         pine_branch, pine_canopy, oak_canopy, ivy_moss_patch, dead_leaves_patch,
 *         autumn_tuft, urban_rubble_strips, rock_strips, snow_tuft
 *  - textures/water_normals.png   (512x512 seamless dual-wave normal map)
 *  - textures/smoke_puff.png      (512x512 soft radial fBm smoke cloud, zero hard edges)
 *  - textures/scope_vignette.png  (512x512 soft lens vignette)
 *  - audio/*.wav                  (copies all 31 WAV files from ../assets/audio/)
 *  - config/*.json                (copies all JSON configs from ../config/)
 *
 * Zero npm dependencies. Run: node scripts/generate-unity-assets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const UNITY_RES = path.join(ROOT, 'unity-game', 'Assets', 'Resources');
const TEX_DIR = path.join(UNITY_RES, 'Textures');
const AUDIO_OUT = path.join(UNITY_RES, 'Audio');
const CONFIG_OUT = path.join(UNITY_RES, 'Config');
const SRC_AUDIO = path.join(ROOT, 'assets', 'audio');
const SRC_CONFIG = path.join(ROOT, 'config');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(AUDIO_OUT, { recursive: true });
fs.mkdirSync(CONFIG_OUT, { recursive: true });

// ---------------------------------------------------------------------------
// Minimal Pure-JS PNG Encoder (RGBA8 / RGB8)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const combined = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crc]);
}

function writePNG(filePath, w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    const srcOff = y * stride;
    for (let x = 0; x < stride; x++) {
      raw[y * (stride + 1) + 1 + x] = rgba[srcOff + x];
    }
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(filePath, png);
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & Tileable Noise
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

function clamp(v, lo = 0, hi = 1) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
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
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

function fbmTile(u, v, baseFreq, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function ridgedFbmTile(u, v, baseFreq, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    const n = tileableNoise(u, v, freq, seed + i * 131);
    const r = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += r * r * amp;
    norm += amp;
    amp *= 0.52;
    freq *= 2;
  }
  return sum / norm;
}

function mixRGB(c1, c2, t) {
  const k = clamp(t);
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k
  ];
}

function buildNormalFromHeight(height, size, strength) {
  const out = new Uint8Array(size * size * 4);
  const hAt = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = hAt(x - 1, y - 1), tc = hAt(x, y - 1), tr = hAt(x + 1, y - 1);
      const ml = hAt(x - 1, y), mr = hAt(x + 1, y);
      const bl = hAt(x - 1, y + 1), bc = hAt(x, y + 1), br = hAt(x + 1, y + 1);
      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, dz);
      const i = (y * size + x) * 4;
      out[i] = Math.round(clamp((-dx * inv) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(clamp((dy * inv) * 0.5 + 0.5) * 255); // OpenGL Y+ normal for Godot
      out[i + 2] = Math.round(clamp((dz * inv) * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

function savePBR(name, size, height, albedoFn, roughFn, normalStrength) {
  const alb = new Uint8Array(size * size * 4);
  const mask = new Uint8Array(size * size * 4);
  const isRust = name === 'terrain_rust';
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const h = height[idx];
      const c = albedoFn(u, v, h, idx);
      const r = clamp(roughFn(u, v, h, idx), 0.06, 0.98);
      const smoothness = clamp(1.0 - r, 0.02, 0.94);
      const ao = clamp(0.45 + h * 0.55, 0.28, 1.0);
      const metal = isRust ? clamp(smoothstep(0.52, 0.88, h) * 0.42, 0, 1) : 0.0;
      const i = idx * 4;
      alb[i] = Math.round(clamp(c[0], 0, 1) * 255);
      alb[i + 1] = Math.round(clamp(c[1], 0, 1) * 255);
      alb[i + 2] = Math.round(clamp(c[2], 0, 1) * 255);
      alb[i + 3] = 255;
      // HDRP MaskMap: R=Metallic, G=AO, B=DetailMask, A=Smoothness
      mask[i] = Math.round(metal * 255);
      mask[i + 1] = Math.round(ao * 255);
      mask[i + 2] = 128;
      mask[i + 3] = Math.round(smoothness * 255);
    }
  }
  const nrm = buildNormalFromHeight(height, size, normalStrength);
  writePNG(path.join(TEX_DIR, `${name}_albedo.png`), size, size, alb);
  writePNG(path.join(TEX_DIR, `${name}_normal.png`), size, size, nrm);
  writePNG(path.join(TEX_DIR, `${name}_mask.png`), size, size, mask);
}

// ---------------------------------------------------------------------------
// 1. High-Res 1024x1024 Seamless PBR Surface Triplets
// ---------------------------------------------------------------------------
function generateAllPBR(SIZE = 1024) {
  console.log(`Generating 11 seamless ${SIZE}x${SIZE} PBR triplets...`);

  // terrain_forest (rich humus, pine needles, mossy patches, twigs)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const base = fbmTile(u, v, 8, 5, 11);
        const micro = fbmTile(u, v, 48, 3, 29);
        const twigs = ridgedFbmTile(u, v, 24, 2, 71);
        h[y * SIZE + x] = base * 0.55 + micro * 0.32 + Math.pow(twigs, 3) * 0.13;
      }
    }
    savePBR('terrain_forest', SIZE, h,
      (u, v, hv) => {
        const moss = smoothstep(0.46, 0.72, fbmTile(u, v, 6, 4, 105));
        const needles = smoothstep(0.55, 0.85, ridgedFbmTile(u, v, 20, 3, 199));
        let col = mixRGB([0.14, 0.10, 0.06], [0.28, 0.21, 0.12], hv);
        col = mixRGB(col, [0.16, 0.27, 0.11], moss * 0.72);
        col = mixRGB(col, [0.34, 0.22, 0.10], needles * 0.45);
        return col;
      },
      (u, v, hv) => 0.94 - hv * 0.12,
      4.5
    );
  }

  // terrain_meadow (lush interwoven grass blades, clover, soil hints)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const patch = fbmTile(u, v, 8, 4, 211);
        const blades = ridgedFbmTile(u, v, 32, 3, 233);
        const fine = fbmTile(u, v, 64, 2, 241);
        h[y * SIZE + x] = patch * 0.42 + blades * 0.36 + fine * 0.22;
      }
    }
    savePBR('terrain_meadow', SIZE, h,
      (u, v, hv) => {
        const dry = smoothstep(0.54, 0.84, fbmTile(u, v, 6, 3, 277));
        const soil = smoothstep(0.14, 0.36, 1.0 - hv);
        let col = mixRGB([0.19, 0.29, 0.10], [0.38, 0.47, 0.18], hv);
        col = mixRGB(col, [0.49, 0.45, 0.22], dry * 0.5);
        col = mixRGB(col, [0.26, 0.21, 0.12], soil * 0.35);
        return col;
      },
      (u, v, hv) => 0.88 - hv * 0.10,
      3.8
    );
  }

  // terrain_mud (damp rutted earth, clay puddles, small pebbles)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const clumps = fbmTile(u, v, 10, 5, 311);
        const ruts = fbmTile(u + Math.sin(v * Math.PI * 2) * 0.05, v, 16, 3, 331);
        const grit = ridgedFbmTile(u, v, 48, 2, 349);
        h[y * SIZE + x] = clumps * 0.5 + ruts * 0.35 + grit * 0.15;
      }
    }
    savePBR('terrain_mud', SIZE, h,
      (u, v, hv) => {
        const damp = 1.0 - smoothstep(0.28, 0.62, hv);
        return mixRGB([0.22, 0.16, 0.11], [0.10, 0.075, 0.05], damp * 0.72);
      },
      (u, v, hv) => lerp(0.22, 0.78, smoothstep(0.25, 0.68, hv)),
      5.2
    );
  }

  // terrain_rock (layered fractured alpine granite strata â€” zero cow-print)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const warp = (fbmTile(u, v, 4, 3, 401) - 0.5) * 0.18;
        const strata = ridgedFbmTile(u * 0.8 + warp, v * 2.0 + warp, 6, 4, 419);
        const cracks = Math.pow(ridgedFbmTile(u, v, 12, 3, 439), 4);
        const grain = fbmTile(u, v, 64, 2, 461);
        h[y * SIZE + x] = clamp(strata * 0.62 + grain * 0.25 + (1.0 - cracks) * 0.13);
      }
    }
    savePBR('terrain_rock', SIZE, h,
      (u, v, hv) => {
        const lichen = smoothstep(0.68, 0.88, fbmTile(u, v, 10, 3, 487));
        const vein = smoothstep(0.72, 0.94, ridgedFbmTile(u, v, 18, 2, 499));
        let col = mixRGB([0.19, 0.20, 0.22], [0.48, 0.49, 0.48], hv);
        col = mixRGB(col, [0.58, 0.56, 0.51], vein * 0.3);
        col = mixRGB(col, [0.27, 0.32, 0.20], lichen * 0.34);
        return col;
      },
      (u, v, hv) => 0.86 - hv * 0.18,
      7.2
    );
  }

  // terrain_snow (wind-sculpted drifts, crisp crystalline micro-sparkle)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const drift = fbmTile(u + 0.08 * Math.sin(v * Math.PI * 2), v, 4, 4, 509);
        const ripple = Math.sin((u * 6 + fbmTile(u, v, 8, 2, 521) * 1.4) * Math.PI * 2) * 0.5 + 0.5;
        const micro = fbmTile(u, v, 64, 2, 541);
        h[y * SIZE + x] = drift * 0.65 + ripple * 0.18 + micro * 0.17;
      }
    }
    savePBR('terrain_snow', SIZE, h,
      (u, v, hv) => mixRGB([0.74, 0.80, 0.88], [0.95, 0.97, 0.99], hv),
      (u, v, hv) => {
        const gl = hash2i(Math.floor(u * SIZE), Math.floor(v * SIZE), 557, SIZE);
        return gl > 0.985 ? 0.16 : 0.72 + (1 - hv) * 0.12;
      },
      2.6
    );
  }

  // terrain_sand (wind-rippled coastal & desert dune sand)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const warp = fbmTile(u, v, 4, 3, 601) * 0.35;
        const ripple = Math.sin((v * 14 + warp * 2.5) * Math.PI * 2) * 0.5 + 0.5;
        const grains = fbmTile(u, v, 96, 2, 617);
        h[y * SIZE + x] = ripple * 0.62 + fbmTile(u, v, 6, 3, 631) * 0.23 + grains * 0.15;
      }
    }
    savePBR('terrain_sand', SIZE, h,
      (u, v, hv) => mixRGB([0.58, 0.49, 0.34], [0.80, 0.71, 0.53], hv),
      (u, v, hv) => 0.90 - hv * 0.08,
      3.0
    );
  }

  // terrain_concrete (seamless weathered poured concrete â€” ZERO grid seams!)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const blotch = fbmTile(u, v, 5, 5, 701);
        const agg = fbmTile(u, v, 48, 3, 719);
        const crack = Math.pow(ridgedFbmTile(u, v, 8, 3, 733), 9);
        h[y * SIZE + x] = clamp(blotch * 0.56 + agg * 0.32 - crack * 0.35 + 0.12);
      }
    }
    savePBR('terrain_concrete', SIZE, h,
      (u, v, hv) => {
        const stain = smoothstep(0.55, 0.85, fbmTile(u, v, 4, 4, 751));
        const dust = smoothstep(0.52, 0.86, fbmTile(u, v, 10, 3, 769));
        let col = mixRGB([0.33, 0.33, 0.32], [0.58, 0.57, 0.54], hv);
        col = mixRGB(col, [0.22, 0.21, 0.19], stain * 0.42);
        col = mixRGB(col, [0.46, 0.42, 0.36], dust * 0.24);
        return col;
      },
      (u, v, hv) => 0.88 - hv * 0.12,
      3.6
    );
  }

  // terrain_rubble (crushed masonry, brick dust, gravel shards)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const stones = ridgedFbmTile(u, v, 16, 4, 809);
        const fine = ridgedFbmTile(u, v, 40, 2, 821);
        const dust = fbmTile(u, v, 6, 3, 839);
        h[y * SIZE + x] = stones * 0.52 + fine * 0.26 + dust * 0.22;
      }
    }
    savePBR('terrain_rubble', SIZE, h,
      (u, v, hv) => {
        const brick = smoothstep(0.68, 0.90, fbmTile(u, v, 18, 3, 853));
        const soot = smoothstep(0.62, 0.92, fbmTile(u, v, 6, 3, 863));
        let col = mixRGB([0.24, 0.23, 0.21], [0.56, 0.53, 0.48], hv);
        col = mixRGB(col, [0.48, 0.24, 0.18], brick * 0.55);
        col = mixRGB(col, [0.14, 0.13, 0.12], soot * 0.48);
        return col;
      },
      (u, v, hv) => 0.92 - hv * 0.10,
      6.4
    );
  }

  // terrain_wood (weathered timber planks)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const grain = fbmTile(u * 2, v * 0.5, 16, 4, 907);
        const plank = Math.abs(((v * 6) % 1) - 0.5);
        const seam = smoothstep(0.45, 0.495, plank);
        const rings = Math.sin((grain * 12 + u * 2) * Math.PI * 2) * 0.5 + 0.5;
        h[y * SIZE + x] = clamp(0.65 * grain + 0.28 * rings - seam * 0.65 + 0.08);
      }
    }
    savePBR('terrain_wood', SIZE, h,
      (u, v, hv) => {
        const plankId = Math.floor(v * 6);
        const tone = hash2i(plankId, 3, 919, 64) * 0.18 - 0.09;
        return mixRGB([0.22 + tone, 0.15 + tone * 0.7, 0.09 + tone * 0.4], [0.46 + tone, 0.34 + tone * 0.7, 0.21 + tone * 0.4], hv);
      },
      (u, v, hv) => 0.86 - hv * 0.12,
      4.5
    );
  }

  // terrain_rust (pitted oxidized steel)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const pit = fbmTile(u, v, 12, 5, 1009);
        const streak = fbmTile(u * 2, v * 0.5, 16, 3, 1021);
        h[y * SIZE + x] = pit * 0.65 + streak * 0.35;
      }
    }
    savePBR('terrain_rust', SIZE, h,
      (u, v, hv) => {
        const ox = smoothstep(0.32, 0.72, fbmTile(u, v, 8, 4, 1031));
        return mixRGB([0.20, 0.19, 0.18], [0.54, 0.25, 0.12], ox * (0.6 + hv * 0.4));
      },
      (u, v, hv) => lerp(0.45, 0.92, smoothstep(0.2, 0.8, hv)),
      5.2
    );
  }

  // bark (deeply furrowed pine/oak bark with subtle moss pockets)
  {
    const h = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const warp = (fbmTile(u, v, 6, 3, 1103) - 0.5) * 0.08;
        const furrows = ridgedFbmTile(u * 2.5 + warp, v * 0.5, 8, 4, 1117);
        const flakes = fbmTile(u, v, 24, 3, 1129);
        h[y * SIZE + x] = furrows * 0.72 + flakes * 0.28;
      }
    }
    savePBR('bark', SIZE, h,
      (u, v, hv) => {
        const moss = smoothstep(0.68, 0.90, fbmTile(u, v, 6, 3, 1151));
        let col = mixRGB([0.13, 0.10, 0.08], [0.34, 0.27, 0.21], hv);
        col = mixRGB(col, [0.19, 0.28, 0.12], moss * 0.42);
        return col;
      },
      (u, v, hv) => 0.95 - hv * 0.08,
      7.8
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Canvas Software Rasterizer for Crisp 1024x1024 Botanical & Ghillie Cards
// ---------------------------------------------------------------------------
function makeBuf(size) {
  return new Uint8ClampedArray(size * size * 4);
}

function blendPx(buf, size, x, y, r, g, b, a) {
  const ix = Math.round(x), iy = Math.round(y);
  if (ix < 0 || ix >= size || iy < 0 || iy >= size || a <= 0.002) return;
  const i = (iy * size + ix) * 4;
  const da = buf[i + 3] / 255;
  const oa = a + da * (1 - a);
  if (oa < 1e-4) return;
  buf[i] = Math.round((r * a + buf[i] * da * (1 - a)) / oa);
  buf[i + 1] = Math.round((g * a + buf[i + 1] * da * (1 - a)) / oa);
  buf[i + 2] = Math.round((b * a + buf[i + 2] * da * (1 - a)) / oa);
  buf[i + 3] = Math.round(oa * 255);
}

function drawTaperedBlade(buf, size, x0, y0, len, baseW, angle, curve, cBase, cTip, rand, serrate = 0) {
  const steps = Math.max(24, Math.floor(len * 0.35));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const a = angle + curve * t * t;
    const dist = len * t;
    const cx = x0 + Math.sin(a) * dist + Math.sin(t * Math.PI) * curve * len * 0.14;
    const cy = y0 - Math.cos(a) * dist;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const taper = Math.pow(1 - t, 0.72) * (0.35 + 0.65 * Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5));
    const ser = serrate > 0 ? (1 + serrate * Math.sin(t * 28)) : 1;
    const hw = Math.max(0.8, baseW * taper * ser * 0.5);
    const shade = 0.85 + 0.3 * (rand() - 0.5) * 0.12;
    const col = mixRGB(cBase, cTip, t);
    const ridge = (t > 0.08 && t < 0.92);
    for (let w = -Math.ceil(hw); w <= Math.ceil(hw); w++) {
      const f = Math.abs(w) / (hw + 0.5);
      const mid = ridge ? Math.max(0, 1 - Math.abs(w) / (hw * 0.28 + 0.5)) * 0.12 : 0;
      const edgeDark = (1 - f * 0.18) * shade;
      const alpha = clamp((hw + 0.8 - Math.abs(w)) * 1.4, 0, 1);
      blendPx(buf, size, cx + nx * w, cy + ny * w,
        clamp((col[0] + mid) * edgeDark) * 255,
        clamp((col[1] + mid) * edgeDark) * 255,
        clamp((col[2] + mid * 0.6) * edgeDark) * 255,
        alpha);
    }
  }
}

function drawLeaf(buf, size, cx, cy, len, wid, angle, cDark, cLight, serrated = false) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const rad = Math.ceil(Math.max(len, wid) * 0.72) + 2;
  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      const lx = dx * ca + dy * sa; // along leaf axis
      const ly = -dx * sa + dy * ca;
      const u = (lx + len * 0.5) / len;
      if (u < 0 || u > 1) continue;
      let profile = Math.sin(Math.pow(u, 0.78) * Math.PI);
      if (serrated) profile *= 0.82 + 0.22 * Math.sin(u * 26);
      const hw = wid * 0.5 * profile;
      if (Math.abs(ly) > hw + 1) continue;
      const a = clamp((hw + 0.6 - Math.abs(ly)) * 1.8, 0, 1);
      const vein = Math.max(0, 1 - Math.abs(ly) / (wid * 0.08 + 0.6)) * 0.16;
      const col = mixRGB(cDark, cLight, u * 0.65 + (1 - Math.abs(ly) / (hw + 0.1)) * 0.35);
      blendPx(buf, size, cx + dx, cy + dy,
        clamp(col[0] + vein) * 255,
        clamp(col[1] + vein) * 255,
        clamp(col[2] + vein * 0.4) * 255,
        a);
    }
  }
}

function drawTwig(buf, size, x0, y0, x1, y1, r0, r1, col) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(8, Math.ceil(dist));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = lerp(x0, x1, t);
    const y = lerp(y0, y1, t);
    const r = lerp(r0, r1, t);
    for (let dy = -Math.ceil(r) - 1; dy <= Math.ceil(r) + 1; dy++) {
      for (let dx = -Math.ceil(r) - 1; dx <= Math.ceil(r) + 1; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= r + 0.6) {
          const lit = 0.82 + 0.28 * clamp(-dx / (r + 0.5));
          blendPx(buf, size, x + dx, y + dy, col[0] * lit * 255, col[1] * lit * 255, col[2] * lit * 255, clamp(r + 0.6 - d));
        }
      }
    }
  }
}

function generateBotanicalCards(S = 1024) {
  console.log(`Generating 19 crisp ${S}x${S} botanical & ghillie alpha-cutout cards...`);

  // Grass tuft (rich meadow green blades)
  {
    const buf = makeBuf(S), rand = mulberry32(2001);
    for (let i = 0; i < 68; i++) {
      const x = S * (0.16 + rand() * 0.68);
      const len = S * (0.38 + rand() * 0.52);
      const bw = S * (0.015 + rand() * 0.018);
      const ang = (x / S - 0.5) * 0.85 + (rand() - 0.5) * 0.35;
      const curve = (rand() - 0.5) * 0.85 + (x / S - 0.5) * 0.35;
      const g = rand() * 0.14;
      drawTaperedBlade(buf, S, x, S * 0.99, len, bw, ang, curve,
        [0.14 + g * 0.3, 0.25 + g, 0.07], [0.42 + g, 0.56 + g, 0.18 + g * 0.3], rand);
    }
    writePNG(path.join(TEX_DIR, 'grass_tuft.png'), S, S, buf);
  }

  // Dry grass tuft (golden straw, khaki & muted olive)
  {
    const buf = makeBuf(S), rand = mulberry32(2002);
    for (let i = 0; i < 72; i++) {
      const x = S * (0.14 + rand() * 0.72);
      const len = S * (0.36 + rand() * 0.54);
      const bw = S * (0.012 + rand() * 0.014);
      const ang = (x / S - 0.5) * 0.95 + (rand() - 0.5) * 0.4;
      const curve = (rand() - 0.5) * 1.1;
      const olive = rand() > 0.68 ? 0.12 : 0;
      drawTaperedBlade(buf, S, x, S * 0.99, len, bw, ang, curve,
        [0.36 - olive, 0.32 + olive * 0.4, 0.15], [0.76 - olive, 0.68 + olive * 0.3, 0.40], rand);
    }
    writePNG(path.join(TEX_DIR, 'dry_grass_tuft.png'), S, S, buf);
  }

  // Wildflower tuft (green stems + white/yellow/violet meadow blooms)
  {
    const buf = makeBuf(S), rand = mulberry32(2003);
    for (let i = 0; i < 42; i++) {
      const x = S * (0.18 + rand() * 0.64);
      const len = S * (0.36 + rand() * 0.46);
      const ang = (x / S - 0.5) * 0.75 + (rand() - 0.5) * 0.25;
      drawTaperedBlade(buf, S, x, S * 0.99, len, S * 0.015, ang, (rand() - 0.5) * 0.5,
        [0.14, 0.26, 0.08], [0.36, 0.50, 0.16], rand);
    }
    const petalColors = [[0.96, 0.94, 0.84], [0.95, 0.80, 0.22], [0.72, 0.60, 0.88], [0.92, 0.58, 0.62]];
    for (let f = 0; f < 16; f++) {
      const bx = S * (0.20 + rand() * 0.60);
      const by = S * (0.14 + rand() * 0.45);
      drawTwig(buf, S, lerp(bx, S * 0.5, 0.35), S * 0.99, bx, by, 4, 2.2, [0.22, 0.36, 0.14]);
      const pc = petalColors[f % petalColors.length];
      for (let p = 0; p < 7; p++) {
        const pa = (p / 7) * Math.PI * 2 + rand() * 0.2;
        drawLeaf(buf, S, bx + Math.cos(pa) * 20, by + Math.sin(pa) * 20, 34, 18, pa, pc.map(c => c * 0.85), pc);
      }
      drawTwig(buf, S, bx, by, bx + 1, by, 9, 9, [0.92, 0.72, 0.14]);
    }
    writePNG(path.join(TEX_DIR, 'wildflower_tuft.png'), S, S, buf);
  }

  // Tall cattail reeds
  {
    const buf = makeBuf(S), rand = mulberry32(2004);
    for (let i = 0; i < 28; i++) {
      const x = S * (0.20 + rand() * 0.60);
      const len = S * (0.58 + rand() * 0.38);
      const ang = (x / S - 0.5) * 0.42 + (rand() - 0.5) * 0.15;
      drawTaperedBlade(buf, S, x, S * 0.99, len, S * 0.016, ang, (rand() - 0.5) * 0.35,
        [0.18, 0.28, 0.10], [0.46, 0.52, 0.22], rand);
      if (i % 3 === 0) {
        const topX = x + Math.sin(ang) * len * 0.82;
        const topY = S * 0.99 - Math.cos(ang) * len * 0.82;
        drawTwig(buf, S, topX, topY + 60, topX + Math.sin(ang) * 45, topY - 40, 14, 12, [0.30, 0.17, 0.09]);
      }
    }
    writePNG(path.join(TEX_DIR, 'reeds_tall.png'), S, S, buf);
  }

  // Fern cluster (classic multi-frond forest fern)
  {
    const buf = makeBuf(S), rand = mulberry32(2005);
    for (let fr = 0; fr < 9; fr++) {
      const baseX = S * (0.44 + (rand() - 0.5) * 0.12);
      const ang = -1.05 + (fr / 8) * 2.1 + (rand() - 0.5) * 0.12;
      const len = S * (0.55 + rand() * 0.32);
      const tipX = baseX + Math.sin(ang) * len;
      const tipY = S * 0.95 - Math.cos(ang) * len;
      drawTwig(buf, S, baseX, S * 0.96, tipX, tipY, 7, 1.8, [0.18, 0.28, 0.11]);
      for (let p = 2; p <= 16; p++) {
        const t = p / 17;
        const px = lerp(baseX, tipX, t);
        const py = lerp(S * 0.96, tipY, t);
        const pl = S * 0.15 * Math.sin(Math.pow(t, 0.7) * Math.PI);
        drawLeaf(buf, S, px + Math.cos(ang) * pl * 0.45, py + Math.sin(ang) * pl * 0.45, pl, pl * 0.34, ang + Math.PI * 0.38, [0.12, 0.26, 0.08], [0.34, 0.52, 0.16], true);
        drawLeaf(buf, S, px - Math.cos(ang) * pl * 0.45, py - Math.sin(ang) * pl * 0.45, pl, pl * 0.34, ang - Math.PI * 0.38, [0.12, 0.26, 0.08], [0.34, 0.52, 0.16], true);
      }
    }
    writePNG(path.join(TEX_DIR, 'fern_cluster.png'), S, S, buf);
  }

  // Broad sword fern
  {
    const buf = makeBuf(S), rand = mulberry32(2006);
    for (let fr = 0; fr < 7; fr++) {
      const ang = -0.95 + (fr / 6) * 1.9 + (rand() - 0.5) * 0.1;
      const len = S * (0.64 + rand() * 0.26);
      const tipX = S * 0.5 + Math.sin(ang) * len;
      const tipY = S * 0.96 - Math.cos(ang) * len;
      drawTwig(buf, S, S * 0.5, S * 0.97, tipX, tipY, 9, 2, [0.16, 0.26, 0.09]);
      for (let p = 1; p <= 13; p++) {
        const t = p / 14;
        const px = lerp(S * 0.5, tipX, t), py = lerp(S * 0.97, tipY, t);
        const pl = S * 0.20 * Math.sin(Math.pow(t, 0.65) * Math.PI);
        drawLeaf(buf, S, px + Math.cos(ang) * pl * 0.45, py + Math.sin(ang) * pl * 0.45, pl, pl * 0.42, ang + 1.15, [0.10, 0.22, 0.07], [0.28, 0.46, 0.14], true);
        drawLeaf(buf, S, px - Math.cos(ang) * pl * 0.45, py - Math.sin(ang) * pl * 0.45, pl, pl * 0.42, ang - 1.15, [0.10, 0.22, 0.07], [0.28, 0.46, 0.14], true);
      }
    }
    writePNG(path.join(TEX_DIR, 'fern_broad.png'), S, S, buf);
  }

  // Dense leafy bush foliage
  {
    const buf = makeBuf(S), rand = mulberry32(2007);
    for (let t = 0; t < 18; t++) {
      const ang = (rand() - 0.5) * 1.9;
      const len = S * (0.45 + rand() * 0.42);
      drawTwig(buf, S, S * 0.5 + (rand() - 0.5) * 90, S * 0.96, S * 0.5 + Math.sin(ang) * len, S * 0.94 - Math.cos(ang) * len, 10, 2.5, [0.24, 0.18, 0.12]);
    }
    for (let i = 0; i < 240; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.62) * S * 0.40;
      const lx = S * 0.5 + Math.cos(a) * rad;
      const ly = S * 0.54 + Math.sin(a) * rad * 0.84;
      const shade = 0.65 + 0.55 * (1 - ly / S);
      drawLeaf(buf, S, lx, ly, S * (0.08 + rand() * 0.07), S * (0.048 + rand() * 0.036), rand() * Math.PI * 2,
        [0.09 * shade, 0.18 * shade, 0.06 * shade], [0.28 * shade, 0.44 * shade, 0.14 * shade], true);
    }
    writePNG(path.join(TEX_DIR, 'bush_foliage.png'), S, S, buf);
  }

  // Bramble bush (tangled dark woody stems + serrated leaves + blackberries)
  {
    const buf = makeBuf(S), rand = mulberry32(2008);
    for (let t = 0; t < 26; t++) {
      const x0 = S * (0.28 + rand() * 0.44), y0 = S * (0.78 + rand() * 0.18);
      const x1 = S * (0.10 + rand() * 0.80), y1 = S * (0.12 + rand() * 0.65);
      drawTwig(buf, S, x0, y0, x1, y1, 8, 2.2, [0.25, 0.16, 0.11]);
    }
    for (let i = 0; i < 195; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.6) * S * 0.42;
      const lx = S * 0.5 + Math.cos(a) * rad, ly = S * 0.52 + Math.sin(a) * rad * 0.88;
      const rus = rand() > 0.72;
      drawLeaf(buf, S, lx, ly, S * (0.07 + rand() * 0.06), S * (0.045 + rand() * 0.03), rand() * Math.PI * 2,
        rus ? [0.22, 0.15, 0.08] : [0.10, 0.17, 0.07], rus ? [0.42, 0.28, 0.12] : [0.26, 0.36, 0.14], true);
    }
    for (let b = 0; b < 22; b++) {
      const bx = S * (0.20 + rand() * 0.60), by = S * (0.22 + rand() * 0.58);
      drawTwig(buf, S, bx, by, bx + 1, by, 7, 7, [0.14, 0.06, 0.14]);
    }
    writePNG(path.join(TEX_DIR, 'bramble_bush.png'), S, S, buf);
  }

  // Thorn shrub (dry gnarled greyish-brown branches + sparse olive leaves)
  {
    const buf = makeBuf(S), rand = mulberry32(2009);
    for (let t = 0; t < 34; t++) {
      const ang = (rand() - 0.5) * 2.3;
      const len = S * (0.35 + rand() * 0.50);
      const bx = S * 0.5 + (rand() - 0.5) * 120;
      const ex = bx + Math.sin(ang) * len, ey = S * 0.94 - Math.cos(ang) * len;
      drawTwig(buf, S, bx, S * 0.95, ex, ey, 9, 1.8, [0.27, 0.22, 0.16]);
      // sharp thorns
      for (let k = 1; k <= 4; k++) {
        const f = k / 5;
        const tx = lerp(bx, ex, f), ty = lerp(S * 0.95, ey, f);
        drawTwig(buf, S, tx, ty, tx + Math.cos(ang) * 28, ty + Math.sin(ang) * 28, 3, 0.6, [0.32, 0.26, 0.19]);
      }
    }
    for (let i = 0; i < 115; i++) {
      const a = rand() * Math.PI * 2, rad = Math.pow(rand(), 0.65) * S * 0.40;
      drawLeaf(buf, S, S * 0.5 + Math.cos(a) * rad, S * 0.48 + Math.sin(a) * rad * 0.85,
        S * (0.045 + rand() * 0.04), S * (0.024 + rand() * 0.02), rand() * Math.PI * 2,
        [0.18, 0.20, 0.10], [0.38, 0.37, 0.18]);
    }
    writePNG(path.join(TEX_DIR, 'thorn_shrub.png'), S, S, buf);
  }

  // Sapling pine (conifer silhouette for small undergrowth pines)
  {
    const buf = makeBuf(S), rand = mulberry32(2010);
    drawTwig(buf, S, S * 0.5, S * 0.99, S * 0.5, S * 0.08, 16, 4, [0.24, 0.17, 0.12]);
    for (let tier = 0; tier < 11; tier++) {
      const t = tier / 10;
      const y = lerp(S * 0.88, S * 0.12, t);
      const span = lerp(S * 0.40, S * 0.08, t);
      for (let side of [-1, 1]) {
        const ex = S * 0.5 + side * span * (0.85 + rand() * 0.25);
        const ey = y + span * 0.24 + (rand() - 0.5) * 18;
        drawTwig(buf, S, S * 0.5, y, ex, ey, 6 * (1 - t * 0.5), 1.5, [0.22, 0.16, 0.10]);
        for (let n = 0; n < 22; n++) {
          const f = n / 22;
          const nx = lerp(S * 0.5, ex, f), ny = lerp(y, ey, f);
          drawTaperedBlade(buf, S, nx, ny, 48 + (1 - t) * 42, 7, side * 1.1 + (rand() - 0.5) * 1.1, 0.2,
            [0.09, 0.18, 0.08], [0.20, 0.35, 0.14], rand);
        }
      }
    }
    writePNG(path.join(TEX_DIR, 'sapling_pine.png'), S, S, buf);
  }

  // Pine branch & pine canopy (rich dark evergreen needle clusters)
  for (const name of ['pine_branch', 'pine_canopy']) {
    const buf = makeBuf(S), rand = mulberry32(name === 'pine_branch' ? 2011 : 2012);
    const nTwig = name === 'pine_branch' ? 14 : 20;
    for (let t = 0; t < nTwig; t++) {
      const a = name === 'pine_branch' ? (rand() - 0.5) * 1.8 : rand() * Math.PI * 2;
      const len = S * (name === 'pine_branch' ? 0.5 : 0.38) * (0.65 + rand() * 0.45);
      const sx = S * 0.5, sy = name === 'pine_branch' ? S * 0.90 : S * 0.5;
      const ex = sx + Math.sin(a) * len, ey = sy - Math.cos(a) * len;
      drawTwig(buf, S, sx, sy, ex, ey, 8, 2, [0.21, 0.15, 0.10]);
      for (let k = 0; k < 28; k++) {
        const f = 0.1 + 0.9 * (k / 28);
        const px = lerp(sx, ex, f), py = lerp(sy, ey, f);
        drawTaperedBlade(buf, S, px, py, S * (0.08 + rand() * 0.07), 8, a + (rand() - 0.5) * 1.9, 0.15,
          [0.07, 0.16, 0.07], [0.19, 0.34, 0.13], rand);
      }
    }
    writePNG(path.join(TEX_DIR, `${name}.png`), S, S, buf);
  }

  // Oak canopy (broad sunlit layered oak leaf sprays)
  {
    const buf = makeBuf(S), rand = mulberry32(2013);
    for (let t = 0; t < 16; t++) {
      const a = rand() * Math.PI * 2;
      drawTwig(buf, S, S * 0.5, S * 0.5, S * 0.5 + Math.cos(a) * S * 0.36, S * 0.5 + Math.sin(a) * S * 0.36, 9, 2, [0.24, 0.18, 0.12]);
    }
    for (let i = 0; i < 290; i++) {
      const a = rand() * Math.PI * 2, rad = Math.pow(rand(), 0.58) * S * 0.43;
      const sh = 0.65 + 0.55 * rand();
      drawLeaf(buf, S, S * 0.5 + Math.cos(a) * rad, S * 0.5 + Math.sin(a) * rad,
        S * (0.075 + rand() * 0.055), S * (0.048 + rand() * 0.032), rand() * Math.PI * 2,
        [0.10 * sh, 0.20 * sh, 0.06 * sh], [0.30 * sh, 0.45 * sh, 0.14 * sh], true);
    }
    writePNG(path.join(TEX_DIR, 'oak_canopy.png'), S, S, buf);
  }

  // Ivy & moss patch (draping around boulders & fallen logs)
  {
    const buf = makeBuf(S), rand = mulberry32(2014);
    for (let v = 0; v < 12; v++) {
      let x = S * (0.18 + rand() * 0.64), y = S * (0.12 + rand() * 0.2);
      for (let s = 0; s < 14; s++) {
        const nx = x + (rand() - 0.5) * 48, ny = y + 42 + rand() * 24;
        drawTwig(buf, S, x, y, nx, ny, 4.5, 2.5, [0.16, 0.24, 0.10]);
        drawLeaf(buf, S, nx + (rand() - 0.5) * 28, ny + (rand() - 0.5) * 16, 62, 46, rand() * Math.PI * 2, [0.10, 0.22, 0.07], [0.28, 0.45, 0.14]);
        x = nx; y = ny;
      }
    }
    writePNG(path.join(TEX_DIR, 'ivy_moss_patch.png'), S, S, buf);
  }

  // Dead leaves patch (fallen woodland carpet)
  {
    const buf = makeBuf(S), rand = mulberry32(2015);
    const cols = [[[0.26, 0.16, 0.08], [0.52, 0.32, 0.14]], [[0.34, 0.20, 0.08], [0.64, 0.42, 0.16]], [[0.22, 0.14, 0.08], [0.42, 0.28, 0.14]]];
    for (let i = 0; i < 180; i++) {
      const a = rand() * Math.PI * 2, rad = Math.pow(rand(), 0.65) * S * 0.44;
      const p = cols[i % cols.length];
      drawLeaf(buf, S, S * 0.5 + Math.cos(a) * rad, S * 0.5 + Math.sin(a) * rad,
        S * (0.07 + rand() * 0.06), S * (0.042 + rand() * 0.03), rand() * Math.PI * 2, p[0], p[1], true);
    }
    writePNG(path.join(TEX_DIR, 'dead_leaves_patch.png'), S, S, buf);
  }

  // Autumn tuft (for autumn_leaves ghillie preset)
  {
    const buf = makeBuf(S), rand = mulberry32(2016);
    for (let i = 0; i < 55; i++) {
      const x = S * (0.16 + rand() * 0.68);
      drawTaperedBlade(buf, S, x, S * 0.99, S * (0.35 + rand() * 0.5), 14, (x / S - 0.5) * 0.9, (rand() - 0.5) * 0.9,
        [0.36, 0.18, 0.07], [0.76, 0.42, 0.14], rand);
    }
    for (let i = 0; i < 90; i++) {
      const a = rand() * Math.PI * 2, rad = Math.pow(rand(), 0.65) * S * 0.38;
      drawLeaf(buf, S, S * 0.5 + Math.cos(a) * rad, S * 0.56 + Math.sin(a) * rad * 0.85,
        72, 42, rand() * Math.PI * 2, [0.44, 0.18, 0.06], [0.80, 0.46, 0.14], true);
    }
    writePNG(path.join(TEX_DIR, 'autumn_tuft.png'), S, S, buf);
  }

  // Ghillie strips: urban_rubble_strips, rock_strips, snow_tuft
  const stripDefs = [
    ['urban_rubble_strips', [0.34, 0.33, 0.31], [0.58, 0.55, 0.50], [0.46, 0.32, 0.24], 2017],
    ['rock_strips', [0.24, 0.25, 0.26], [0.50, 0.51, 0.49], [0.34, 0.36, 0.28], 2018],
    ['snow_tuft', [0.74, 0.79, 0.85], [0.95, 0.97, 0.99], [0.60, 0.66, 0.72], 2019]
  ];
  for (const [name, c0, c1, c2, seed] of stripDefs) {
    const buf = makeBuf(S), rand = mulberry32(seed);
    for (let i = 0; i < 74; i++) {
      const x = S * (0.14 + rand() * 0.72);
      const col = rand() > 0.72 ? c2 : c0;
      drawTaperedBlade(buf, S, x, S * 0.99, S * (0.38 + rand() * 0.54), S * (0.02 + rand() * 0.024),
        (x / S - 0.5) * 0.85 + (rand() - 0.5) * 0.35, (rand() - 0.5) * 0.75, col, c1, rand, 0.16);
    }
    writePNG(path.join(TEX_DIR, `${name}.png`), S, S, buf);
  }
}

// ---------------------------------------------------------------------------
// 3. Water Normal Map, Soft Radial Smoke Puff, Scope Vignette
// ---------------------------------------------------------------------------
function generateUtilityTextures() {
  console.log('Generating water_normals, smoke_puff & scope_vignette...');
  // water_normals (512x512 seamless)
  const WS = 512;
  const wh = new Float32Array(WS * WS);
  for (let y = 0; y < WS; y++) {
    const v = y / WS;
    for (let x = 0; x < WS; x++) {
      const u = x / WS;
      wh[y * WS + x] = fbmTile(u, v, 8, 5, 3001) * 0.6 + ridgedFbmTile(u, v, 16, 3, 3019) * 0.4;
    }
  }
  writePNG(path.join(TEX_DIR, 'water_normals.png'), WS, WS, buildNormalFromHeight(wh, WS, 3.4));

  // smoke_puff (512x512 ultra-soft organic radial cloud, zero hard edges)
  const smoke = new Uint8Array(WS * WS * 4);
  for (let y = 0; y < WS; y++) {
    const v = y / WS;
    for (let x = 0; x < WS; x++) {
      const u = x / WS;
      const dx = (u - 0.5) * 2.0, dy = (v - 0.5) * 2.0;
      const dist = Math.hypot(dx, dy);
      const n = fbmTile(u, v, 4, 5, 3109);
      const radial = Math.pow(clamp(1.0 - dist / (0.86 + n * 0.14)), 1.9);
      const alpha = clamp(radial * (0.68 + n * 0.52));
      const lit = clamp(0.68 + (0.5 - v) * 0.45 + n * 0.22);
      const i = (y * WS + x) * 4;
      smoke[i] = Math.round(lit * 242);
      smoke[i + 1] = Math.round(lit * 240);
      smoke[i + 2] = Math.round(lit * 236);
      smoke[i + 3] = Math.round(alpha * 255);
    }
  }
  writePNG(path.join(TEX_DIR, 'smoke_puff.png'), WS, WS, smoke);

  // scope_vignette (512x512)
  const vig = new Uint8Array(WS * WS * 4);
  for (let y = 0; y < WS; y++) {
    const v = y / WS;
    for (let x = 0; x < WS; x++) {
      const u = x / WS;
      const d = Math.hypot((u - 0.5) * 2.0, (v - 0.5) * 2.0);
      const a = smoothstep(0.68, 0.96, d);
      const i = (y * WS + x) * 4;
      vig[i] = 4; vig[i + 1] = 6; vig[i + 2] = 7;
      vig[i + 3] = Math.round(a * 255);
    }
  }
  writePNG(path.join(TEX_DIR, 'scope_vignette.png'), WS, WS, vig);

  // footprint_decal (256x256 boot tread depression for snow/mud tracks)
  const FS = 256;
  const foot = new Uint8Array(FS * FS * 4);
  for (let y = 0; y < FS; y++) {
    const v = (y / FS) * 2 - 1;
    for (let x = 0; x < FS; x++) {
      const u = (x / FS) * 2 - 1;
      const sole = Math.hypot(u / 0.42, (v + 0.16) / 0.48);
      const heel = Math.hypot(u / 0.34, (v - 0.56) / 0.28);
      const shape = Math.max(smoothstep(1.0, 0.72, sole), smoothstep(1.0, 0.70, heel));
      const tread = 0.65 + 0.35 * Math.sin(v * 26.0);
      const a = clamp(shape * tread * 0.85, 0, 1);
      const i = (y * FS + x) * 4;
      foot[i] = 28; foot[i + 1] = 26; foot[i + 2] = 24;
      foot[i + 3] = Math.round(a * 255);
    }
  }
  writePNG(path.join(TEX_DIR, 'footprint_decal.png'), FS, FS, foot);
}

// ---------------------------------------------------------------------------
// 4. Copy 31 Audio WAVs & 4 Config JSONs
// ---------------------------------------------------------------------------
function copyAssets() {
  let wavCount = 0;
  for (const f of fs.readdirSync(SRC_AUDIO)) {
    if (f.endsWith('.wav')) {
      fs.copyFileSync(path.join(SRC_AUDIO, f), path.join(AUDIO_OUT, f));
      wavCount++;
    }
  }
  let cfgCount = 0;
  for (const f of fs.readdirSync(SRC_CONFIG)) {
    if (f.endsWith('.json')) {
      fs.copyFileSync(path.join(SRC_CONFIG, f), path.join(CONFIG_OUT, f));
      cfgCount++;
    }
  }
  console.log(`Copied ${wavCount} WAV audio files and ${cfgCount} JSON configs into unity-game/Assets/Resources/`);
}

const t0 = Date.now();
generateAllPBR(1024);
generateBotanicalCards(1024);
generateUtilityTextures();
copyAssets();
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);

