import { CAMO_ZONES, getCamoPreset } from '../core/ConfigData';
import type {
  CamoLoadout,
  ConcealmentBreakdown,
  OpticMode,
  Stance,
  SurfaceType
} from '../types/game';

export interface ConcealmentInput {
  loadout: CamoLoadout;
  surface: SurfaceType;
  stance: Stance;
  speed: number;
  foliageDensity: number; // 0..1 from spatial hash grid
  shotExposure: number; // 0..1 temporary after firing
  glareExposure: number; // 0..1 while ADS toward enemy
  shadowFactor?: number; // 0 = harsh open sun, 1 = deep shade/overcast/dusk/night
  skylineExposure?: number; // 0..1 penalty when silhouetted on an open ridge crest
  turnSpeed?: number; // rad/s body rotation speed
}

export const MAX_FAIR_CONCEALMENT = 0.94;

/**
 * Coherent, fair tactical concealment calculation combining:
 *  - Weighted 5-zone camouflage match against underfoot surface
 *  - Player posture silhouette (prone / crouch / stand)
 *  - Surrounding vegetation density (grass, ferns, shrubs)
 *  - Ambient light & shadow cover
 *  - Ridge/skyline exposure & rapid turning penalty
 *  - Movement speed, muzzle flash & scope glare exposure
 *
 * Capped at 0.94 so no player is ever unfairly 100% invisible.
 */
export function computeConcealment(input: ConcealmentInput): ConcealmentBreakdown {
  let camoMatch = 0;
  for (const zone of CAMO_ZONES) {
    const preset = getCamoPreset(input.loadout[zone.id]);
    const affinity = preset.affinities[input.surface] ?? 0.35;
    camoMatch += affinity * zone.weight;
  }

  const stanceFactor =
    input.stance === 'prone' ? 1.0 : input.stance === 'crouch' ? 0.72 : 0.40;

  const rawFoliage = Math.max(0, Math.min(1, input.foliageDensity));
  const foliageCover =
    input.stance === 'prone'
      ? rawFoliage * 0.28
      : input.stance === 'crouch'
        ? rawFoliage * 0.14
        : rawFoliage * 0.04;

  // Ambient shade helps break up silhouettes (never as strong as matching camo!)
  const shadeBonus = Math.max(0, Math.min(1, input.shadowFactor ?? 0.2)) * 0.09;

  // Movement & rapid turning penalties
  let movementPenalty = 0;
  if (input.speed > 5.0) movementPenalty = 0.54;
  else if (input.speed > 2.8) movementPenalty = 0.32;
  else if (input.speed > 1.5) movementPenalty = 0.19;
  else if (input.speed > 0.25) movementPenalty = 0.09;

  const turnPenalty = Math.min(0.16, Math.max(0, (input.turnSpeed ?? 0) - 0.8) * 0.08);
  const skylinePenalty = Math.min(0.24, Math.max(0, input.skylineExposure ?? 0) * 0.24);

  const exposurePenalty =
    Math.min(0.65, Math.max(0, input.shotExposure) * 0.58) +
    Math.min(0.28, Math.max(0, input.glareExposure) * 0.22);

  const baseScore =
    camoMatch * 0.65 * (0.42 + stanceFactor * 0.58) +
    stanceFactor * 0.18 +
    foliageCover +
    shadeBonus;

  const total = Math.max(
    0.02,
    Math.min(MAX_FAIR_CONCEALMENT, baseScore - movementPenalty - turnPenalty - skylinePenalty - exposurePenalty)
  );

  // Three crisp tiers: EXPOSED / PARTIAL / CONCEALED
  let label: ConcealmentBreakdown['label'] = 'EXPOSED';
  if (total >= 0.72) label = 'CONCEALED';
  else if (total >= 0.44) label = 'PARTIAL';

  return {
    total,
    camoMatch,
    stanceFactor,
    foliageCover,
    movementPenalty: movementPenalty + turnPenalty,
    exposurePenalty: exposurePenalty + skylinePenalty,
    surface: input.surface,
    label
  };
}

/**
 * Computes realistic AI spotting likelihood (0..1) given target concealment,
 * distance in meters, and observer optic magnification.
 */
export function computeSpottingChance(
  concealmentTotal: number,
  distanceMeters: number,
  observerOptic: OpticMode = 'none'
): number {
  const opticBonus = observerOptic === 'binoculars' ? 1.45 : observerOptic === 'scope' ? 1.25 : 1.0;
  const distFactor = Math.max(0.05, 1.0 - distanceMeters / (290 * opticBonus));
  const vis = 1.0 - Math.min(MAX_FAIR_CONCEALMENT, Math.max(0, concealmentTotal)) * 0.86;
  return Math.max(0, Math.min(1, vis * distFactor * 1.15));
}

export function getBestCamoForSurface(surface: SurfaceType): CamoLoadout[keyof CamoLoadout] {
  switch (surface) {
    case 'meadow_grass': return 'meadow_grass';
    case 'dry_grass': return 'dry_grass';
    case 'forest_moss': return 'forest_moss';
    case 'forest_dirt': return 'forest_dirt';
    case 'stone': return 'stone';
    case 'snow': return 'snow';
    case 'sand': return 'sand';
    case 'concrete': return 'concrete';
    case 'rust': return 'rust';
    case 'water': return 'forest_moss';
  }
}

export function makeUniformCamo(presetId: CamoLoadout[keyof CamoLoadout]): CamoLoadout {
  return { head: presetId, body: presetId, hands: presetId, legs: presetId, feet: presetId };
}
