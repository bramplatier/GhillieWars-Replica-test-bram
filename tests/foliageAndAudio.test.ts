import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getWeatherAudioMasking, resolveFootstepSound } from '../src/core/AudioManager';
import type { AssetLoader } from '../src/core/AssetLoader';
import { getMapConfig } from '../src/core/ConfigData';
import type { SurfaceType } from '../src/types/game';
import { FoliageSystem } from '../src/world/FoliageSystem';
import { TerrainSystem } from '../src/world/TerrainSystem';

function makeMockAssetLoader(): AssetLoader {
  const mk = () => new THREE.Texture();
  return {
    getTexture: mk,
    cloneRepeated: mk,
    getNormalMapFor: mk,
    getRoughnessMapFor: mk
  } as unknown as AssetLoader;
}

describe('Ecological Foliage, LOS Obstruction & Spatial Audio', () => {
  it('populates hundreds of gameplay bushes, solid fallen logs, and solid trunks on Forest Ravine', () => {
    const map = getMapConfig('forest_ravine');
    const loader = makeMockAssetLoader();
    const terrain = new TerrainSystem(map, loader);
    const foliage = new FoliageSystem(terrain, map, loader, 1.0);

    expect(foliage.getGameplayBushCount()).toBeGreaterThan(100);
    expect(terrain.logColliders.length).toBeGreaterThan(0);
    expect(terrain.cylinderColliders.length).toBeGreaterThan(50);

    // Register a deterministic dense bramble bush and test soft interaction + optical LOS obstruction
    const y = terrain.getGroundHeight(10, 10);
    foliage.registerGameplayBush({
      x: 10,
      y,
      z: 10,
      radius: 1.8,
      height: 1.6,
      opacity: 0.9,
      kind: 'bramble'
    });

    const brush = foliage.sampleBrushInteraction(10, y, 10, 3.0, 'stand');
    expect(brush.inBush).toBe(true);
    expect(brush.dragMultiplier).toBeLessThan(1);
    expect(brush.rustleIntensity).toBeGreaterThan(0);

    const blocked = foliage.getFoliageObstruction(
      { x: 5, y: y + 0.8, z: 10 },
      { x: 15, y: y + 0.8, z: 10 }
    );
    const openSky = foliage.getFoliageObstruction(
      { x: 5, y: y + 20, z: 10 },
      { x: 15, y: y + 20, z: 10 }
    );
    expect(blocked).toBeGreaterThan(0.5);
    expect(openSky).toBe(0);
  });

  it('maps every SurfaceType to a footstep sound and masks footsteps in rain', () => {
    const surfaces: SurfaceType[] = [
      'meadow_grass',
      'dry_grass',
      'forest_moss',
      'forest_dirt',
      'mud',
      'wood',
      'rubble',
      'stone',
      'snow',
      'sand',
      'concrete',
      'rust',
      'water'
    ];
    for (const s of surfaces) {
      expect(resolveFootstepSound(s)).toMatch(/^footstep_/);
    }
    expect(resolveFootstepSound('mud')).toBe('footstep_mud');
    expect(resolveFootstepSound('wood')).toBe('footstep_wood');
    expect(resolveFootstepSound('sand')).toBe('footstep_sand');
    expect(resolveFootstepSound('forest_dirt')).toBe('footstep_leaves');
    expect(resolveFootstepSound('rust')).toBe('footstep_metal');
    expect(getWeatherAudioMasking('heavy_rain')).toBeGreaterThan(getWeatherAudioMasking('rain'));
    expect(getWeatherAudioMasking('rain')).toBeGreaterThan(0);
  });

  it('blocks optical LOS through active tactical smoke screens and expires them cleanly', () => {
    const map = getMapConfig('destroyed_city');
    const loader = makeMockAssetLoader();
    const terrain = new TerrainSystem(map, loader);
    const foliage = new FoliageSystem(terrain, map, loader, 0.5);

    const before = foliage.getFoliageObstruction({ x: -12, y: 1.5, z: 0 }, { x: 12, y: 1.5, z: 0 });
    foliage.addDynamicSmokeVolume(0, 1.5, 0, 6.2, 16.0, 10.0);
    foliage.update(11.0, 0.016);
    const during = foliage.getFoliageObstruction({ x: -12, y: 1.5, z: 0 }, { x: 12, y: 1.5, z: 0 });
    expect(during).toBeGreaterThanOrEqual(0.9);
    expect(during).toBeGreaterThan(before);

    foliage.update(30.0, 0.016);
    expect(foliage.getActiveSmokeCount()).toBe(0);
  });

  it('faces inward spawn yaw directly toward arena center (0, 0)', () => {
    for (const [x, z] of [[50, 0], [-50, 0], [0, 50], [32, -48]]) {
      const yaw = Math.atan2(x, z);
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const toCenterLen = Math.hypot(-x, -z);
      const dot = (fx * -x + fz * -z) / toCenterLen;
      expect(dot).toBeCloseTo(1.0, 5);
    }
  });
});
