// Downloads 100% CC0 Poly Haven photogrammetry 3D models (trees, saplings, bushes, ferns, roots, cliffs,
// military props) & real woven ghillie hessian/burlap/leather/bark PBR textures into Unity Resources.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TEX_OUT = path.join(ROOT, 'unity-game', 'Assets', 'Resources', 'Textures');
const PHOTO_OUT = path.join(ROOT, 'unity-game', 'Assets', 'Resources', 'Photogrammetry');

fs.mkdirSync(TEX_OUT, { recursive: true });
fs.mkdirSync(PHOTO_OUT, { recursive: true });

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 2048) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return true;
}

const PBR_SETS = [
  { out: 'ghillie_hessian', id: 'hessian_230' },
  { out: 'ghillie_burlap', id: 'hessian_380' },
  { out: 'gear_leather', id: 'fabric_leather_01' },
  { out: 'cabin_planks', id: 'dark_wooden_planks' },
  { out: 'pine_bark_real', id: 'knotted_pine_bark' },
  { out: 'forest_leaves_floor', id: 'forest_leaves_02' },
];

const MODELS = [
  // Photogrammetry Trees & Saplings (multi-material: bark + twigs/leaves with alpha!)
  'pine_tree_01',
  'fir_tree_01',
  'tree_small_02',
  'island_tree_01',
  'fir_sapling_medium',
  'pine_sapling_small',
  // Photogrammetry Ferns & Bushes
  'fern_02',
  'shrub_01',
  'shrub_02',
  'wild_rooibos_bush',
  'nettle_plant',
  // Photogrammetry Roots, Logs, Stumps, Cliffs & Moss Rocks
  'pine_roots',
  'dead_tree_trunk_02',
  'tree_stump_02',
  'rock_face_01',
  'rock_moss_set_02',
  // Photogrammetry Military & Camp Props
  'ammo_box',
  'wooden_military_crate',
  'wooden_ladder',
  'stone_fire_pit',
  'vintage_radio_transceiver',
];

async function fetchPbrSet(item) {
  const files = await fetchJson(`https://api.polyhaven.com/files/${item.id}`);
  const diff = files.Diffuse?.['1k']?.jpg?.url || files.Diffuse?.['1k']?.png?.url;
  const nor = files.nor_gl?.['1k']?.jpg?.url || files.nor_gl?.['1k']?.png?.url;
  const arm = files.arm?.['1k']?.jpg?.url || files.arm?.['1k']?.png?.url;
  if (diff) await downloadFile(diff, path.join(TEX_OUT, `${item.out}_albedo.jpg`));
  if (nor) await downloadFile(nor, path.join(TEX_OUT, `${item.out}_normal.jpg`));
  if (arm) await downloadFile(arm, path.join(TEX_OUT, `${item.out}_arm.jpg`));
  console.log(`  [PBR OK] ${item.out} <- polyhaven:${item.id}`);
}

async function fetchModel(id) {
  const files = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  const fbxObj = files.fbx?.['1k']?.fbx;
  const gltfObj = files.gltf?.['1k']?.gltf;
  if (!fbxObj?.url) {
    console.warn(`  [SKIP] ${id}: no 1k FBX`);
    return;
  }
  const dir = path.join(PHOTO_OUT, id);
  const texDir = path.join(dir, 'textures');
  fs.mkdirSync(texDir, { recursive: true });

  await downloadFile(fbxObj.url, path.join(dir, `${id}.fbx`));

  // 1. Download clean glTF JPG textures (diff, nor_gl, arm — zero EXR issues!)
  const gltfInc = gltfObj?.include || {};
  for (const [rel, info] of Object.entries(gltfInc)) {
    if (!/\.(jpg|jpeg|png)$/i.test(rel)) continue;
    await downloadFile(info.url, path.join(dir, rel));
  }

  // 2. Also download FBX PNG diffuse/alpha/opacity maps (critical for alpha-cutout leaves, needles & ferns!)
  const fbxInc = fbxObj.include || {};
  for (const [rel, info] of Object.entries(fbxInc)) {
    if (!/\.png$/i.test(rel)) continue;
    if (/(alpha|opacity|mask|diff|leaves|twig|branch)/i.test(rel)) {
      await downloadFile(info.url, path.join(dir, rel));
    }
  }
  console.log(`  [3D FBX OK] ${id}`);
}

async function main() {
  console.log('=== Fetching CC0 Poly Haven Ghillie Hessian/Burlap, Leather & Wood PBR Sets ===');
  for (const s of PBR_SETS) {
    try { await fetchPbrSet(s); } catch (e) { console.error(`  [ERR] ${s.out}:`, e.message); }
  }
  console.log('=== Fetching 21 CC0 Poly Haven Photogrammetry 3D Models (Trees, Bushes, Ferns, Rocks, Props) ===');
  for (const id of MODELS) {
    try { await fetchModel(id); } catch (e) { console.error(`  [ERR] ${id}:`, e.message); }
  }
  console.log('Done fetching Section 29 CC0 Photogrammetry 3D models & fabrics!');
}

main();
