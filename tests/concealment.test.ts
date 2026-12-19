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
    expect(getBestCamoForSurface('mud')).toBe('mud_bark');
    expect(getBestCamoForSurface('rubble')).toBe('urban_rubble');
    expect(getBestCamoForSurface('forest_dirt')).toBe('autumn_leaves');
  });

  it('orders kneel stance between crouch and prone concealment', () => {
    const base = {
      loadout: makeUniformCamo('dry_grass'),
      surface: 'dry_grass' as const,
      speed: 0,
      foliageDensity: 0.6,
      shotExposure: 0,
      glareExposure: 0
    };
    const crouch = computeConcealment({ ...base, stance: 'crouch' });
    const kneel = computeConcealment({ ...base, stance: 'kneel' });
    const prone = computeConcealment({ ...base, stance: 'prone' });
    expect(kneel.total).toBeGreaterThan(crouch.total);
    expect(prone.total).toBeGreaterThan(kneel.total);
  });

  it('attenuates spotting in mist/rain/night and blocks spotting through dense bushes', () => {
    const clear = computeSpottingChance(0.5, 110, 'scope', 0, 1.0);
    const misty = computeSpottingChance(0.5, 110, 'scope', 0, 0.62);
    const blocked = computeSpottingChance(0.1, 30, 'binoculars', 0.9, 1.0);
    expect(misty).toBeLessThan(clear);
    expect(blocked).toBe(0);
  });

  it('keeps all 4 new v4 camo presets effective on matching surfaces and capped at 94%', () => {
    const pairs: [Parameters<typeof makeUniformCamo>[0], Parameters<typeof getBestCamoForSurface>[0]][] = [
      ['bramble_brush', 'forest_moss'],
      ['autumn_leaves', 'forest_dirt'],
      ['mud_bark', 'mud'],
      ['urban_rubble', 'rubble']
    ];
    for (const [preset, surface] of pairs) {
      const res = computeConcealment({
        loadout: makeUniformCamo(preset),
        surface,
        stance: 'prone',
        speed: 0,
        foliageDensity: 0.95,
        shotExposure: 0,
        glareExposure: 0,
        shadowFactor: 0.8
      });
      expect(res.camoMatch).toBeGreaterThanOrEqual(0.95);
      expect(res.total).toBeLessThanOrEqual(MAX_FAIR_CONCEALMENT);
    }
  });
});
