import { CAMO_ZONES, getCamoPreset } from '../core/ConfigData';
import type {
  CamoLoadout,
  ConcealmentBreakdown,
  OpticMode,
  Stance,
  SurfaceType,
  TimeOfDay,
  WeatherType
} from '../types/game';

export interface ConcealmentInput {
  loadout: CamoLoadout;
  surface: SurfaceType;
  stance: Stance;
  speed: number;
  foliageDensity: number; // 0..1 from spatial hash grid
  shotExposure: number; // 0..1 temporary after firing
  glareExposure: number; // 0..1 while ADS toward enemy
  shadowFactor?: number; // 0 = harsh open sun, 1 = deep shade/canopy/interior/night
  skylineExposure?: number; // 0..1 penalty when silhouetted on an open ridge crest
  turnSpeed?: number; // rad/s body rotation speed
  weatherVisibility?: number; // 1.0 clear -> 0.55 heavy rain / dense mist
}

export const MAX_FAIR_CONCEALMENT = 0.94;

/**
 * Returns weather & time-of-day optical visibility multiplier (0.45..1.0).
 * Lower = harder to spot distant snipers cleanly (mist, heavy rain, night, morning fog).
 */
export function getEnvironmentVisibilityFactor(weather: WeatherType, timeOfDay: TimeOfDay): number {
  let vis = 1.0;
  if (weather === 'mist') vis *= 0.62;
  else if (weather === 'heavy_rain') vis *= 0.58;
  else if (weather === 'rain') vis *= 0.74;
  else if (weather === 'snow') vis *= 0.76;
  else if (weather === 'overcast') vis *= 0.9;

  if (timeOfDay === 'night') vis *= 0.56;
  else if (timeOfDay === 'dusk') vis *= 0.78;
  else if (timeOfDay === 'morning') vis *= 0.8;
  else if (timeOfDay === 'overcast') vis *= 0.92;

  return Math.max(0.42, Math.min(1.0, vis));
}

/**
 * Coherent, fair tactical concealment calculation combining:
 *  - Weighted 5-zone camouflage match against underfoot surface
 *  - Player posture silhouette (prone / kneel / crouch / stand)
 *  - Surrounding vegetation density (grass, ferns, shrubs, brambles)
 *  - Ambient light, canopy shade & interior shadow cover
 *  - Ridge/skyline exposure & rapid turning penalty
 *  - Weather visibility & movement / muzzle flash / scope glare exposure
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
    input.stance === 'prone'
      ? 1.0
      : input.stance === 'kneel'
        ? 0.82
        : input.stance === 'crouch'
          ? 0.7
          : 0.38;

  const rawFoliage = Math.max(0, Math.min(1, input.foliageDensity));
  const foliageCover =
    input.stance === 'prone'
      ? rawFoliage * 0.28
      : input.stance === 'kneel'
        ? rawFoliage * 0.2
        : input.stance === 'crouch'
          ? rawFoliage * 0.14
          : rawFoliage * 0.05;

  // Ambient shade & weather mist help break up silhouettes
  const shadeBonus = Math.max(0, Math.min(1, input.shadowFactor ?? 0.2)) * 0.11;
  const weatherVis = input.weatherVisibility ?? 1.0;
  const weatherBonus = (1.0 - Math.max(0.42, Math.min(1.0, weatherVis))) * 0.16;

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
    shadeBonus +
    weatherBonus;

  const total = Math.max(
    0.02,
    Math.min(MAX_FAIR_CONCEALMENT, baseScore - movementPenalty - turnPenalty - skylinePenalty - exposurePenalty)
  );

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
 * Computes realistic spotting likelihood (0..1) given target concealment,
 * distance in meters, observer optic magnification, foliage LOS obstruction,
 * and weather/time-of-day visibility.
 */
export function computeSpottingChance(
  concealmentTotal: number,
  distanceMeters: number,
  observerOptic: OpticMode = 'none',
  foliageObstruction = 0,
  weatherVisibility = 1.0
): number {
  // Dense bushes / brambles / saplings genuinely block spotting!
  if (foliageObstruction >= 0.85) return 0;

  const opticBonus = observerOptic === 'binoculars' ? 1.45 : observerOptic === 'scope' ? 1.25 : 1.0;
  const effectiveMaxRange = 285 * opticBonus * Math.max(0.42, Math.min(1.0, weatherVisibility));
  if (distanceMeters > effectiveMaxRange) return 0;

  const distFactor = Math.max(0.04, 1.0 - distanceMeters / effectiveMaxRange);
  const obstructionFactor = Math.max(0, 1.0 - foliageObstruction * 1.1);
  const vis = 1.0 - Math.min(MAX_FAIR_CONCEALMENT, Math.max(0, concealmentTotal)) * 0.86;
  return Math.max(0, Math.min(1, vis * distFactor * obstructionFactor * 1.15));
}

export function getBestCamoForSurface(surface: SurfaceType): CamoLoadout[keyof CamoLoadout] {
  switch (surface) {
    case 'meadow_grass': return 'meadow_grass';
    case 'dry_grass': return 'dry_grass';
    case 'forest_moss': return 'forest_moss';
    case 'forest_dirt': return 'autumn_leaves';
    case 'mud': return 'mud_bark';
    case 'wood': return 'forest_dirt';
    case 'rubble': return 'urban_rubble';
    case 'stone': return 'stone';
    case 'snow': return 'snow';
    case 'sand': return 'sand';
    case 'concrete': return 'concrete';
    case 'rust': return 'rust';
    case 'water': return 'mud_bark';
  }
}

export function makeUniformCamo(presetId: CamoLoadout[keyof CamoLoadout]): CamoLoadout {
  return { head: presetId, body: presetId, hands: presetId, legs: presetId, feet: presetId };
}
