/**
 * Downloads 100% CC0 Public Domain photogrammetry PBR textures & game-ready 3D FBX models
 * from the Poly Haven Open API (https://api.polyhaven.com) into unity-game/Assets/Resources/.
 *
 * All Poly Haven assets are licensed CC0 1.0 Universal (Public Domain).
 * Attribution notice: Powered by Poly Haven (https://polyhaven.com).
 *
 * Run: node scripts/fetch-polyhaven-assets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const RES_DIR = path.join(ROOT, 'unity-game', 'Assets', 'Resources');
const TEX_DIR = path.join(RES_DIR, 'Textures');
const PHOTO_DIR = path.join(RES_DIR, 'Photogrammetry');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(PHOTO_DIR, { recursive: true });

const HEADERS = {
  'User-Agent': 'GhillieWarsReplica/2.0 (https://github.com/bramplatier/GhillieWars-Replica-test-bram)'
};

// 11 real photoscanned PBR terrain & surface materials (1K JPG Diffuse + OpenGL Normal + ARM)
const TERRAIN_TEXTURES = [
  { ph: 'forest_floor', out: 'terrain_forest' },
  { ph: 'leafy_grass', out: 'terrain_meadow' },
  { ph: 'mud_forest', out: 'terrain_mud' },
  { ph: 'mossy_rock', out: 'terrain_rock' },
  { ph: 'snow_02', out: 'terrain_snow' },
  { ph: 'coast_sand_01', out: 'terrain_sand' },
  { ph: 'concrete_floor_worn_001', out: 'terrain_concrete' },
  { ph: 'rubble', out: 'terrain_rubble' },
  { ph: 'bark_brown_01', out: 'bark' },
  { ph: 'wood_planks_dirt', out: 'terrain_wood' },
  { ph: 'rusty_metal_02', out: 'terrain_rust' }
];

// 14 compact, game-ready CC0 photogrammetry 3D FBX models (all < 7 MB each!)
const MODELS = [
  'shrub_01',
  'shrub_02',
  'shrub_04',
  'wild_rooibos_bush',
  'fern_02',
  'nettle_plant',
  'grass_medium_01',
  'boulder_01',
  'rock_moss_set_01',
  'dead_tree_trunk',
  'tree_stump_01',
  'concrete_road_barrier',
  'old_military_crate',
  'Barrel_01',
  'street_lamp_01'
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 2048) return false;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return true;
}

function pickUrl(mapObj, preferredRes = ['1k', '2k'], preferredExt = ['jpg', 'png']) {
  if (!mapObj) return null;
  for (const r of preferredRes) {
    if (!mapObj[r]) continue;
    for (const ext of preferredExt) {
      if (mapObj[r][ext]?.url) return { url: mapObj[r][ext].url, ext };
    }
  }
  return null;
}

async function fetchTerrainTextures() {
  console.log('=== Fetching 11 Real CC0 Photogrammetry PBR Surface Sets (Poly Haven) ===');
  for (const item of TERRAIN_TEXTURES) {
    try {
      const files = await fetchJson(`https://api.polyhaven.com/files/${item.ph}`);
      const diff = pickUrl(files.Diffuse, ['1k', '2k'], ['jpg', 'png']);
      const nor = pickUrl(files.nor_gl, ['1k', '2k'], ['jpg', 'png']);
      const arm = pickUrl(files.arm, ['1k', '2k'], ['jpg', 'png']);

      if (diff) {
        // Remove old synthetic png if replacing with jpg so Resources.Load resolves unambiguously!
        const oldPng = path.join(TEX_DIR, `${item.out}_albedo.png`);
        if (diff.ext === 'jpg' && fs.existsSync(oldPng)) fs.unlinkSync(oldPng);
        await downloadFile(diff.url, path.join(TEX_DIR, `${item.out}_albedo.${diff.ext}`));
      }
      if (nor) {
        const oldPng = path.join(TEX_DIR, `${item.out}_normal.png`);
        if (nor.ext === 'jpg' && fs.existsSync(oldPng)) fs.unlinkSync(oldPng);
        await downloadFile(nor.url, path.join(TEX_DIR, `${item.out}_normal.${nor.ext}`));
      }
      if (arm) {
        // Save as _arm.jpg so Unity Editor packs it into HDRP _mask.png (R=Metal, G=AO, B=0.5, A=1-Rough)
        await downloadFile(arm.url, path.join(TEX_DIR, `${item.out}_arm.${arm.ext}`));
      }
      console.log(`  [OK] ${item.out} <- polyhaven:${item.ph}`);
    } catch (err) {
      console.warn(`  [WARN] Failed ${item.ph}: ${err.message}`);
    }
  }

  // Also grab real scanned pine twig Diffuse + Alpha + Normal from fir_tree_01!
  try {
    const fir = await fetchJson('https://api.polyhaven.com/files/fir_tree_01');
    const td = pickUrl(fir.twig_diff, ['1k', '2k'], ['jpg', 'png']);
    const ta = pickUrl(fir.twig_alpha, ['1k', '2k'], ['png', 'jpg']);
    const tn = pickUrl(fir.twig_nor_gl, ['1k', '2k'], ['jpg', 'png']);
    if (td) await downloadFile(td.url, path.join(TEX_DIR, `ph_pine_twig_diff.${td.ext}`));
    if (ta) await downloadFile(ta.url, path.join(TEX_DIR, `ph_pine_twig_alpha.${ta.ext}`));
    if (tn) await downloadFile(tn.url, path.join(TEX_DIR, `ph_pine_twig_nor.${tn.ext}`));
    console.log('  [OK] Real scanned pine twig textures <- polyhaven:fir_tree_01');
  } catch (err) {
    console.warn(`  [WARN] Pine twigs failed: ${err.message}`);
  }
}

async function fetchModels() {
  console.log('\n=== Fetching 15 Game-Ready CC0 Photogrammetry 3D FBX Models (Poly Haven) ===');
  for (const id of MODELS) {
    try {
      const files = await fetchJson(`https://api.polyhaven.com/files/${id}`);
      const fbxNode = files.fbx?.['1k']?.fbx;
      if (!fbxNode?.url) {
        console.warn(`  [SKIP] ${id} has no 1k FBX`);
        continue;
      }
      const modelDir = path.join(PHOTO_DIR, id);
      const fbxPath = path.join(modelDir, `${id}.fbx`);
      await downloadFile(fbxNode.url, fbxPath);

      // Download lightweight JPG/PNG textures referenced by the FBX (skip huge EXR/disp where JPG exists!)
      const inc = fbxNode.include || {};
      for (const [relPath, info] of Object.entries(inc)) {
        const lower = relPath.toLowerCase();
        if (lower.endsWith('.exr')) {
          // Prefer JPG/PNG equivalent from top-level maps instead of huge EXR!
          continue;
        }
        if (lower.includes('_disp_')) continue;
        await downloadFile(info.url, path.join(modelDir, relPath));
      }

      // Ensure every model has clean 1k JPG Diffuse, Normal (GL), ARM, and Alpha/Opacity if present
      const texOut = path.join(modelDir, 'textures');
      const mapKeys = Object.keys(files);
      for (const mk of mapKeys) {
        const low = mk.toLowerCase();
        if (low === 'diffuse' || low.endsWith('_diff') || low === 'nor_gl' || low.endsWith('_nor_gl') ||
            low === 'arm' || low.endsWith('_arm') || low.includes('alpha') || low.includes('opacity')) {
          const picked = pickUrl(files[mk], ['1k'], ['jpg', 'png']);
          if (picked) {
            await downloadFile(picked.url, path.join(texOut, `${id}_${mk.toLowerCase()}.${picked.ext}`));
          }
        }
      }
      console.log(`  [OK] ${id}.fbx (${(fbxNode.size / (1024 * 1024)).toFixed(2)} MB)`);
    } catch (err) {
      console.warn(`  [WARN] Model ${id} failed: ${err.message}`);
    }
  }
}

const t0 = Date.now();
await fetchTerrainTextures();
await fetchModels();
console.log(`\nAll Poly Haven CC0 photogrammetry assets ready in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
