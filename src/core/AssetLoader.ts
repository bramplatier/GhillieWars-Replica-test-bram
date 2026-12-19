import * as THREE from 'three';

const TEXTURE_FILES = [
  'grass_tuft.png',
  'dry_grass_tuft.png',
  'pine_branch.png',
  'rock_strips.png',
  'snow_tuft.png',
  'terrain_meadow.png',
  'terrain_forest.png',
  'terrain_snow.png',
  'terrain_sand.png',
  'terrain_rock.png',
  'terrain_concrete.png',
  'terrain_rust.png'
];

export class AssetLoader {
  private readonly loader = new THREE.TextureLoader();
  private readonly textures = new Map<string, THREE.Texture>();
  private maxAnisotropy = 4;

  setMaxAnisotropy(value: number): void {
    this.maxAnisotropy = Math.min(8, Math.max(1, value));
  }

  async preloadAll(): Promise<void> {
    await Promise.all(
      TEXTURE_FILES.map((file) =>
        this.loadTexture(file).catch(() => {
          // Graceful fallback texture if any asset fails to load
          const fallback = this.createFallbackTexture(file.includes('tuft') || file.includes('branch') || file.includes('strips'));
          this.textures.set(file, fallback);
        })
      )
    );
  }

  private loadTexture(file: string): Promise<THREE.Texture> {
    const existing = this.textures.get(file);
    if (existing) return Promise.resolve(existing);

    const isAlphaCard =
      file.includes('tuft') || file.includes('branch') || file.includes('strips');

    return new Promise((resolve, reject) => {
      this.loader.load(
        `./textures/${file}`,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAnisotropy;
          if (isAlphaCard) {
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
    const fb = this.createFallbackTexture(file.includes('tuft') || file.includes('branch') || file.includes('strips'));
    this.textures.set(file, fb);
    return fb;
  }

  cloneRepeated(file: string, repeatX: number, repeatY: number): THREE.Texture {
    const base = this.getTexture(file);
    const cloned = base.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(repeatX, repeatY);
    cloned.colorSpace = THREE.SRGBColorSpace;
    cloned.anisotropy = this.maxAnisotropy;
    cloned.needsUpdate = true;
    return cloned;
  }

  private createFallbackTexture(alphaCard: boolean): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    if (alphaCard) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = '#6f7e45';
      for (let i = 0; i < 12; i++) {
        ctx.fillRect(8 + i * 4, 16 + (i % 3) * 6, 3, 48);
      }
    } else {
      ctx.fillStyle = '#5e6b44';
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
