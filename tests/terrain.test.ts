import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getMapConfig } from '../src/core/ConfigData';
import type { AssetLoader } from '../src/core/AssetLoader';
import { sampleRawSurfaceType, sampleRawTerrainHeight, TerrainSystem } from '../src/world/TerrainSystem';

function makeMockAssetLoader(): AssetLoader {
  const mk = () => new THREE.Texture();
  return {
    getTexture: mk,
    cloneRepeated: mk,
    getNormalMapFor: mk,
    getRoughnessMapFor: mk
  } as unknown as AssetLoader;
}

describe('Terrain Heightmaps & Surface Classification', () => {
  it('returns deterministic finite heights across all maps including Destroyed City', () => {
    const maps = [
      'forest_ravine',
      'meadows',
      'snow_mountains',
      'factory_desert',
      'coast_dunes',
      'destroyed_city',
      'tutorial',
      'shooting_range'
    ] as const;

    for (const id of maps) {
      const h1 = sampleRawTerrainHeight(id, 12.5, -24.0);
      const h2 = sampleRawTerrainHeight(id, 12.5, -24.0);
      expect(Number.isFinite(h1)).toBe(true);
      expect(h1).toBe(h2);
    }
  });

  it('keeps shooting range firing lane flat out to 1 Mile (1609m)', () => {
    const h0 = sampleRawTerrainHeight('shooting_range', 0, 0);
    const h1000 = sampleRawTerrainHeight('shooting_range', 0, -1000);
    const hMile = sampleRawTerrainHeight('shooting_range', 0, -1609);
    expect(Math.abs(h1000 - h0)).toBeLessThan(1.0);
    expect(Math.abs(hMile - h0)).toBeLessThan(1.0);
  });

  it('classifies industrial, coastal, snow, mud, and Destroyed City surfaces accurately', () => {
    const factorySurf = sampleRawSurfaceType('factory_desert', 0, 0, 0, 0.02, -20);
    expect(['concrete', 'rust']).toContain(factorySurf);

    const oceanSurf = sampleRawSurfaceType('coast_dunes', -180, 0, -3.5, 0.05, 0.0);
    expect(oceanSurf).toBe('water');

    const snowSurf = sampleRawSurfaceType('snow_mountains', 10, 10, 8, 0.1, -20);
    expect(snowSurf).toBe('snow');

    const cityCenter = sampleRawSurfaceType('destroyed_city', 0, 0, 0, 0.02, -20);
    expect(['concrete', 'rubble']).toContain(cityCenter);

    const cityPark = sampleRawSurfaceType('destroyed_city', -78, -68, 0, 0.05, -20);
    expect(['dry_grass', 'forest_moss']).toContain(cityPark);

    const mudBank = sampleRawSurfaceType('forest_ravine', -42, 0, -1.9, 0.08, -2.2);
    expect(mudBank).toBe('mud');
  });

  it('enforces LogCollider solid cover, bullet blocking, vaulting, and rifle bracing', () => {
    const terrain = new TerrainSystem(getMapConfig('forest_ravine'), makeMockAssetLoader());
    const baseY = terrain.getGroundHeight(0, 0);
    terrain.logColliders.push({
      ax: -4,
      ay: baseY + 0.4,
      az: 0,
      bx: 4,
      by: baseY + 0.4,
      bz: 0,
      radius: 0.45,
      surface: 'wood'
    });
    // Horizontal movement cannot pass directly through fallen log center
    const pushed = terrain.resolveHorizontalCollision(0, baseY, 0.1, 0.36, 1.2);
    expect(Math.abs(pushed.z)).toBeGreaterThanOrEqual(0.75);

    // Bullet ray stops on solid fallen log
    const hit = terrain.raycastSegment({ x: 0, y: baseY + 0.45, z: -5 }, { x: 0, y: baseY + 0.45, z: 5 }, 8);
    expect(hit).not.toBeNull();
    expect(hit!.surface).toBe('wood');

    // Vaultable detection & bracing detection
    const vault = terrain.findVaultableAhead(0, baseY, -1.2, 0, 1);
    expect(vault).not.toBeNull();
    expect(vault!.destZ).toBeGreaterThan(0.5);

    const canBrace = terrain.hasBraceSupportAhead(0, baseY, -0.95, 0, 1, 1.04);
    expect(canBrace).toBe(true);
  });
});
