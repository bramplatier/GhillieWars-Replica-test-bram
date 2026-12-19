import { describe, expect, it } from 'vitest';
import {
  computeConcealment,
  getBestCamoForSurface,
  makeUniformCamo
} from '../src/physics/Concealment';

describe('Camouflage Concealment System', () => {
  it('rewards matching camo prone in foliage over mismatched standing camo', () => {
    const stealthy = computeConcealment({
      loadout: makeUniformCamo('dry_grass'),
      surface: 'dry_grass',
      stance: 'prone',
      speed: 0,
      foliageDensity: 0.9,
      shotExposure: 0,
      glareExposure: 0
    });

    const exposed = computeConcealment({
      loadout: makeUniformCamo('snow'),
      surface: 'forest_moss',
      stance: 'stand',
      speed: 5.8,
      foliageDensity: 0.1,
      shotExposure: 0.8,
      glareExposure: 0
    });

    expect(stealthy.total).toBeGreaterThan(0.9);
    expect(stealthy.label).toBe('INVISIBLE');
    expect(exposed.total).toBeLessThan(0.2);
    expect(exposed.label).toBe('EXPOSED');
  });

  it('weights all 5 body zones independently', () => {
    const mixed = makeUniformCamo('dry_grass');
    mixed.head = 'snow';
    const full = makeUniformCamo('dry_grass');

    const cMixed = computeConcealment({
      loadout: mixed,
      surface: 'dry_grass',
      stance: 'crouch',
      speed: 0,
      foliageDensity: 0.5,
      shotExposure: 0,
      glareExposure: 0
    });
    const cFull = computeConcealment({
      loadout: full,
      surface: 'dry_grass',
      stance: 'crouch',
      speed: 0,
      foliageDensity: 0.5,
      shotExposure: 0,
      glareExposure: 0
    });
    expect(cFull.camoMatch).toBeGreaterThan(cMixed.camoMatch);
  });

  it('recommends optimal camo preset per ground surface', () => {
    expect(getBestCamoForSurface('snow')).toBe('snow');
    expect(getBestCamoForSurface('sand')).toBe('sand');
    expect(getBestCamoForSurface('concrete')).toBe('concrete');
    expect(getBestCamoForSurface('forest_moss')).toBe('forest_moss');
  });
});
