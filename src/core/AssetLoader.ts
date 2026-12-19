import * as THREE from 'three';

const TEXTURE_FILES = [
  // Botanical & ghillie alpha cards
  'grass_tuft.png',
  'dry_grass_tuft.png',
  'wildflower_tuft.png',
  'pine_branch.png',
  'fern_cluster.png',
  'fern_broad.png',
  'bush_foliage.png',
  'bramble_bush.png',
  'thorn_shrub.png',
  'sapling_pine.png',
  'reeds_tall.png',
  'ivy_moss_patch.png',
  'dead_leaves_patch.png',
  'autumn_tuft.png',
  'urban_rubble_strips.png',
  'pine_canopy.png',
  'oak_canopy.png',
  'rock_strips.png',
  'snow_tuft.png',
  // Albedo PBR maps
  'bark.png',
  'terrain_meadow.png',
  'terrain_forest.png',
  'terrain_mud.png',
  'terrain_wood.png',
  'terrain_rubble.png',
  'terrain_snow.png',
  'terrain_sand.png',
  'terrain_rock.png',
  'terrain_concrete.png',
  'terrain_rust.png',
  // Linear tangent-space Normal maps
  'water_normals.png',
  'bark_n.png',
  'terrain_meadow_n.png',
  'terrain_forest_n.png',
  'terrain_mud_n.png',
  'terrain_wood_n.png',
  'terrain_rubble_n.png',
  'terrain_snow_n.png',
  'terrain_sand_n.png',
  'terrain_rock_n.png',
  'terrain_concrete_n.png',
  'terrain_rust_n.png',
  // Linear Roughness maps
  'bark_r.png',
  'terrain_meadow_r.png',
  'terrain_forest_r.png',
  'terrain_mud_r.png',
  'terrain_wood_r.png',
  'terrain_rubble_r.png',
  'terrain_snow_r.png',
  'terrain_sand_r.png',
  'terrain_rock_r.png',
  'terrain_concrete_r.png',
  'terrain_rust_r.png'
];

function isAlphaCardFile(file: string): boolean {
  return (
    file.includes('tuft') ||
    file.includes('branch') ||
    file.includes('strips') ||
    file.includes('cluster') ||
    file.includes('foliage') ||
    file.includes('canopy') ||
    file.includes('bush') ||
    file.includes('shrub') ||
    file.includes('fern') ||
    file.includes('ivy') ||
    file.includes('leaves') ||
    file.includes('reeds') ||
    file.includes('sapling') ||
    file.includes('patch')
  );
}

function isLinearDataFile(file: string): boolean {
  return file.endsWith('_n.png') || file.endsWith('_r.png') || file === 'water_normals.png';
}

export class AssetLoader {
  private readonly loader = new THREE.TextureLoader();
  private readonly textures = new Map<string, THREE.Texture>();
  private maxAnisotropy = 8;

  setMaxAnisotropy(value: number): void {
    this.maxAnisotropy = Math.min(16, Math.max(1, value));
  }

  async preloadAll(): Promise<void> {
    await Promise.all(
      TEXTURE_FILES.map((file) =>
        this.loadTexture(file).catch(() => {
          const fallback = this.createFallbackTexture(
            isAlphaCardFile(file),
            file.endsWith('_n.png') || file === 'water_normals.png',
            file.endsWith('_r.png')
          );
          this.textures.set(file, fallback);
        })
      )
    );
  }

  private loadTexture(file: string): Promise<THREE.Texture> {
    const existing = this.textures.get(file);
    if (existing) return Promise.resolve(existing);

    const alphaCard = isAlphaCardFile(file);
    const linear = isLinearDataFile(file);

    return new Promise((resolve, reject) => {
      this.loader.load(
        `./textures/${file}`,
        (tex) => {
          tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAnisotropy;
          if (alphaCard) {
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
          } else {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          tex.needsUpdate = true;
          this.textures.set(file, tex);
          resolve(tex);
        },
        undefined,
        reject
      );
    });
  }

  getTexture(file: string): THREE.Texture {
    const tex = this.textures.get(file);
    if (tex) return tex;
    const fb = this.createFallbackTexture(
      isAlphaCardFile(file),
      file.endsWith('_n.png') || file === 'water_normals.png',
      file.endsWith('_r.png')
    );
    this.textures.set(file, fb);
    return fb;
  }

  getNormalMapFor(albedoFile: string): THREE.Texture {
    return this.getTexture(albedoFile.replace(/\.png$/, '_n.png'));
  }

  getRoughnessMapFor(albedoFile: string): THREE.Texture {
    return this.getTexture(albedoFile.replace(/\.png$/, '_r.png'));
  }

  cloneRepeated(file: string, repeatX: number, repeatY: number): THREE.Texture {
    const base = this.getTexture(file);
    const cloned = base.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(repeatX, repeatY);
    cloned.colorSpace = isLinearDataFile(file) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    cloned.anisotropy = this.maxAnisotropy;
    cloned.needsUpdate = true;
    return cloned;
  }

  private createFallbackTexture(alphaCard: boolean, normalMap: boolean, roughMap: boolean): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    if (normalMap) {
      ctx.fillStyle = '#8080ff';
      ctx.fillRect(0, 0, 64, 64);
    } else if (roughMap) {
      ctx.fillStyle = '#d8d8d8';
      ctx.fillRect(0, 0, 64, 64);
    } else if (alphaCard) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = '#6f8e48';
      for (let i = 0; i < 14; i++) ctx.fillRect(6 + i * 4, 14 + (i % 3) * 5, 3, 50);
    } else {
      ctx.fillStyle = '#6a7d4a';
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = normalMap || roughMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    return tex;
  }
}
