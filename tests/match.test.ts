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

  it('configures 4 Battle Royale shrinking zone stages tuned for 5-player rounds', () => {
    const br = GAME_CONFIG.matchDefaults.battleRoyale;
    expect(br.maxPlayers).toBe(5);
    expect(br.botCount).toBe(4);
    expect(br.zoneStages.length).toBe(4);
    expect(br.zoneStages[3].radiusFraction).toBeLessThan(br.zoneStages[0].radiusFraction);
  });

  it('sizes tactical maps to 360m arenas for 5-player stealth and disables default UAV', () => {
    const forest = MAPS_CONFIG.find((m) => m.id === 'forest_ravine')!;
    const range = MAPS_CONFIG.find((m) => m.id === 'shooting_range')!;
    expect(forest.size).toBe(360);
    expect(range.size).toBe(1900);
    expect(GAME_CONFIG.matchDefaults.deathmatch.uavEnabled).toBe(false);
  });
});
