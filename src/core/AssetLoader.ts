import * as THREE from 'three';

const TEXTURE_FILES = [
  // Botanical & ghillie alpha cards
  'grass_tuft.png',
  'dry_grass_tuft.png',
  'wildflower_tuft.png',
  'pine_branch.png',
  'fern_cluster.png',
  'bush_foliage.png',
  'pine_canopy.png',
  'oak_canopy.png',
  'rock_strips.png',
  'snow_tuft.png',
  // Albedo PBR maps
  'bark.png',
  'terrain_meadow.png',
  'terrain_forest.png',
  'terrain_snow.png',
  'terrain_sand.png',
  'terrain_rock.png',
  'terrain_concrete.png',
  'terrain_rust.png',
  // Tangent-space Sobel normal maps
  'bark_n.png',
  'terrain_meadow_n.png',
  'terrain_forest_n.png',
  'terrain_snow_n.png',
  'terrain_sand_n.png',
  'terrain_rock_n.png',
  'terrain_concrete_n.png',
  'terrain_rust_n.png'
];

function isAlphaCardFile(file: string): boolean {
  return (
    file.includes('tuft') ||
    file.includes('branch') ||
    file.includes('strips') ||
    file.includes('cluster') ||
    file.includes('foliage') ||
    file.includes('canopy')
  );
}

function isNormalMapFile(file: string): boolean {
  return file.endsWith('_n.png');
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
          const fallback = this.createFallbackTexture(isAlphaCardFile(file), isNormalMapFile(file));
          this.textures.set(file, fallback);
        })
      )
    );
  }

  private loadTexture(file: string): Promise<THREE.Texture> {
    const existing = this.textures.get(file);
    if (existing) return Promise.resolve(existing);

    const alphaCard = isAlphaCardFile(file);
    const normalMap = isNormalMapFile(file);

    return new Promise((resolve, reject) => {
      this.loader.load(
        `./textures/${file}`,
        (tex) => {
          // Normal maps must be linear color space (NoColorSpace / LinearSRGBColorSpace)
          tex.colorSpace = normalMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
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
    const fb = this.createFallbackTexture(isAlphaCardFile(file), isNormalMapFile(file));
    this.textures.set(file, fb);
    return fb;
  }

  getNormalMapFor(albedoFile: string): THREE.Texture {
    const normalFile = albedoFile.replace(/\.png$/, '_n.png');
    return this.getTexture(normalFile);
  }

  cloneRepeated(file: string, repeatX: number, repeatY: number): THREE.Texture {
    const base = this.getTexture(file);
    const cloned = base.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(repeatX, repeatY);
    cloned.colorSpace = isNormalMapFile(file) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    cloned.anisotropy = this.maxAnisotropy;
    cloned.needsUpdate = true;
    return cloned;
  }

  private createFallbackTexture(alphaCard: boolean, normalMap: boolean): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    if (normalMap) {
      ctx.fillStyle = '#8080ff';
      ctx.fillRect(0, 0, 64, 64);
    } else if (alphaCard) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = '#6f8e48';
      for (let i = 0; i < 14; i++) {
        ctx.fillRect(6 + i * 4, 14 + (i % 3) * 5, 3, 50);
      }
    } else {
      ctx.fillStyle = '#6a7d4a';
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = normalMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    return tex;
  }
}
