/**
 * Generates military weapon PBR textures (worn parkerized gunmetal, stippled tactical polymer,
 * scope anti-reflective optic glass), fetches CC0 Poly Haven walnut/steel/BDU cloth PBR sets,
 * and synthesizes 7 crisp mechanical sniper audio WAVs (mag out/in, bolt open/close, brass clink,
 * M40A3 & VZ54 distinct reports).
 *
 * Run: node scripts/generate-weapon-assets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const RES_DIR = path.join(ROOT, 'unity-game', 'Assets', 'Resources');
const TEX_DIR = path.join(RES_DIR, 'Textures');
const AUDIO_DIR = path.join(RES_DIR, 'Audio');
const WEB_AUDIO_DIR = path.join(ROOT, 'assets', 'audio');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const HEADERS = {
  'User-Agent': 'GhillieWarsReplica/3.0 (https://github.com/bramplatier/GhillieWars-Replica-test-bram)'
};

// --- Minimal PNG Writer ---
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
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const combined = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crc]);
}
function writePNG(filePath, w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    const srcOff = y * stride;
    for (let x = 0; x < stride; x++) raw[y * (stride + 1) + 1 + x] = rgba[srcOff + x];
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  fs.writeFileSync(filePath, Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]));
}

function clamp(v, lo = 0, hi = 1) { return v < lo ? lo : v > hi ? hi : v; }
function hash2(ix, iy, seed, p) {
  const px = ((ix % p) + p) % p, py = ((iy % p) + p) % p;
  let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function tileNoise(u, v, freq, seed) {
  const x = u * freq, y = v * freq;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed, freq), b = hash2(ix + 1, iy, seed, freq);
  const c = hash2(ix, iy + 1, seed, freq), d = hash2(ix + 1, iy + 1, seed, freq);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}
function fbm(u, v, base, oct, seed) {
  let s = 0, a = 0.5, norm = 0, f = base;
  for (let i = 0; i < oct; i++) { s += tileNoise(u, v, f, seed + i * 71) * a; norm += a; a *= 0.5; f *= 2; }
  return s / norm;
}
function buildNormal(h, sz, str) {
  const out = new Uint8Array(sz * sz * 4);
  const at = (x, y) => h[((y + sz) % sz) * sz + ((x + sz) % sz)];
  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))) * str;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))) * str;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * sz + x) * 4;
      out[i] = Math.round(clamp((-dx * inv) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(clamp((dy * inv) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(clamp(inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

// 1. Fetch CC0 Poly Haven Walnut, Gunmetal Steel, Tactical BDU Cloth & Leather
async function fetchPolyHavenWeaponCloth() {
  const sets = [
    { ph: 'metal_plate_02', out: 'weapon_steel_ph' },
    { ph: 'black_walnut_veneer_01', out: 'weapon_walnut' },
    { ph: 'denim_fabric_04', out: 'cloth_bdu' },
    { ph: 'brown_leather', out: 'weapon_leather' }
  ];
  console.log('=== Fetching CC0 Poly Haven Weapon Steel, Walnut, BDU Cloth & Leather ===');
  for (const s of sets) {
    try {
      const res = await fetch(`https://api.polyhaven.com/files/${s.ph}`, { headers: HEADERS });
      const files = await res.json();
      for (const [k, suf] of [['Diffuse', 'albedo'], ['nor_gl', 'normal'], ['arm', 'arm']]) {
        const node = files[k]?.['1k']?.jpg || files[k]?.['1k']?.png;
        if (!node?.url) continue;
        const ext = node.url.endsWith('.png') ? 'png' : 'jpg';
        const outP = path.join(TEX_DIR, `${s.out}_${suf}.${ext}`);
        if (!fs.existsSync(outP)) {
          const r2 = await fetch(node.url, { headers: HEADERS });
          fs.writeFileSync(outP, Buffer.from(await r2.arrayBuffer()));
        }
      }
      console.log(`  [OK] ${s.out} <- polyhaven:${s.ph}`);
    } catch (e) {
      console.warn(`  [WARN] ${s.ph}: ${e.message}`);
    }
  }
}

// 2. Generate Worn Parkerized Gunmetal, Stippled Polymer & Machined Scope Optic Glass
function generateWeaponTextures() {
  console.log('=== Generating Military Weapon PBR Textures & Machined Scope Glass ===');
  const S = 512;

  // Parkerized military gunmetal with brushed machining streaks, edge wear scratches & oil sheen variation
  {
    const h = new Float32Array(S * S);
    const alb = new Uint8Array(S * S * 4);
    const msk = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const grain = fbm(u, v, 32, 4, 411);
        const brush = tileNoise(u * 0.25, v, 64, 419);
        const wear = Math.max(0, fbm(u, v, 8, 4, 433) - 0.62) * 2.6;
        const scratch = tileNoise(u, v * 0.15, 96, 449) > 0.89 ? 0.35 : 0;
        const oil = fbm(u, v, 6, 3, 461);
        const idx = y * S + x;
        h[idx] = clamp(0.5 + (grain - 0.5) * 0.28 + (brush - 0.5) * 0.18 - scratch * 0.35);
        const bright = clamp(0.14 + grain * 0.06 + wear * 0.18 + scratch * 0.22);
        const i = idx * 4;
        alb[i] = Math.round(bright * 245);
        alb[i + 1] = Math.round(bright * 248);
        alb[i + 2] = Math.round(bright * 255);
        alb[i + 3] = 255;
        // HDRP MaskMap: R=Metallic (high on bare steel wear!), G=AO, B=128, A=Smoothness (oiled sheen variation)
        msk[i] = Math.round(clamp(0.76 + wear * 0.22 + scratch * 0.2) * 255);
        msk[i + 1] = Math.round(clamp(0.72 + h[idx] * 0.28) * 255);
        msk[i + 2] = 128;
        msk[i + 3] = Math.round(clamp(0.36 + oil * 0.28 + wear * 0.22) * 255);
      }
    }
    writePNG(path.join(TEX_DIR, 'weapon_gunmetal_albedo.png'), S, S, alb);
    writePNG(path.join(TEX_DIR, 'weapon_gunmetal_normal.png'), S, S, buildNormal(h, S, 1.8));
    writePNG(path.join(TEX_DIR, 'weapon_gunmetal_mask.png'), S, S, msk);
  }

  // Stippled matte tactical fiberglass / composite stock with subtle field dust
  {
    const h = new Float32Array(S * S);
    const alb = new Uint8Array(S * S * 4);
    const msk = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const stipple = tileNoise(u, v, 128, 521);
        const mottling = fbm(u, v, 10, 4, 541);
        const dust = Math.max(0, fbm(u, v, 12, 3, 557) - 0.58) * 1.4;
        const idx = y * S + x;
        h[idx] = clamp(0.45 + stipple * 0.35 + mottling * 0.2);
        const i = idx * 4;
        const r = clamp(0.24 + mottling * 0.08 + dust * 0.14);
        const g = clamp(0.26 + mottling * 0.08 + dust * 0.12);
        const b = clamp(0.22 + mottling * 0.06 + dust * 0.08);
        alb[i] = Math.round(r * 255);
        alb[i + 1] = Math.round(g * 255);
        alb[i + 2] = Math.round(b * 255);
        alb[i + 3] = 255;
        msk[i] = 8; // non-metallic composite polymer
        msk[i + 1] = Math.round(clamp(0.65 + stipple * 0.35) * 255);
        msk[i + 2] = 128;
        msk[i + 3] = Math.round(clamp(0.22 + (1 - dust) * 0.16) * 255);
      }
    }
    writePNG(path.join(TEX_DIR, 'weapon_polymer_albedo.png'), S, S, alb);
    writePNG(path.join(TEX_DIR, 'weapon_polymer_normal.png'), S, S, buildNormal(h, S, 2.4));
    writePNG(path.join(TEX_DIR, 'weapon_polymer_mask.png'), S, S, msk);
  }

  // Realistic 1024x1024 Machined Scope Optic Housing + Subtle Coated Glass Ring + Eye Relief Falloff
  {
    const OS = 1024;
    const buf = new Uint8Array(OS * OS * 4);
    for (let y = 0; y < OS; y++) {
      const ny = (y / (OS - 1)) * 2 - 1;
      for (let x = 0; x < OS; x++) {
        const nx = (x / (OS - 1)) * 2 - 1;
        // Aspect-correct circular lens inside 16:9 screen (normalize X by 16/9 when drawn full-screen? Keep square texture, draw centered square + black side bars!)
        const r = Math.hypot(nx, ny);
        const ang = Math.atan2(ny, nx);
        const i = (y * OS + x) * 4;
        if (r >= 0.90) {
          // Solid anodized scope housing exterior
          buf[i] = 5; buf[i + 1] = 6; buf[i + 2] = 6; buf[i + 3] = 255;
        } else if (r >= 0.84) {
          // Machined anodized inner bevel ring with subtle specular catchlight at top-left
          const bevel = Math.sin(((r - 0.84) / 0.06) * Math.PI);
          const sheen = clamp(0.5 + 0.5 * Math.cos(ang + 2.35)) * 28;
          const v = Math.round(12 + bevel * 16 + sheen * bevel);
          buf[i] = v; buf[i + 1] = v + 2; buf[i + 2] = v + 3; buf[i + 3] = 255;
        } else {
          // Subtle coated optical glass edge shadow + anti-reflective emerald-cyan micro-glint
          const edgeDark = Math.pow(clamp((r - 0.56) / 0.28), 2.1);
          const lensTint = Math.pow(clamp((r - 0.72) / 0.12), 2.0) * (0.45 + 0.55 * Math.max(0, Math.cos(ang + 2.2)));
          buf[i] = Math.round(8 + lensTint * 18);
          buf[i + 1] = Math.round(16 + lensTint * 42);
          buf[i + 2] = Math.round(14 + lensTint * 34);
          buf[i + 3] = Math.round(clamp(edgeDark * 0.94 + lensTint * 0.18) * 255);
        }
      }
    }
    writePNG(path.join(TEX_DIR, 'scope_optic_glass.png'), OS, OS, buf);
  }
}

// 3. Synthesize 7 Realistic Mechanical Sniper Audio WAVs (44.1kHz PCM16 Mono)
function writeWav(name, samples, sr = 44100) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(AUDIO_DIR, `${name}.wav`), buf);
  if (fs.existsSync(WEB_AUDIO_DIR)) fs.writeFileSync(path.join(WEB_AUDIO_DIR, `${name}.wav`), buf);
}

function generateMechanicalWeaponAudio() {
  console.log('=== Synthesizing 7 Mechanical Sniper Weapon Audio WAVs ===');
  const sr = 44100;
  let seed = 9001;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };

  // bolt_open: sharp steel lift + crisp metallic slide back
  {
    const len = Math.floor(sr * 0.34);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const click1 = Math.exp(-t * 95) * (Math.sin(t * 2800 * Math.PI * 2) * 0.45 + rnd() * 0.55);
      const slide = t > 0.07 && t < 0.28 ? Math.sin(((t - 0.07) / 0.21) * Math.PI) * (rnd() * 0.32 + Math.sin(t * 1450 * Math.PI * 2) * 0.14) : 0;
      const stop = t > 0.24 ? Math.exp(-(t - 0.24) * 110) * (Math.sin(t * 1950 * Math.PI * 2) * 0.4 + rnd() * 0.45) : 0;
      out[i] = clamp(click1 + slide + stop, -1, 1) * 0.85;
    }
    writeWav('bolt_open', out);
  }

  // bolt_close: crisp chambering push + solid lock-down clack
  {
    const len = Math.floor(sr * 0.32);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const slide = t < 0.17 ? Math.sin((t / 0.17) * Math.PI) * (rnd() * 0.28 + Math.sin(t * 1650 * Math.PI * 2) * 0.12) : 0;
      const lock = t > 0.16 ? Math.exp(-(t - 0.16) * 90) * (Math.sin(t * 1150 * Math.PI * 2) * 0.55 + Math.sin(t * 3200 * Math.PI * 2) * 0.25 + rnd() * 0.35) : 0;
      out[i] = clamp(slide + lock, -1, 1) * 0.88;
    }
    writeWav('bolt_close', out);
  }

  // mag_out: latch release click + hollow steel magazine pull
  {
    const len = Math.floor(sr * 0.36);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const latch = Math.exp(-t * 140) * (Math.sin(t * 2400 * Math.PI * 2) * 0.5 + rnd() * 0.4);
      const scrape = t > 0.05 && t < 0.30 ? Math.exp(-(t - 0.05) * 9) * (rnd() * 0.24 + Math.sin(t * 620 * Math.PI * 2) * 0.15) : 0;
      out[i] = clamp(latch + scrape, -1, 1) * 0.82;
    }
    writeWav('mag_out', out);
  }

  // mag_in: firm polymer/steel seat + double catch snap
  {
    const len = Math.floor(sr * 0.34);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const thud = t > 0.08 ? Math.exp(-(t - 0.08) * 45) * Math.sin(t * 240 * Math.PI * 2) * 0.65 : 0;
      const snap = t > 0.14 ? Math.exp(-(t - 0.14) * 120) * (Math.sin(t * 2650 * Math.PI * 2) * 0.45 + rnd() * 0.5) : 0;
      out[i] = clamp(thud + snap, -1, 1) * 0.86;
    }
    writeWav('mag_in', out);
  }

  // brass_clink: high-pitched ringing ejected brass casing bouncing twice!
  {
    const len = Math.floor(sr * 0.48);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const b1 = Math.exp(-t * 28) * (Math.sin(t * 5420 * Math.PI * 2) * 0.4 + Math.sin(t * 8190 * Math.PI * 2) * 0.25);
      const b2 = t > 0.19 ? Math.exp(-(t - 0.19) * 38) * (Math.sin(t * 5380 * Math.PI * 2) * 0.25 + Math.sin(t * 8110 * Math.PI * 2) * 0.15) : 0;
      out[i] = clamp(b1 + b2, -1, 1) * 0.72;
    }
    writeWav('brass_clink', out);
  }

  // m40_shot: sharp high-velocity 7.62x51mm heavy-barrel crack
  {
    const len = Math.floor(sr * 1.1);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const crack = Math.exp(-t * 62) * (rnd() * 0.9 + Math.sin(t * 190 * Math.PI * 2) * 0.55);
      const boom = Math.exp(-t * 14) * (Math.sin(t * (115 - t * 40) * Math.PI * 2) * 0.65 + rnd() * 0.45);
      const tail = Math.exp(-t * 3.6) * rnd() * 0.22;
      out[i] = Math.tanh((crack + boom + tail) * 1.45) * 0.92;
    }
    writeWav('m40_shot', out);
  }

  // vz54_shot: deep thunderous 7.62x54R heavy marksman rifle boom
  {
    const len = Math.floor(sr * 1.25);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const crack = Math.exp(-t * 48) * (rnd() * 0.95 + Math.sin(t * 140 * Math.PI * 2) * 0.65);
      const thump = Math.exp(-t * 10.5) * (Math.sin(t * (88 - t * 28) * Math.PI * 2) * 0.78 + rnd() * 0.52);
      const tail = Math.exp(-t * 2.8) * rnd() * 0.28;
      out[i] = Math.tanh((crack + thump + tail) * 1.55) * 0.95;
    }
    writeWav('vz54_shot', out);
  }
}

await fetchPolyHavenWeaponCloth();
generateWeaponTextures();
generateMechanicalWeaponAudio();
console.log('Done generating military weapon PBR textures, scope glass & 7 mechanical WAVs!');
