import { describe, expect, it } from 'vitest';
import { sampleRawSurfaceType, sampleRawTerrainHeight } from '../src/world/TerrainSystem';

describe('Terrain Heightmaps & Surface Classification', () => {
  it('returns deterministic finite heights across all maps', () => {
    const maps = [
      'forest_ravine',
      'meadows',
      'snow_mountains',
      'factory_desert',
      'coast_dunes',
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

  it('classifies industrial central surfaces and coastal water accurately', () => {
    const factorySurf = sampleRawSurfaceType('factory_desert', 0, 0, 0, 0.02, -20);
    expect(['concrete', 'rust']).toContain(factorySurf);

    const oceanSurf = sampleRawSurfaceType('coast_dunes', -180, 0, -3.5, 0.05, 0.0);
    expect(oceanSurf).toBe('water');

    const snowSurf = sampleRawSurfaceType('snow_mountains', 10, 10, 8, 0.1, -20);
    expect(snowSurf).toBe('snow');
  });
});
