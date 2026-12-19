import { describe, expect, it } from 'vitest';
import {
  GAME_CONFIG,
  MAPS_CONFIG,
  RIFLES_CONFIG,
  CAMO_PRESETS,
  getCareerLevelFromXp,
  getRifleConfig
} from '../src/core/ConfigData';

describe('Game Configuration & Progression Integrity', () => {
  it('includes all authentic maps, rifles, and camo presets', () => {
    expect(MAPS_CONFIG.length).toBeGreaterThanOrEqual(7);
    expect(RIFLES_CONFIG.map((r) => r.id)).toEqual(['m24', 'm40a3', 'vz54', 'vss']);
    expect(CAMO_PRESETS.length).toBeGreaterThanOrEqual(9);
  });

  it('gives everyone identical M24 starter rifle with 1-shot headshot lethality', () => {
    const m24 = getRifleConfig('m24');
    expect(m24.unlockLevel).toBe(1);
    expect(m24.headDamage).toBeGreaterThanOrEqual(100);
  });

  it('computes career level progression monotonically', () => {
    expect(getCareerLevelFromXp(0)).toBe(1);
    expect(getCareerLevelFromXp(GAME_CONFIG.xp.xpPerLevel)).toBe(2);
    expect(getCareerLevelFromXp(GAME_CONFIG.xp.xpPerLevel * 9)).toBe(10);
  });

  it('configures 5 Battle Royale shrinking zone stages', () => {
    const stages = GAME_CONFIG.matchDefaults.battleRoyale.zoneStages;
    expect(stages.length).toBe(5);
    expect(stages[4].radiusFraction).toBeLessThan(stages[0].radiusFraction);
  });
});
