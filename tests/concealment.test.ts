import { describe, expect, it } from 'vitest';
import {
  computeConcealment,
  computeSpottingChance,
  getBestCamoForSurface,
  makeUniformCamo,
  MAX_FAIR_CONCEALMENT
} from '../src/physics/Concealment';

describe('Camouflage Concealment & Spotting System', () => {
  it('rewards matching camo prone in foliage while enforcing the fair 94% cap', () => {
    const stealthy = computeConcealment({
      loadout: makeUniformCamo('dry_grass'),
      surface: 'dry_grass',
      stance: 'prone',
      speed: 0,
      foliageDensity: 1.0,
      shotExposure: 0,
      glareExposure: 0,
      shadowFactor: 0.8
    });

    const exposed = computeConcealment({
      loadout: makeUniformCamo('snow'),
      surface: 'forest_moss',
      stance: 'stand',
      speed: 5.8,
      foliageDensity: 0.1,
      shotExposure: 0.8,
      glareExposure: 0,
      skylineExposure: 0.8
    });

    expect(stealthy.total).toBeLessThanOrEqual(MAX_FAIR_CONCEALMENT);
    expect(stealthy.total).toBeGreaterThan(0.85);
    expect(stealthy.label).toBe('CONCEALED');
    expect(exposed.total).toBeLessThan(0.2);
    expect(exposed.label).toBe('EXPOSED');
  });

  it('weights all 5 body zones independently and penalizes skyline exposure', () => {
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
    const cSky = computeConcealment({
      loadout: full,
      surface: 'dry_grass',
      stance: 'crouch',
      speed: 0,
      foliageDensity: 0.5,
      shotExposure: 0,
      glareExposure: 0,
      skylineExposure: 1.0
    });
    expect(cFull.camoMatch).toBeGreaterThan(cMixed.camoMatch);
    expect(cSky.total).toBeLessThan(cFull.total);
  });

  it('computes lower spotting likelihood for concealed distant snipers, boosted by binoculars', () => {
    const closeExposed = computeSpottingChance(0.2, 40, 'none');
    const farConcealed = computeSpottingChance(0.92, 180, 'none');
    const farBinos = computeSpottingChance(0.92, 180, 'binoculars');
    expect(closeExposed).toBeGreaterThan(farConcealed);
    expect(farBinos).toBeGreaterThan(farConcealed);
  });

  it('recommends optimal camo preset per ground surface', () => {
    expect(getBestCamoForSurface('snow')).toBe('snow');
    expect(getBestCamoForSurface('sand')).toBe('sand');
    expect(getBestCamoForSurface('concrete')).toBe('concrete');
    expect(getBestCamoForSurface('forest_moss')).toBe('forest_moss');
  });
});
